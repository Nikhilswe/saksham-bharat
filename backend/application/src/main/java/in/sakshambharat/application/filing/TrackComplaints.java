package in.sakshambharat.application.filing;

import in.sakshambharat.application.complaint.ComplaintStore;
import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.complaint.Actor;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.port.PortalAdapter;
import in.sakshambharat.domain.port.PortalAdapter.PortalState;
import in.sakshambharat.domain.port.Transactions;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The tracker (backend brief §1.5): for every filed complaint whose follow-up is due, check the
 * portal, apply status changes, follow up automatically and escalate past the SLA. Complaints
 * are processed concurrently on virtual threads; one failing complaint never blocks the rest.
 */
public final class TrackComplaints {
    private static final Logger log = LoggerFactory.getLogger(TrackComplaints.class);

    /** Counts per run, for metrics and tests. */
    public record Report(int checked, int changed, int escalated, int failed) {}

    private final ComplaintRepository complaints;
    private final ComplaintStore store;
    private final PortalAdapter portal;
    private final Transactions tx;
    private final Auditor auditor;
    private final Settings.Complaints settings;
    private final ExecutorService io;
    private final Metrics metrics;
    private final Clock clock;

    @Inject
    public TrackComplaints(ComplaintRepository complaints, ComplaintStore store, PortalAdapter portal, Transactions tx,
            Auditor auditor, Settings.Complaints settings, @Named("io") ExecutorService io, Metrics metrics,
            Clock clock) {
        this.complaints = complaints;
        this.store = store;
        this.portal = portal;
        this.tx = tx;
        this.auditor = auditor;
        this.settings = settings;
        this.io = io;
        this.metrics = metrics;
        this.clock = clock;
    }

    private enum Result { UNCHANGED, CHANGED, ESCALATED, FAILED }

    public Report execute(int batchSize, String correlationId) {
        // Claiming moves each follow-up time forward, so concurrent workers never pick the same complaint.
        var due = tx.inTransaction(() -> complaints.claimDueForFollowUp(clock.instant(), batchSize));
        var results = due.stream()
                .map(c -> CompletableFuture.supplyAsync(() -> trackOne(c, correlationId), io))
                .toList().stream().map(CompletableFuture::join).toList();
        results.forEach(r -> metrics.count("saksham.tracker.result", "result", r.name().toLowerCase(java.util.Locale.ROOT)));
        return new Report(due.size(), count(results, Result.CHANGED), count(results, Result.ESCALATED),
                count(results, Result.FAILED));
    }

    private Result trackOne(Complaint claimed, String correlationId) {
        try {
            var complaint = store.get(claimed.id()); // reload: the claim updated the row
            var reference = complaint.filing().map(f -> f.reference()).orElse(null);
            if (reference == null || !complaint.status().isTracked()) return Result.UNCHANGED;

            var status = portal.status(reference);
            var target = switch (status.state()) {
                case ASSIGNED -> Optional.of(ComplaintStatus.ASSIGNED);
                case RESOLVED -> Optional.of(ComplaintStatus.RESOLVED_PENDING_CONFIRMATION);
                case REJECTED -> Optional.of(ComplaintStatus.REJECTED);
                case UNCHANGED -> Optional.<ComplaintStatus>empty();
            };
            if (target.isPresent() && complaint.status() != target.get() && complaint.status().canTransitionTo(target.get())) {
                apply(complaint, target.get(), Actor.PORTAL, status.note(), correlationId);
                return Result.CHANGED;
            }
            var now = clock.instant();
            if (complaint.isSlaBreached(now) && complaint.status() != ComplaintStatus.ESCALATED) {
                metrics.count("saksham.sla.breached", "priority",
                        complaint.draft().map(d -> d.fields().priority().wire()).orElse("unknown"));
                portal.followUp(reference, "Escalation: resolution overdue (Saksham " + complaint.publicRef() + ")");
                apply(complaint, ComplaintStatus.ESCALATED, Actor.SAKSHAM, Optional.of("Past SLA, escalated"), correlationId);
                return Result.ESCALATED;
            }
            portal.followUp(reference, "Reminder: status update requested (Saksham " + complaint.publicRef() + ")");
            auditor.bySystem("complaint.followed_up", "complaint", complaint.id(), Map.of("portal", portal.name()),
                    correlationId);
            return Result.UNCHANGED;
        } catch (RuntimeException e) {
            // The claim already pushed the follow-up time forward, so this complaint is retried next cycle.
            log.warn("tracking {} failed; will retry next cycle", claimed.id(), e);
            return Result.FAILED;
        }
    }

    private void apply(Complaint complaint, ComplaintStatus to, Actor actor, Optional<String> note, String correlationId) {
        var now = clock.instant();
        var nextFollowUp = to.isTracked() ? Optional.of(now.plus(settings.followUpEvery())) : Optional.<java.time.Instant>empty();
        store.change(complaint, c -> c.transition(to, actor, note, now).withNextFollowUp(nextFollowUp, now),
                List.of(new DomainEvent.StatusChanged(complaint.id(), complaint.owner(), to)));
        auditor.bySystem("complaint.status_changed", "complaint", complaint.id(),
                Map.of("from", complaint.status().wire(), "to", to.wire()), correlationId);
        metrics.count("saksham.complaint.status_change", "to", to.wire(), "actor", actor.wire());
        if (to == ComplaintStatus.RESOLVED_PENDING_CONFIRMATION) {
            complaint.filing().ifPresent(f -> metrics.time("saksham.complaint.resolution_time",
                    java.time.Duration.between(f.filedAt(), now), "portal", f.portal()));
        }
    }

    private static int count(List<Result> results, Result kind) {
        return (int) results.stream().filter(r -> r == kind).count();
    }

    /** Ops agents use this for portals without automation (ADR 0019). */
    public void recordByOps(in.sakshambharat.domain.shared.Ids.ComplaintId id, PortalState state, Optional<String> note,
            String correlationId) {
        var complaint = store.get(id);
        var to = switch (state) {
            case ASSIGNED -> ComplaintStatus.ASSIGNED;
            case RESOLVED -> ComplaintStatus.RESOLVED_PENDING_CONFIRMATION;
            case REJECTED -> ComplaintStatus.REJECTED;
            case UNCHANGED -> throw in.sakshambharat.domain.error.DomainException.validation(
                    Map.of("state", List.of("Choose assigned, resolved or rejected")));
        };
        apply(complaint, to, Actor.OPS, note, correlationId);
    }
}
