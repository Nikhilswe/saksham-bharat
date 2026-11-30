package in.sakshambharat.application.pipeline;

import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.domain.complaint.Draft;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.port.TranslationProvider;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.LanguageCode;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Speech → English text (ADR 0017, 0026). Each source has its own provider chain from config
 * (e.g. video soundtracks: Sarvam, then Wispr Flow; voice recordings: Wispr Flow first). A
 * provider that fails hands over to the next. Clips are transcribed concurrently; the combined
 * text is translated once.
 */
public final class SpeechStage {
    private static final Logger log = LoggerFactory.getLogger(SpeechStage.class);

    /** Where a recording came from; each source has its own provider chain. */
    public enum Source { VIDEO, VOICE }

    /** One recording as 16 kHz mono WAV. */
    public record Clip(byte[] wav, Source source) {}

    private final List<SpeechProvider> video;
    private final List<SpeechProvider> voice;
    private final TranslationProvider translation;
    private final AiCalls ai;
    private final Metrics metrics;
    private final ExecutorService io;

    @Inject
    public SpeechStage(@Named("video") List<SpeechProvider> video, @Named("voice") List<SpeechProvider> voice,
            TranslationProvider translation, AiCalls ai, Metrics metrics, @Named("io") ExecutorService io) {
        if (video.isEmpty() || voice.isEmpty()) throw new IllegalArgumentException("Each speech chain needs a provider");
        this.video = List.copyOf(video);
        this.voice = List.copyOf(voice);
        this.translation = translation;
        this.ai = ai;
        this.metrics = metrics;
        this.io = io;
    }

    /**
     * The transcript of every clip, appended to what the citizen said before ("add details by
     * voice"). With no clips, the previous transcript stands.
     */
    public Optional<Draft.Transcript> transcribe(ComplaintId id, List<Clip> clips, Optional<Draft> previous) {
        var before = previous.flatMap(Draft::transcript);
        if (clips.isEmpty()) return before;
        var hint = before.map(Draft.Transcript::language);
        var results = Async.all(io, clips, clip -> transcribe(id, clip, hint));

        var language = results.getFirst().language();
        var said = String.join("\n", results.stream().map(SpeechProvider.Transcription::text).toList()).strip();
        var combined = (before.map(Draft.Transcript::original).orElse("") + "\n" + said).strip();
        if (combined.isBlank()) return Optional.empty();

        var english = language == LanguageCode.EN ? combined
                : ai.run(new AiCalls.Call(id, "translate", translation.name(), Optional.empty(), Hashing.sha256(combined)),
                        () -> translation.toEnglish(combined, language), text -> text.length() + " chars",
                        text -> translation.name());
        return Optional.of(new Draft.Transcript(language, combined, english));
    }

    private SpeechProvider.Transcription transcribe(ComplaintId id, Clip clip, Optional<LanguageCode> hint) {
        var chain = clip.source() == Source.VIDEO ? video : voice;
        var hash = Hashing.sha256(List.of(clip.wav()));
        var source = clip.source().name().toLowerCase(Locale.ROOT);
        RuntimeException failure = null;
        for (int i = 0; i < chain.size(); i++) {
            var provider = chain.get(i);
            try {
                return ai.run(new AiCalls.Call(id, "transcribe", provider.name(), Optional.empty(), hash),
                        () -> provider.transcribe(clip.wav(), hint),
                        t -> t.language().wire() + ", " + t.text().length() + " chars",
                        SpeechProvider.Transcription::modelId);
            } catch (RuntimeException e) {
                failure = e;
                if (i + 1 < chain.size()) {
                    var next = chain.get(i + 1);
                    log.warn("{} speech provider {} failed for {}, using {}", source, provider.name(), id, next.name(), e);
                    metrics.count("saksham.ai.speech_fallback", "source", source, "primary", provider.name(),
                            "fallback", next.name());
                }
            }
        }
        throw failure;
    }
}
