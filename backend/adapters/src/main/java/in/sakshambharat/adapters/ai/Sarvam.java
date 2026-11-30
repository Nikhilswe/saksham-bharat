package in.sakshambharat.adapters.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.port.TranslationProvider;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.WireEnum;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.resilience.Resilience;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpRequest;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Sarvam AI speech-to-text and translation (ADR 0017). Indian provider; enabled only after
 * the product owner approves it (paid). Language codes are BCP 47 with region, e.g. {@code hi-IN}.
 */
public final class Sarvam implements SpeechProvider, TranslationProvider {
    private static final String NAME = "sarvam";

    private final AppConfig.Ai.Sarvam config;
    private final String apiKey;
    private final Http http;
    private final Resilience resilience;

    public Sarvam(AppConfig.Ai.Sarvam config, ObjectMapper json, Duration timeout, Resilience resilience) {
        this.config = config;
        this.apiKey = config.apiKey().orElseThrow(() -> new IllegalStateException("ai.sarvam.apiKey is required"));
        this.http = new Http(json, timeout);
        this.resilience = resilience;
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public Transcription transcribe(byte[] wav, Optional<LanguageCode> hint) {
        var boundary = "saksham-" + UUID.randomUUID();
        var body = multipart(boundary, Map.of("model", config.sttModel(),
                "language_code", hint.map(Sarvam::regional).orElse("unknown")), wav, "audio/wav");
        var request = http.request(URI.create(config.baseUrl() + "/speech-to-text"))
                .header("api-subscription-key", apiKey)
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
        var response = resilience.call(NAME, () -> http.send(request, NAME));
        var language = fromRegional(response.path("language_code").asText(null)).or(() -> hint).orElse(LanguageCode.HI);
        // Sarvam's speech-to-text response has no confidence score.
        return new Transcription(language, response.path("transcript").asText(""), java.util.OptionalDouble.empty(),
                config.sttModel());
    }

    @Override
    public String toEnglish(String text, LanguageCode from) {
        try {
            var payload = http.json().writeValueAsString(Map.of("input", text, "source_language_code", regional(from),
                    "target_language_code", "en-IN"));
            var request = http.request(URI.create(config.baseUrl() + "/translate"))
                    .header("api-subscription-key", apiKey).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload)).build();
            return resilience.call(NAME, () -> http.send(request, NAME)).path("translated_text").asText();
        } catch (IOException e) {
            throw new IllegalStateException("Cannot build Sarvam request", e);
        }
    }

    static String regional(LanguageCode code) {
        return code.wire() + "-IN";
    }

    static Optional<LanguageCode> fromRegional(String code) {
        if (code == null || code.isBlank()) return Optional.empty();
        try {
            return Optional.of(WireEnum.fromWire(LanguageCode.class, code.split("-")[0]));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    private static byte[] multipart(String boundary, Map<String, String> fields, byte[] file, String mimeType) {
        try (var out = new ByteArrayOutputStream()) {
            for (var f : fields.entrySet()) {
                out.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + f.getKey() + "\"\r\n\r\n"
                        + f.getValue() + "\r\n").getBytes(StandardCharsets.UTF_8));
            }
            out.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio\"\r\n"
                    + "Content-Type: " + mimeType + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            out.write(file);
            out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
