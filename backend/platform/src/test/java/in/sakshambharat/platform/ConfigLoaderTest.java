package in.sakshambharat.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.typesafe.config.ConfigFactory;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.platform.config.ConfigLoader;
import in.sakshambharat.platform.config.Environment;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.Test;

class ConfigLoaderTest {

    /** What ECS injects in beta/prod; values here are placeholders for the test. */
    private static final Map<String, Object> AWS_ENV = Map.of(
            "saksham.database.password", "secret",
            "saksham.media.bucket", "saksham-beta-media",
            "saksham.queues.pipeline", "https://sqs/pipeline",
            "saksham.queues.filing", "https://sqs/filing",
            "saksham.queues.notifications", "https://sqs/notifications",
            "saksham.auth.cognito.userPoolId", "ap-south-1_pool",
            "saksham.auth.cognito.clientId", "client",
            "saksham.audit.export.bucket", "saksham-beta-audit");

    @Test
    void testEnvironmentRunsOnTheDockerStackWithLocalProviders() {
        var c = ConfigLoader.load(Environment.TEST);
        assertThat(c.env()).isEqualTo(Environment.TEST);
        assertThat(c.auth().provider()).isEqualTo("local");
        assertThat(c.auth().local()).isPresent();
        assertThat(c.aws().s3Endpoint()).hasValueSatisfying(u -> assertThat(u.toString()).isEqualTo("http://s3:8333"));
        assertThat(c.queues().provisionLocalResources()).isTrue();
        assertThat(c.filing().portal()).isEqualTo("mock");
        assertThat(c.notifications().sender()).isEqualTo("log");
        assertThat(c.http().exposeDocs()).isTrue();
        assertThat(c.metrics().registry()).isEqualTo("prometheus");
    }

    @Test
    void readsBusinessRulesFromConfigNotCode() {
        var c = ConfigLoader.load(Environment.TEST);
        assertThat(c.complaints().sla()).containsEntry(Priority.URGENT, Duration.ofDays(1)).hasSize(4);
        assertThat(c.billing().quotas()).containsEntry(Entitlement.FREE, 5).hasSize(4);
        assertThat(c.consentNotices()).containsEntry(ConsentPurpose.LOCATION, "2026-11-28").hasSize(5);
    }

    @Test
    void betaUsesAwsServicesWithInjectedValues() {
        var c = ConfigLoader.load(Environment.BETA, ConfigFactory.parseMap(AWS_ENV));
        assertThat(c.env()).isEqualTo(Environment.BETA);
        assertThat(c.auth().cognito()).isPresent();
        assertThat(c.aws().s3Endpoint()).isEmpty();
        assertThat(c.filing().portal()).isEqualTo("ops");
        assertThat(c.auditExport().enabled()).isTrue();
        // Approved providers by default (ADR 0026); Wispr Flow stays off until confirmed.
        assertThat(c.ai().speechVideo()).containsExactly("sarvam");
        assertThat(c.ai().speechVoice()).containsExactly("sarvam");
        assertThat(c.ai().llmProvider()).isEqualTo("bedrock");
        assertThat(c.ai().moderationProvider()).isEqualTo("rekognition");
        assertThat(c.ai().detectionProvider()).isEqualTo("rekognition");
        assertThat(c.metrics().registry()).isEqualTo("cloudwatch");
    }

    @Test
    void prodUsesTheApprovedProvidersAndEachChainCanBeOverridden() {
        var c = ConfigLoader.load(Environment.PROD, ConfigFactory.parseMap(AWS_ENV));
        assertThat(c.database().migrateOnStart()).isFalse();
        assertThat(c.http().exposeDocs()).isFalse();
        assertThat(c.ai().llmProvider()).isEqualTo("bedrock");

        var withWispr = ConfigFactory.parseMap(Map.of(
                "AI_SPEECH_VIDEO", "sarvam, wisprflow", "AI_SPEECH_VOICE", "wisprflow,sarvam"))
                .withFallback(ConfigFactory.parseMap(AWS_ENV));
        var ai = ConfigLoader.load(Environment.PROD, withWispr).ai();
        assertThat(ai.speechVideo()).containsExactly("sarvam", "wisprflow");
        assertThat(ai.speechVoice()).containsExactly("wisprflow", "sarvam");
    }

    @Test
    void rejectsUnknownProvidersAndCategoriesAtStartup() {
        var unknownSpeech = ConfigFactory.parseMap(Map.of("AI_SPEECH_VOICE", "sarvam,whisper"))
                .withFallback(ConfigFactory.parseMap(AWS_ENV));
        assertThatThrownBy(() -> ConfigLoader.load(Environment.BETA, unknownSpeech))
                .hasMessageContaining("ai.speech.voice").hasMessageContaining("'whisper'");

        var unknownVision = ConfigFactory.parseMap(Map.of("AI_MODERATION_PROVIDER", "openai"))
                .withFallback(ConfigFactory.parseMap(AWS_ENV));
        assertThatThrownBy(() -> ConfigLoader.load(Environment.BETA, unknownVision))
                .hasMessageContaining("ai.vision.moderation");

        var badLabel = ConfigFactory.parseString("saksham.ai.vision.labels { \"Pothole\" = potholes }");
        assertThatThrownBy(() -> ConfigLoader.load(Environment.TEST, badLabel))
                .hasMessageContaining("'Pothole' maps to unknown category 'potholes'");
    }

    @Test
    void bindsTheLabelTableToCategories() {
        var vision = ConfigLoader.load(Environment.TEST).ai().vision();
        assertThat(vision.labels()).containsEntry("Pothole", in.sakshambharat.domain.complaint.Category.ROADS)
                .containsEntry("Street Light", in.sakshambharat.domain.complaint.Category.STREETLIGHT);
        assertThat(vision.minLabelConfidence()).isEqualTo(0.6);
    }

    @Test
    void failsFastOnMissingSecrets() {
        assertThatThrownBy(() -> ConfigLoader.load(Environment.BETA))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("password");
    }

    @Test
    void neverPrintsSecrets() {
        // A password that appears nowhere else, so the assertion can only match the secret itself.
        var c = ConfigLoader.load(Environment.TEST,
                ConfigFactory.parseMap(Map.of("saksham.database.password", "unique-db-secret-7731")));
        assertThat(c.database().toString()).doesNotContain("unique-db-secret-7731").contains("password=***");
        assertThat(c.auth().local().orElseThrow().toString()).doesNotContain(c.auth().local().orElseThrow().tokenSecret());
    }

    @Test
    void rejectsInvalidValues() {
        assertThatThrownBy(() -> ConfigLoader.load(Environment.TEST,
                ConfigFactory.parseMap(Map.of("saksham.pipeline.concurrency", 0))))
                .hasMessageContaining("pipeline");
        assertThatThrownBy(() -> ConfigLoader.load(Environment.TEST,
                ConfigFactory.parseMap(Map.of("saksham.auth.local.tokenSecret", "short"))))
                .hasMessageContaining("32 characters");
        assertThatThrownBy(() -> ConfigLoader.load(Environment.TEST,
                ConfigFactory.parseMap(Map.of("saksham.auth.provider", "magic"))))
                .hasMessageContaining("local, testers or cognito");
        assertThat(Environment.fromEnv(null)).isEqualTo(Environment.TEST);
        assertThat(Environment.fromEnv(" beta ")).isEqualTo(Environment.BETA);
    }
}
