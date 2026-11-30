package in.sakshambharat.adapters.ai;

import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.shared.LanguageCode;
import java.util.Optional;
import java.util.OptionalDouble;

/**
 * The last link of a speech chain: hears nothing, so the draft is written from what the vision
 * model saw. Used when no speech provider is available (e.g. an account without Transcribe), so
 * a complaint with photos or video still gets drafted instead of retrying forever.
 */
public final class NoSpeech implements SpeechProvider {
    @Override
    public String name() {
        return "none";
    }

    @Override
    public Transcription transcribe(byte[] wav16kMono, Optional<LanguageCode> hint) {
        return new Transcription(hint.orElse(LanguageCode.EN), "", OptionalDouble.empty(), "none");
    }
}
