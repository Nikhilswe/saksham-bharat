package in.sakshambharat.adapters.postgres;

import static in.sakshambharat.adapters.postgres.PgComplaintRepository.ts;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.port.BillingRepository;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.WireEnum;
import java.time.Clock;
import java.time.Instant;

@Singleton
public final class PgBillingRepository implements BillingRepository {
    private final JdbiTransactions db;
    private final Clock clock;

    @Inject
    public PgBillingRepository(JdbiTransactions db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    /** No row, or an expired plan, means the free plan. */
    @Override
    public Entitlement entitlementOf(UserId user) {
        return db.withHandle(h -> h.createQuery(
                        "select plan from entitlements where user_id = :u and valid_until > :now")
                .bind("u", user.value()).bind("now", ts(clock.instant())).mapTo(String.class).findOne()
                .map(p -> WireEnum.fromWire(Entitlement.class, p)).orElse(Entitlement.FREE));
    }

    @Override
    public java.util.Optional<Instant> validUntil(UserId user) {
        return db.withHandle(h -> h.createQuery(
                        "select valid_until from entitlements where user_id = :u and valid_until > :now")
                .bind("u", user.value()).bind("now", ts(clock.instant()))
                .map((rs, ctx) -> PgComplaintRepository.instant(rs, "valid_until")).findOne());
    }

    @Override
    public void setEntitlement(UserId user, Entitlement plan, Instant validUntil) {
        db.withHandle(h -> h.createUpdate("""
                        insert into entitlements (user_id, plan, valid_until) values (:u, :plan, :until)
                        on conflict (user_id) do update set plan = excluded.plan, valid_until = excluded.valid_until""")
                .bind("u", user.value()).bind("plan", plan.wire()).bind("until", ts(validUntil)).execute());
    }

    @Override
    public boolean markEventProcessed(String providerEventId) {
        return db.withHandle(h -> h.createUpdate(
                        "insert into billing_events (event_id) values (:id) on conflict (event_id) do nothing")
                .bind("id", providerEventId).execute()) == 1;
    }
}
