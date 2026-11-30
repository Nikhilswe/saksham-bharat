package in.sakshambharat.domain.port;

import in.sakshambharat.domain.shared.LanguageCode;
import java.util.Optional;
import java.util.OptionalDouble;

/**
 * Speech-to-text with language detection (ADR 0017, 0026). The pipeline tries a configured
 * chain of providers per source (video soundtrack, voice recording) and always hands them
 * 16 kHz mono WAV.
 */
public interface SpeechProvider {
    /** {@code confidence}: as reported by the provider; empty when it reports none. */
    record Transcription(LanguageCode language, String text, OptionalDouble confidence, String modelId) {}

    String name();

    Transcription transcribe(byte[] wav16kMono, Optional<LanguageCode> hint);
}
