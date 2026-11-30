package in.sakshambharat.adapters.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.port.ImageModerator;
import in.sakshambharat.domain.port.IssueDetector;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.port.TranslationProvider;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.resilience.Resilience;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.bedrockruntime.BedrockRuntimeClient;
import software.amazon.awssdk.services.rekognition.RekognitionClient;

/**
 * The AI provider factory (ADR 0026): builds providers by the names in {@code saksham.ai.*}, so
 * choosing or swapping a provider is a configuration change. Each provider is created once and
 * shared wherever it is named (e.g. Sarvam for both speech and translation, Rekognition for both
 * moderation and identification).
 */
public final class AiProviders {
    private final AppConfig config;
    private final ObjectMapper json;
    private final Resilience resilience;
    /** A batch Transcribe job for a short clip finishes in seconds; this bounds the wait. */
    private static final java.time.Duration TRANSCRIBE_TIMEOUT = java.time.Duration.ofSeconds(90);

    private final Supplier<software.amazon.awssdk.services.s3.S3Client> s3;
    private final Map<String, Object> created = new ConcurrentHashMap<>();

    /** {@code s3}: the media bucket's client, used by providers that work on files (Transcribe). */
    public AiProviders(AppConfig config, ObjectMapper json, Resilience resilience,
            Supplier<software.amazon.awssdk.services.s3.S3Client> s3) {
        this.config = config;
        this.json = json;
        this.resilience = resilience;
        this.s3 = s3;
    }

    /** A speech chain, e.g. ["sarvam", "wisprflow"], in order. */
    public List<SpeechProvider> speechChain(List<String> names) {
        return names.stream().map(this::speech).toList();
    }

    public SpeechProvider speech(String name) {
        return switch (name) {
            case "mock" -> shared("mock-speech", MockAi.Speech::new);
            case "none" -> shared("no-speech", NoSpeech::new);
            case "sarvam" -> sarvam();
            case "bhashini" -> shared("bhashini", () -> new Bhashini(ai().bhashini(), json, timeout(), resilience));
            case "wisprflow" -> shared("wisprflow", () -> new WisprFlow(ai().wisprFlow(), json, timeout(), resilience));
            case "transcribe" -> shared("transcribe", () -> new AmazonTranscribe(
                    software.amazon.awssdk.services.transcribe.TranscribeClient.builder().region(region()).build(),
                    s3.get(), config.media().bucket(), json, TRANSCRIBE_TIMEOUT, resilience));
            default -> throw unknown("ai.speech", name);
        };
    }

    public TranslationProvider translation() {
        return switch (ai().translationProvider()) {
            case "mock" -> shared("mock-translation", MockAi.Translation::new);
            case "sarvam" -> sarvam();
            case "amazon" -> shared("amazon-translate", () -> new AmazonTranslate(
                    software.amazon.awssdk.services.translate.TranslateClient.builder().region(region()).build(),
                    resilience));
            default -> throw unknown("ai.translation.provider", ai().translationProvider());
        };
    }

    public LlmProvider llm() {
        return switch (ai().llmProvider()) {
            case "mock" -> shared("mock-llm", MockAi.Llm::new);
            case "bedrock" -> shared("bedrock", () -> new BedrockLlm(
                    BedrockRuntimeClient.builder().region(region()).build(),
                    ai().bedrockModelId().orElseThrow(() -> new IllegalStateException("ai.llm.bedrock.modelId is required")),
                    resilience));
            default -> throw unknown("ai.llm.provider", ai().llmProvider());
        };
    }

    public ImageModerator moderator() {
        return switch (ai().moderationProvider()) {
            case "mock" -> shared("mock-moderation", MockAi.Moderator::new);
            case "rekognition" -> rekognition();
            default -> throw unknown("ai.vision.moderation", ai().moderationProvider());
        };
    }

    public IssueDetector detector() {
        return switch (ai().detectionProvider()) {
            case "mock" -> shared("mock-vision", MockAi.Detector::new);
            case "rekognition" -> rekognition();
            default -> throw unknown("ai.vision.detection", ai().detectionProvider());
        };
    }

    private Sarvam sarvam() {
        return shared("sarvam", () -> new Sarvam(ai().sarvam(), json, timeout(), resilience));
    }

    private Rekognition rekognition() {
        var vision = ai().vision();
        return shared("rekognition", () -> new Rekognition(RekognitionClient.builder().region(region()).build(),
                vision.moderationMinConfidence(), vision.minLabelConfidence(), vision.maxLabels(), resilience));
    }

    @SuppressWarnings("unchecked")
    private <T> T shared(String key, Supplier<T> create) {
        return (T) created.computeIfAbsent(key, k -> create.get());
    }

    private AppConfig.Ai ai() {
        return config.ai();
    }

    private java.time.Duration timeout() {
        return config.resilience().timeout();
    }

    private Region region() {
        return Region.of(config.aws().region());
    }

    private static IllegalStateException unknown(String key, String value) {
        return new IllegalStateException("Unknown saksham." + key + ": " + value);
    }
}
