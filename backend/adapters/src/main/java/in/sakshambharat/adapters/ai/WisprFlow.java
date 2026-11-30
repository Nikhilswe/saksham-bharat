package in.sakshambharat.adapters.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.WireEnum;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.resilience.Resilience;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpRequest;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalDouble;

/**
 * Wispr Flow speech-to-text ({@code POST /api}, ADR 0026): base64 16 kHz WAV, at most 25 MB or six
 * minutes. With a language hint the transcription is forced into that language; without one it
 * is limited to the languages Saksham supports.
 *
 * <p>Provisional: Wispr Flow's docs disagree on the request shape (this follows the prose
 * example) and don't list Indian-language support or data residency. Keep it off in beta and
 * prod until both are confirmed with them, then verify against the live API.
 */
public final class WisprFlow implements SpeechProvider {
    private static final String NAME = "wisprflow";
    /** The documented limit; larger clips go to the next provider in the chain. */
    private static final int MAX_BYTES = 25 * 1024 * 1024;

    private final URI endpoint;
    private final String apiKey;
    private final Http http;
    private final Resilience resilience;

    public WisprFlow(AppConfig.Ai.WisprFlow config, ObjectMapper json, Duration timeout, Resilience resilience) {
        this.endpoint = URI.create(config.baseUrl() + "/api");
        this.apiKey = config.apiKey().orElseThrow(() -> new IllegalStateException("ai.wisprflow.apiKey is required"));
        this.http = new Http(json, timeout);
        this.resilience = resilience;
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public Transcription transcribe(byte[] wav16kMono, Optional<LanguageCode> hint) {
        if (wav16kMono.length > MAX_BYTES) throw new IllegalArgumentException("Recording exceeds Wispr Flow's 25 MB limit");
        var languages = hint.map(l -> List.of(l.wire()))
                .orElseGet(() -> Arrays.stream(LanguageCode.values()).map(LanguageCode::wire).toList());
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("audio", Base64.getEncoder().encodeToString(wav16kMono));
        body.put("language", languages);
        try {
            var request = http.request(endpoint).header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(http.json().writeValueAsString(body))).build();
            var response = resilience.call(NAME, () -> http.send(request, NAME));
            var language = Optional.ofNullable(response.path("detected_language").asText(null))
                    .map(code -> WireEnum.fromWire(LanguageCode.class, code)).or(() -> hint)
                    .orElseThrow(() -> new IllegalStateException("Wispr Flow returned no language"));
            // Wispr Flow reports no confidence score.
            return new Transcription(language, response.path("text").asText(""), OptionalDouble.empty(), NAME);
        } catch (IOException e) {
            throw new IllegalStateException("Cannot build Wispr Flow request", e);
        }
    }
}
