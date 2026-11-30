package in.sakshambharat.application.consent;

import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.consent.ConsentNotice;
import in.sakshambharat.domain.consent.ConsentPolicy;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.ConsentRecord;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.port.ConsentNotices;
import in.sakshambharat.domain.port.ConsentRepository;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.domain.shared.Ids.UserId;
import jakarta.inject.Inject;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * DPDP consent (ADR 0022): read the current state, record decisions, and the guard that
 * blocks media processing until every required purpose is consented.
 */
public final class Consents {
    public record Decision(ConsentPurpose purpose, String noticeVersion, boolean granted) {}

    public record State(List<ConsentNotice> notices, List<ConsentRecord> records, boolean complete) {}

    private final ConsentNotices notices;
    private final ConsentRepository repository;
    private final Transactions tx;
    private final Auditor auditor;
    private final Clock clock;
    private final Supplier<UUID> ids;

    @Inject
    public Consents(ConsentNotices notices, ConsentRepository repository, Transactions tx, Auditor auditor, Clock clock,
            Supplier<UUID> ids) {
        this.notices = notices;
        this.repository = repository;
        this.tx = tx;
        this.auditor = auditor;
        this.clock = clock;
        this.ids = ids;
    }

    /** The notices currently in force; public, shown before sign-in. */
    public List<ConsentNotice> notices() {
        return notices.current();
    }

    public State state(UserId user) {
        var current = notices.current();
        var records = repository.findByUser(user);
        return new State(current, records, ConsentPolicy.hasRequiredConsent(records, current));
    }

    public State record(Caller caller, List<Decision> decisions) {
        if (decisions.isEmpty()) {
            throw DomainException.validation(Map.of("decisions", List.of("At least one decision is required")));
        }
        var current = notices.current();
        for (var d : decisions) {
            var notice = current.stream().filter(n -> n.purpose() == d.purpose()).findFirst().orElseThrow();
            // Consent only counts for the notice the citizen actually saw.
            if (!notice.version().equals(d.noticeVersion())) {
                throw DomainException.conflict("Notice for " + d.purpose().wire() + " changed; show version "
                        + notice.version());
            }
        }
        var now = clock.instant();
        var records = decisions.stream()
                .map(d -> new ConsentRecord(ids.get(), caller.userId(), d.purpose(), d.noticeVersion(), d.granted(), now))
                .toList();
        tx.run(() -> {
            repository.append(records);
            for (var r : records) {
                auditor.byCaller(caller, r.granted() ? "consent.granted" : "consent.withdrawn", "consent", r.id(),
                        Map.of(), Map.of("purpose", r.purpose().wire(), "noticeVersion", r.noticeVersion()));
            }
        });
        return state(caller.userId());
    }

    /** Guard for any use case that processes citizen media. */
    public void requireComplete(UserId user) {
        if (!state(user).complete()) {
            throw DomainException.of(ErrorCode.CONSENT_REQUIRED, "Consent required before processing media");
        }
    }
}
