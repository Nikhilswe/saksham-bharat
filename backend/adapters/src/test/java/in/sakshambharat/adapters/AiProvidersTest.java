package in.sakshambharat.adapters;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.sun.net.httpserver.HttpServer;
import com.typesafe.config.ConfigFactory;
import in.sakshambharat.adapters.ai.AiProviders;
import in.sakshambharat.adapters.ai.Rekognition;
import in.sakshambharat.adapters.ai.WisprFlow;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.config.ConfigLoader;
import in.sakshambharat.platform.config.Environment;
import in.sakshambharat.platform.json.Json;
import in.sakshambharat.platform.resilience.Resilience;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.services.rekognition.RekognitionClient;
import software.amazon.awssdk.services.rekognition.model.DetectLabelsRequest;
import software.amazon.awssdk.services.rekognition.model.DetectLabelsResponse;
import software.amazon.awssdk.services.rekognition.model.DetectModerationLabelsRequest;
import software.amazon.awssdk.services.rekognition.model.DetectModerationLabelsResponse;
import software.amazon.awssdk.services.rekognition.model.ModerationLabel;

/** The provider factory and the new providers (ADR 0026). */
class AiProvidersTest {
    private static final AppConfig TEST = ConfigLoader.load(Environment.TEST);
    private static final Resilience RESILIENCE = new Resilience(TEST);

    @Test
    void buildsChainsByNameAndSharesEachProvider() {
        var config = ConfigLoader.load(Environment.TEST, ConfigFactory.parseMap(Map.of(
                "saksham.ai.speech.video", "mock, sarvam", "saksham.ai.speech.voice", "sarvam",
                "saksham.ai.translation.provider", "sarvam", "saksham.ai.sarvam.apiKey", "k")));
        var ai = new AiProviders(config, Json.newMapper(), RESILIENCE, () -> { throw new AssertionError("no S3 in unit tests"); });
        var video = ai.speechChain(config.ai().speechVideo());
        assertThat(video).extracting(p -> p.name()).containsExactly("mock-speech", "sarvam");
        // One Sarvam instance for the video chain, the voice chain and translation.
        assertThat(ai.speechChain(config.ai().speechVoice()).getFirst()).isSameAs(video.get(1));
        assertThat(ai.translation()).isSameAs(video.get(1));
        assertThat(ai.llm().name()).isEqualTo("mock-llm");
        assertThat(ai.moderator().name()).isEqualTo("mock-moderation");
        assertThat(ai.detector().name()).isEqualTo("mock-vision");
    }

    @Test
    void providersThatNeedAKeyFailAtStartupWithoutOne() {
        var ai = new AiProviders(TEST, Json.newMapper(), RESILIENCE, () -> { throw new AssertionError("no S3 in unit tests"); });
        assertThatThrownBy(() -> ai.speech("wisprflow")).hasMessageContaining("ai.wisprflow.apiKey is required");
        assertThatThrownBy(() -> ai.speech("whisper")).hasMessageContaining("Unknown saksham.ai.speech");
    }

    @Test
    void mockModeratorBlocksMarkedImagesOnly() {
        var moderator = new AiProviders(TEST, Json.newMapper(), RESILIENCE, () -> { throw new AssertionError("no S3 in unit tests"); }).moderator();
        assertThat(moderator.moderate(new byte[] {1, 2}).safe()).isTrue();
        assertThat(moderator.moderate("UNSAFE!".getBytes(StandardCharsets.US_ASCII)).safe()).isFalse();
    }

    @Test
    void rekognitionScalesConfidenceAndReportsUnsafeLabels() {
        var client = mock(RekognitionClient.class);
        when(client.detectModerationLabels(org.mockito.ArgumentMatchers.<Consumer<DetectModerationLabelsRequest.Builder>>any())).thenReturn(DetectModerationLabelsResponse.builder()
                .moderationLabels(ModerationLabel.builder().name("Violence").confidence(91f).build()).build());
        when(client.detectLabels(org.mockito.ArgumentMatchers.<Consumer<DetectLabelsRequest.Builder>>any())).thenReturn(DetectLabelsResponse.builder()
                .labels(software.amazon.awssdk.services.rekognition.model.Label.builder().name("Pothole")
                        .confidence(88.5f).build()).build());
        var rekognition = new Rekognition(client, 0.8, 0.6, 20, RESILIENCE);

        var verdict = rekognition.moderate(new byte[] {1});
        assertThat(verdict.safe()).isFalse();
        assertThat(verdict.labels()).containsExactly("Violence");
        assertThat(rekognition.detect(new byte[] {1})).singleElement()
                .satisfies(l -> {
                    assertThat(l.name()).isEqualTo("Pothole");
                    assertThat(l.confidence()).isCloseTo(0.885, org.assertj.core.data.Offset.offset(1e-6));
                });
    }

    @Test
    void wisprFlowSendsBase64WavAndReadsTheTranscript() throws Exception {
        var received = new AtomicReference<String>();
        var auth = new AtomicReference<String>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api", exchange -> {
            received.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            auth.set(exchange.getRequestHeaders().getFirst("Authorization"));
            var body = "{\"id\":\"1\",\"text\":\"सड़क में गड्ढा है\",\"detected_language\":\"hi\",\"total_time\":400}"
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        try {
            var base = URI.create("http://127.0.0.1:" + server.getAddress().getPort());
            var wispr = new WisprFlow(new AppConfig.Ai.WisprFlow(base, Optional.of("key-1")), Json.newMapper(),
                    Duration.ofSeconds(5), RESILIENCE);
            var t = wispr.transcribe(new byte[] {1, 2, 3}, Optional.of(LanguageCode.HI));

            assertThat(t.text()).isEqualTo("सड़क में गड्ढा है");
            assertThat(t.language()).isEqualTo(LanguageCode.HI);
            assertThat(t.confidence()).isEmpty();
            assertThat(auth.get()).isEqualTo("Bearer key-1");
            var json = Json.newMapper().readTree(received.get());
            assertThat(json.path("audio").asText()).isEqualTo("AQID"); // base64 of {1, 2, 3}
            assertThat(json.path("language").get(0).asText()).isEqualTo("hi");
        } finally {
            server.stop(0);
        }
    }
}
