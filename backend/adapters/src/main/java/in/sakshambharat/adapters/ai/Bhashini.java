package in.sakshambharat.adapters.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.resilience.Resilience;
import java.io.IOException;
import java.net.http.HttpRequest;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Bhashini (ULCA pipeline compute API) speech-to-text, the primary provider (ADR 0017). Bhashini's
 * ASR needs the source language; without a hint this fails fast, and the pipeline falls back to
 * Sarvam, which detects language. Terms of use must be confirmed before production.
 */
public final class Bhashini implements SpeechProvider {
    private static final String NAME = "bhashini";

    private final java.net.URI computeUrl;
    private final String apiKey;
    private final String serviceId;
    private final Http http;
    private final Resilience resilience;

    public Bhashini(AppConfig.Ai.Bhashini config, ObjectMapper json, Duration timeout, Resilience resilience) {
        this.computeUrl = config.computeUrl().orElseThrow(() -> new IllegalStateException("ai.bhashini.computeUrl is required"));
        this.apiKey = config.apiKey().orElseThrow(() -> new IllegalStateException("ai.bhashini.apiKey is required"));
        this.serviceId = config.asrServiceId().orElseThrow(() -> new IllegalStateException("ai.bhashini.asrServiceId is required"));
        this.http = new Http(json, timeout);
        this.resilience = resilience;
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public Transcription transcribe(byte[] wav, Optional<LanguageCode> hint) {
        var language = hint.orElseThrow(() -> new IllegalStateException("Bhashini needs a language hint"));
        Map<String, Object> body = Map.of(
                "pipelineTasks", List.of(Map.of("taskType", "asr", "config", Map.of(
                        "language", Map.of("sourceLanguage", language.wire()), "serviceId", serviceId,
                        "audioFormat", "wav", "samplingRate", 16_000))),
                "inputData", Map.of("audio", List.of(Map.of("audioContent", Base64.getEncoder().encodeToString(wav)))));
        try {
            var request = http.request(computeUrl).header("Authorization", apiKey).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(http.json().writeValueAsString(body))).build();
            var response = resilience.call(NAME, () -> http.send(request, NAME));
            var text = response.path("pipelineResponse").path(0).path("output").path(0).path("source").asText("");
            return new Transcription(language, text, java.util.OptionalDouble.empty(), serviceId);
        } catch (IOException e) {
            throw new IllegalStateException("Cannot build Bhashini request", e);
        }
    }
}
