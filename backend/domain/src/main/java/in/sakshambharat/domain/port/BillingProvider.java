package in.sakshambharat.domain.port;

import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.time.Instant;
import java.util.Optional;

/** The payment provider (ADR 0020): starts checkouts and verifies its webhooks. */
public interface BillingProvider {
    /** A checkout either completes at once (the mock) or waits for the citizen to pay. */
    sealed interface Checkout {
        record Approved(String paymentId) implements Checkout {}

        record Pending(java.net.URI paymentUrl) implements Checkout {}
    }

    String name();

    /** Starts paying {@code priceInr} for {@code plan}; {@code reference} is unique per purchase. */
    Checkout checkout(UserId user, Entitlement plan, long priceInr, String reference);

    record SubscriptionEvent(String eventId, String userId, Entitlement plan, Instant validUntil, boolean active) {}

    /** Verifies the signature and parses the event; throws UNAUTHENTICATED on a bad signature. */
    Optional<SubscriptionEvent> parseWebhook(String body, String signature);
}
