package in.sakshambharat.domain.port;

import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.time.Instant;
import java.util.Optional;

/** Subscription state, kept in our database so feature gates never call the payment provider live. */
public interface BillingRepository {
    Entitlement entitlementOf(UserId user);

    /** When the current paid plan lapses; empty on the free plan (or once it has lapsed). */
    Optional<Instant> validUntil(UserId user);

    void setEntitlement(UserId user, Entitlement entitlement, Instant validUntil);

    /** Records a provider event ID; returns false if it was already processed (idempotency). */
    boolean markEventProcessed(String providerEventId);
}
