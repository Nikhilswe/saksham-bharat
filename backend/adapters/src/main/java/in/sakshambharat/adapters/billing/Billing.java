package in.sakshambharat.adapters.billing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.BillingProvider;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.WireEnum;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import java.util.Set;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Payment providers behind {@link BillingProvider} (ADR 0020). */
public final class Billing {
    private Billing() {}

    /**
     * Razorpay subscriptions. The signature header is the hex HMAC-SHA256 of the raw body with the
     * webhook secret; it is checked in constant time before anything is parsed. Our user ID and plan
     * travel in the subscription's {@code notes}, set when the subscription is created.
     */
    public static final class Razorpay implements BillingProvider {
        private static final Set<String> ACTIVE = Set.of("subscription.activated", "subscription.charged",
                "subscription.resumed");
        private static final Set<String> INACTIVE = Set.of("subscription.cancelled", "subscription.halted",
                "subscription.completed", "subscription.paused");

        private final byte[] secret;
        private final ObjectMapper json;

        public Razorpay(String webhookSecret, ObjectMapper json) {
            this.secret = webhookSecret.getBytes(StandardCharsets.UTF_8);
            this.json = json;
        }

        @Override
        public String name() {
            return "razorpay";
        }

        /** Not built yet: paid checkout comes with the payment flow (ADR 0020). */
        @Override
        public Checkout checkout(UserId user, Entitlement plan, long priceInr, String reference) {
            throw new UnsupportedOperationException("Razorpay checkout is not built yet");
        }

        @Override
        public Optional<SubscriptionEvent> parseWebhook(String body, String signature) {
            if (signature == null || !MessageDigest.isEqual(hmac(body).getBytes(StandardCharsets.UTF_8),
                    signature.getBytes(StandardCharsets.UTF_8))) {
                throw DomainException.unauthenticated("Invalid webhook signature");
            }
            var root = read(body);
            var event = root.path("event").asText();
            if (!ACTIVE.contains(event) && !INACTIVE.contains(event)) return Optional.empty();
            var subscription = root.path("payload").path("subscription").path("entity");
            var notes = subscription.path("notes");
            var eventId = subscription.path("id").asText() + ":" + event + ":" + root.path("created_at").asLong();
            return Optional.of(new SubscriptionEvent(eventId, notes.path("userId").asText(),
                    WireEnum.fromWire(Entitlement.class, notes.path("plan").asText("free")),
                    Instant.ofEpochSecond(subscription.path("current_end").asLong()), ACTIVE.contains(event)));
        }

        String hmac(String body) {
            try {
                var mac = Mac.getInstance("HmacSHA256");
                mac.init(new SecretKeySpec(secret, "HmacSHA256"));
                return HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
            } catch (GeneralSecurityException e) {
                throw new IllegalStateException(e);
            }
        }

        private JsonNode read(String body) {
            try {
                return json.readTree(body);
            } catch (IOException e) {
                throw DomainException.validation(java.util.Map.of("body", java.util.List.of("Malformed webhook JSON")));
            }
        }
    }

    /** Test environment: accepts {@code mock-signature} and a flat JSON event. */
    public static final class Mock implements BillingProvider {
        public static final String SIGNATURE = "mock-signature";
        private final ObjectMapper json;

        public Mock(ObjectMapper json) {
            this.json = json;
        }

        @Override
        public String name() {
            return "mock";
        }

        /** Approves every purchase at once, so the plan starts as soon as the citizen taps Buy. */
        @Override
        public Checkout checkout(UserId user, Entitlement plan, long priceInr, String reference) {
            return new Checkout.Approved("mock-" + reference);
        }

        @Override
        public Optional<SubscriptionEvent> parseWebhook(String body, String signature) {
            if (!SIGNATURE.equals(signature)) throw DomainException.unauthenticated("Invalid webhook signature");
            try {
                var e = json.readTree(body);
                return Optional.of(new SubscriptionEvent(e.path("eventId").asText(), e.path("userId").asText(),
                        WireEnum.fromWire(Entitlement.class, e.path("plan").asText()),
                        Instant.parse(e.path("validUntil").asText()), e.path("active").asBoolean(true)));
            } catch (IOException e) {
                throw DomainException.validation(java.util.Map.of("body", java.util.List.of("Malformed webhook JSON")));
            }
        }
    }
}
