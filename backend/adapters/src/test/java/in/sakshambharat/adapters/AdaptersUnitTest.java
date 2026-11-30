package in.sakshambharat.adapters;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.typesafe.config.ConfigFactory;
import in.sakshambharat.adapters.auth.LocalAuthProvider;
import in.sakshambharat.adapters.billing.Billing;
import in.sakshambharat.adapters.messaging.EventCodec;
import in.sakshambharat.adapters.portal.MockPortal;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.port.PortalAdapter.FilingOutcome;
import in.sakshambharat.domain.port.PortalAdapter.PortalState;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.PhoneNumber;
import in.sakshambharat.platform.config.ConfigLoader;
import in.sakshambharat.platform.config.Environment;
import in.sakshambharat.platform.json.Json;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;

class AdaptersUnitTest {
    private static final Instant NOW = Instant.parse("2026-11-28T09:30:00Z");

    @Test
    void localAuthIssuesAndVerifiesTokens() {
        var config = ConfigLoader.load(Environment.TEST).auth();
        var auth = new LocalAuthProvider(config, Clock.fixed(NOW, ZoneOffset.UTC));
        var phone = PhoneNumber.parse("9876543210");

        var challenge = auth.startSignIn(phone);
        var signedIn = auth.completeSignIn(phone, challenge.session(), "123456");
        assertThat(signedIn.subject()).startsWith("local:").doesNotContain("9876543210");
        assertThat(auth.verifySubject(signedIn.tokens().accessToken())).isEqualTo(signedIn.subject());
        assertThat(auth.verifySubject(auth.refresh(signedIn.tokens().refreshToken()).accessToken()))
                .isEqualTo(signedIn.subject());

        assertThatThrownBy(() -> auth.completeSignIn(phone, challenge.session(), "000000")).isInstanceOf(DomainException.class);
        assertThatThrownBy(() -> auth.completeSignIn(PhoneNumber.parse("9876543211"), challenge.session(), "123456"))
                .isInstanceOf(DomainException.class);
        // A refresh token is not an access token, and vice versa.
        assertThatThrownBy(() -> auth.verifySubject(signedIn.tokens().refreshToken())).isInstanceOf(DomainException.class);
        assertThatThrownBy(() -> auth.refresh(signedIn.tokens().accessToken())).isInstanceOf(DomainException.class);
        assertThatThrownBy(() -> auth.verifySubject("not.a.jwt")).isInstanceOf(DomainException.class);

        var later = new LocalAuthProvider(config, Clock.fixed(NOW.plus(Duration.ofHours(2)), ZoneOffset.UTC));
        assertThatThrownBy(() -> later.verifySubject(signedIn.tokens().accessToken())).isInstanceOf(DomainException.class);
    }

    @Test
    void localAuthRefusesTokensSignedWithAnotherSecret() {
        var config = ConfigLoader.load(Environment.TEST).auth();
        var other = ConfigLoader.load(Environment.TEST, ConfigFactory.parseMap(Map.of(
                "saksham.auth.local.tokenSecret", "a-completely-different-secret-of-32-chars"))).auth();
        var mine = new LocalAuthProvider(config, Clock.systemUTC());
        var theirs = new LocalAuthProvider(other, Clock.systemUTC());
        var phone = PhoneNumber.parse("9876543210");
        var token = theirs.completeSignIn(phone, theirs.startSignIn(phone).session(), "123456").tokens().accessToken();
        assertThatThrownBy(() -> mine.verifySubject(token)).isInstanceOf(DomainException.class);
    }

    @Test
    void razorpayVerifiesTheSignatureBeforeParsing() throws Exception {
        var secret = "whsec_test";
        var razorpay = new Billing.Razorpay(secret, Json.newMapper());
        var user = UUID.randomUUID().toString();
        var body = """
                {"event":"subscription.activated","created_at":1764322200,"payload":{"subscription":{"entity":
                {"id":"sub_1","current_end":1767000000,"notes":{"userId":"%s","plan":"plus"}}}}}""".formatted(user);
        var mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        var signature = HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));

        var event = razorpay.parseWebhook(body, signature).orElseThrow();
        assertThat(event.userId()).isEqualTo(user);
        assertThat(event.plan()).isEqualTo(Entitlement.PLUS);
        assertThat(event.active()).isTrue();
        assertThat(event.eventId()).isEqualTo("sub_1:subscription.activated:1764322200");

        assertThatThrownBy(() -> razorpay.parseWebhook(body, "forged")).isInstanceOf(DomainException.class);
        assertThatThrownBy(() -> razorpay.parseWebhook(body, null)).isInstanceOf(DomainException.class);
        var ignored = "{\"event\":\"payment.captured\"}";
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        var sig2 = HexFormat.of().formatHex(mac.doFinal(ignored.getBytes(StandardCharsets.UTF_8)));
        assertThat(razorpay.parseWebhook(ignored, sig2)).isEmpty();
    }

    @Test
    void mockLlmMatchesWholeWordsDeterministically() {
        var llm = new in.sakshambharat.adapters.ai.MockAi.Llm();
        java.util.function.Function<String, in.sakshambharat.domain.complaint.Category> categoryOf = text -> llm.draft(
                new in.sakshambharat.domain.port.LlmProvider.DraftInput(text, java.util.List.of(), Optional.empty(),
                        Optional.empty(), "v1")).category();
        // "streetlight" contains "tree"; it must still be a streetlight.
        assertThat(categoryOf.apply("The streetlight near our lane has not worked for three days."))
                .isEqualTo(in.sakshambharat.domain.complaint.Category.STREETLIGHT);
        assertThat(categoryOf.apply("A fallen tree is blocking the path"))
                .isEqualTo(in.sakshambharat.domain.complaint.Category.PARKS_TREES);
        assertThat(categoryOf.apply("Big pothole, road damaged")).isEqualTo(in.sakshambharat.domain.complaint.Category.ROADS);
        assertThat(categoryOf.apply("")).isEqualTo(in.sakshambharat.domain.complaint.Category.OTHER);
    }

    @Test
    void cloudWatchGetsPercentilesInsteadOfHistogramsForSakshamTimers() {
        var registry = new io.micrometer.core.instrument.simple.SimpleMeterRegistry();
        registry.config().meterFilter(in.sakshambharat.adapters.metrics.MetricsModule.CLOUDWATCH_PERCENTILES);
        var metrics = new in.sakshambharat.adapters.metrics.MicrometerMetrics(registry);
        metrics.time("saksham.pipeline.draft_ready_latency", java.time.Duration.ofSeconds(5), "kind", "first");
        assertThat(registry.find("saksham.pipeline.draft_ready_latency.percentile").tag("phi", "0.95").gauge()).isNotNull();
        registry.timer("jvm.other").record(java.time.Duration.ofMillis(1));
        assertThat(registry.find("jvm.other.percentile").gauge()).isNull();
    }

    @Test
    void testerSignInAcceptsOnlyListedNumbersWithTheSecretCode() {
        var config = in.sakshambharat.platform.config.ConfigLoader.load(
                in.sakshambharat.platform.config.Environment.TEST, com.typesafe.config.ConfigFactory.parseMap(java.util.Map.of(
                        "saksham.auth.provider", "testers", "saksham.auth.local.otpCode", "482913",
                        "saksham.auth.local.allowedPhones", "+919000000001, +919000000002")));
        var auth = new in.sakshambharat.adapters.auth.LocalAuthProvider(config.auth(), java.time.Clock.systemUTC());
        var tester = in.sakshambharat.domain.shared.PhoneNumber.parse("9000000001");
        var challenge = auth.startSignIn(tester);
        assertThat(auth.completeSignIn(tester, challenge.session(), "482913").tokens().accessToken()).isNotBlank();
        assertThatThrownBy(() -> auth.completeSignIn(tester, challenge.session(), "000000"))
                .hasMessageContaining("Wrong");
        assertThatThrownBy(() -> auth.startSignIn(in.sakshambharat.domain.shared.PhoneNumber.parse("9876543210")))
                .hasMessageContaining("tester list");
    }

    @Test
    void aBetaPreviewCanLetEveryNumberSignInWithTheSharedCode() {
        var config = in.sakshambharat.platform.config.ConfigLoader.load(
                in.sakshambharat.platform.config.Environment.TEST, com.typesafe.config.ConfigFactory.parseMap(java.util.Map.of(
                        "saksham.auth.provider", "testers", "saksham.auth.local.otpCode", "123456",
                        "saksham.auth.local.allowedPhones", "*")));
        var auth = new in.sakshambharat.adapters.auth.LocalAuthProvider(config.auth(), java.time.Clock.systemUTC());
        var anyone = in.sakshambharat.domain.shared.PhoneNumber.parse("9876543210");
        var challenge = auth.startSignIn(anyone);
        assertThat(auth.completeSignIn(anyone, challenge.session(), "123456").tokens().accessToken()).isNotBlank();
    }

    @Test
    void mockPortalAdvancesOverTime() {
        var clock = new MutableClock(NOW);
        var portal = new MockPortal(clock, Duration.ofSeconds(5), Duration.ofSeconds(20));
        var ref = ((FilingOutcome.Filed) portal.file(null)).reference();
        assertThat(portal.status(ref).state()).isEqualTo(PortalState.UNCHANGED);
        clock.now = NOW.plusSeconds(6);
        assertThat(portal.status(ref).state()).isEqualTo(PortalState.ASSIGNED);
        clock.now = NOW.plusSeconds(21);
        assertThat(portal.status(ref).state()).isEqualTo(PortalState.RESOLVED);
    }

    @Test
    void eventsRoundTripThroughTheCodec() {
        var codec = new EventCodec(Json.newMapper());
        var id = new ComplaintId(UUID.randomUUID());
        var events = java.util.List.<DomainEvent>of(
                new DomainEvent.DraftRequested(id, Optional.empty()),
                new DomainEvent.DraftRequested(id, Optional.of(UUID.randomUUID().toString())),
                new DomainEvent.ComplaintSubmitted(id),
                new DomainEvent.StatusChanged(id, new UserId(UUID.randomUUID()), ComplaintStatus.FILED));
        for (var e : events) assertThat(codec.decode(codec.encode(e))).isEqualTo(e);
        assertThatThrownBy(() -> codec.decode("{\"type\":\"mystery\",\"complaintId\":\"" + id + "\"}"))
                .hasMessageContaining("Unknown event type");
        assertThatThrownBy(() -> codec.decode("not json")).hasMessageContaining("Malformed");
    }

    private static final class MutableClock extends Clock {
        Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        @Override public Instant instant() { return now; }
        @Override public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
    }
}
