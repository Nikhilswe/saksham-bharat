package in.sakshambharat.application.filing;

import in.sakshambharat.application.complaint.ComplaintStore;
import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.complaint.Actor;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.Filing;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.port.PortalAdapter;
import in.sakshambharat.domain.port.PortalAdapter.FilingOutcome;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import jakarta.inject.Inject;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Files a submitted complaint with the department's portal (ADR 0019). Also records filings
 * done by hand by an ops agent when the portal has no automation.
 */
public final class FileComplaint {
    /** Thrown for retryable portal failures, so the queue redelivers the message. */
    public static final class RetryLater extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public RetryLater(String message) {
            super(message);
        }
    }

    private final ComplaintStore store;
    private final PortalAdapter portal;
    private final Auditor auditor;
    private final Settings.Complaints settings;
    private final Metrics metrics;
    private final Clock clock;

    @Inject
    public FileComplaint(ComplaintStore store, PortalAdapter portal, Auditor auditor, Settings.Complaints settings,
            Metrics metrics, Clock clock) {
        this.store = store;
        this.portal = portal;
        this.auditor = auditor;
        this.settings = settings;
        this.metrics = metrics;
        this.clock = clock;
    }

    public void execute(ComplaintId id, String correlationId) {
        var complaint = store.get(id);
        if (complaint.status() != ComplaintStatus.SUBMITTED && complaint.status() != ComplaintStatus.FAILED_FILING) {
            return; // already filed or no longer fileable: redelivery is a no-op
        }
        var outcome = portal.file(complaint);
        metrics.count("saksham.filing.outcome", "portal", portal.name(), "outcome", switch (outcome) {
            case FilingOutcome.Filed f -> "filed";
            case FilingOutcome.QueuedForOps q -> "queued_for_ops";
            case FilingOutcome.Failed f when f.retryable() -> "retry";
            case FilingOutcome.Failed f -> "failed";
        });
        switch (outcome) {
            case FilingOutcome.Filed filed -> recordFiled(complaint, portal.name(), filed.reference(), Actor.PORTAL,
                    correlationId);
            case FilingOutcome.QueuedForOps ignored -> auditor.bySystem("filing.queued_for_ops", "complaint", id,
                    Map.of("portal", portal.name()), correlationId);
            case FilingOutcome.Failed failed when failed.retryable() -> throw new RetryLater(failed.reason());
            case FilingOutcome.Failed failed -> {
                if (complaint.status() == ComplaintStatus.SUBMITTED) {
                    var now = clock.instant();
                    store.change(complaint, c -> c.transition(ComplaintStatus.FAILED_FILING, Actor.PORTAL,
                            Optional.of(failed.reason()), now),
                            List.of(new DomainEvent.StatusChanged(id, complaint.owner(), ComplaintStatus.FAILED_FILING)));
                }
                auditor.bySystem("filing.failed", "complaint", id, Map.of("reason", failed.reason()), correlationId);
            }
        }
    }

    /** An ops agent filed it by hand and records the portal reference. */
    public Complaint recordByOps(ComplaintId id, String portalName, String reference, String opsUserId,
            String correlationId) {
        var complaint = store.get(id);
        return recordFiled(complaint, portalName, reference, Actor.OPS, correlationId + "/" + opsUserId);
    }

    private Complaint recordFiled(Complaint complaint, String portalName, String reference, Actor actor,
            String correlationId) {
        var now = clock.instant();
        var priority = complaint.requireDraft().fields().priority();
        var filing = new Filing(portalName, reference, now);
        var saved = store.change(complaint,
                c -> c.filed(filing, now.plus(settings.slaFor(priority)), now.plus(settings.followUpEvery())),
                List.of(new DomainEvent.StatusChanged(complaint.id(), complaint.owner(), ComplaintStatus.FILED)));
        auditor.bySystem("complaint.filed", "complaint", complaint.id(),
                Map.of("portal", portalName, "reference", reference, "by", actor.wire()), correlationId);
        // Backend SLO: filing success within 24 h of submission (backend brief §6).
        var submittedAt = complaint.timeline().reversed().stream()
                .filter(e -> e.status() == ComplaintStatus.SUBMITTED).map(e -> e.at()).findFirst().orElse(now);
        metrics.time("saksham.filing.time_to_file", java.time.Duration.between(submittedAt, now), "by", actor.wire());
        return saved;
    }
}
