package in.sakshambharat.application.consent;

import in.sakshambharat.application.media.PurgeMedia;
import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.port.ConsentRepository;
import in.sakshambharat.domain.port.DataExportStore;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.domain.port.UserRepository;
import jakarta.inject.Inject;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Fulfils DPDP export and deletion requests (ADR 0022). Runs in the worker on a schedule. */
public final class ProcessDataRequests {
    private static final Logger log = LoggerFactory.getLogger(ProcessDataRequests.class);
    private static final int MAX_COMPLAINTS_IN_EXPORT = 10_000;

    private final ConsentRepository consents;
    private final UserRepository users;
    private final ComplaintRepository complaints;
    private final DataExportStore exports;
    private final Transactions tx;
    private final PurgeMedia purgeMedia;
    private final Auditor auditor;
    private final Clock clock;

    @Inject
    public ProcessDataRequests(ConsentRepository consents, UserRepository users, ComplaintRepository complaints,
            DataExportStore exports, PurgeMedia purgeMedia, Transactions tx, Auditor auditor, Clock clock) {
        this.consents = consents;
        this.users = users;
        this.complaints = complaints;
        this.exports = exports;
        this.tx = tx;
        this.purgeMedia = purgeMedia;
        this.auditor = auditor;
        this.clock = clock;
    }

    /** Returns how many requests were completed. */
    public int execute(int batchSize, String correlationId) {
        var pending = tx.inTransaction(() -> consents.claimPending(batchSize));
        var done = 0;
        for (var request : pending) {
            try {
                switch (request.kind()) {
                    case EXPORT -> export(request);
                    case DELETE -> {
                        // Raw media first: if it fails, the request is retried before the user is anonymised.
                        purgeMedia.ownedBy(request.user(), correlationId);
                        users.anonymise(request.user());
                    }
                }
                consents.update(new DataRequest(request.id(), request.user(), request.kind(), DataRequest.Status.COMPLETED,
                        request.requestedAt(), Optional.of(clock.instant())));
                auditor.bySystem("data_request.completed", "data_request", request.id(),
                        Map.of("kind", request.kind().wire()), correlationId);
                done++;
            } catch (RuntimeException e) {
                // Left IN_PROGRESS; the claim's lease expires and it is retried.
                log.error("data request {} failed", request.id(), e);
            }
        }
        return done;
    }

    private void export(DataRequest request) {
        var user = users.findById(request.user()).orElseThrow();
        Map<String, Object> document = new LinkedHashMap<>();
        document.put("profile", Map.of(
                "phone", user.phone().e164(), // the citizen's own data, in full
                "name", user.name().orElse(""), "language", user.language().wire(),
                "city", user.city().orElse(""), "ward", user.ward().orElse("")));
        document.put("consents", consents.findByUser(request.user()).stream()
                .map(r -> Map.of("purpose", r.purpose().wire(), "noticeVersion", r.noticeVersion(),
                        "granted", r.granted(), "at", r.at().toString()))
                .toList());
        document.put("complaints", complaints.listByOwner(request.user(), Optional.empty(), MAX_COMPLAINTS_IN_EXPORT)
                .items().stream()
                .map(c -> Map.of("publicRef", c.publicRef(), "status", c.status().wire(),
                        "title", c.draft().map(d -> d.fields().title()).orElse(""),
                        "createdAt", c.createdAt().toString()))
                .toList());
        exports.store(request, document);
    }
}
