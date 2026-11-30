package in.sakshambharat.application;

import static in.sakshambharat.application.TestWorld.DELHI;
import static in.sakshambharat.application.TestWorld.NOW;
import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.application.complaint.CreateComplaint;
import in.sakshambharat.application.pipeline.DraftComplaint;
import in.sakshambharat.application.pipeline.SpeechStage;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.port.IssueDetector;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.shared.LanguageCode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.OptionalDouble;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * ADR 0026: images go to specialised vision models, speech to per-source chains, and the LLM
 * only ever receives text.
 */
class VisionPipelineTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    private in.sakshambharat.domain.complaint.Complaint created(MediaKind... kinds) {
        var caller = w.citizen();
        var media = List.of(kinds).stream().map(k -> w.uploaded(caller, k)).toList();
        return w.createComplaint.execute(caller, new CreateComplaint.Input(media, DELHI, NOW));
    }

    @Test
    void theLlmGetsTextAndSightingsNeverImages() {
        var c = created(MediaKind.VIDEO, MediaKind.IMAGE);
        assertThat(w.pipeline.execute(c.id(), Optional.empty(), "c")).isEqualTo(DraftComplaint.Outcome.DRAFTED);

        var input = w.scripted.lastDraftInput;
        assertThat(input.englishTranscript()).isEqualTo("The streetlight has been broken for 3 days");
        // One sighting per label, however many images showed it.
        assertThat(input.seen()).containsExactly(new LlmProvider.Sighting("Street Light", Category.STREETLIGHT, 0.93));
        assertThat(w.scripted.detectedImageSizes).as("keyframe and photo both identified").hasSize(2);
        assertThat(w.metrics.countOf("saksham.ai.vision_agreement{agrees=true,provider=llm-mock}")).isEqualTo(1);
    }

    @Test
    void unsafeMediaRejectsTheComplaintBeforeAnyOtherStage() {
        w.scripted.unsafeLabels = List.of("Explicit Nudity");
        var c = created(MediaKind.VIDEO);
        assertThat(w.pipeline.execute(c.id(), Optional.empty(), "c")).isEqualTo(DraftComplaint.Outcome.REJECTED);

        var rejected = w.complaints.byId.get(c.id());
        assertThat(rejected.status()).isEqualTo(ComplaintStatus.REJECTED);
        assertThat(rejected.timeline().getLast().note()).hasValueSatisfying(n -> assertThat(n).contains("can't be accepted"));
        assertThat(w.scripted.speechCalls).isEmpty();
        assertThat(w.scripted.lastDraftInput).isNull();
        assertThat(w.metrics.countOf("saksham.ai.moderation.blocked{provider=moderation-mock}")).isEqualTo(1);
        assertThat(w.audit.actions()).contains("media.blocked");
    }

    @Test
    void draftsFromPhotosAloneUsingWhatTheVisionModelSaw() {
        w.scripted.detected = List.of(new IssueDetector.Label("Pothole", 0.88), new IssueDetector.Label("Car", 0.99));
        var c = created(MediaKind.IMAGE);
        assertThat(w.pipeline.execute(c.id(), Optional.empty(), "c")).isEqualTo(DraftComplaint.Outcome.DRAFTED);
        assertThat(w.scripted.lastDraftInput.englishTranscript()).isEmpty();
        // "Car" isn't a civic issue in the label table, so it isn't passed on.
        assertThat(w.scripted.lastDraftInput.seen()).extracting(LlmProvider.Sighting::category)
                .containsExactly(Category.ROADS);
        assertThat(w.metrics.countOf("saksham.ai.vision_agreement{agrees=false,provider=llm-mock}")).isEqualTo(1);
    }

    @Test
    void dropsLabelsBelowTheConfidenceThreshold() {
        w.scripted.detected = List.of(new IssueDetector.Label("garbage", 0.4));
        var c = created(MediaKind.IMAGE);
        assertThat(w.pipeline.execute(c.id(), Optional.empty(), "c")).isEqualTo(DraftComplaint.Outcome.REJECTED);
        assertThat(w.complaints.byId.get(c.id()).timeline().getLast().note())
                .hasValueSatisfying(n -> assertThat(n).contains("couldn't hear or see"));
    }

    @Test
    void numbersInSightingsCountAsGrounded() {
        w.scripted.detected = List.of(new IssueDetector.Label("Pothole", 0.9));
        w.scripted.transcription = new SpeechProvider.Transcription(LanguageCode.EN, "Big pothole here",
                OptionalDouble.empty(), "stt");
        w.scripted.suggestion = new LlmProvider.DraftSuggestion("Pothole on the road", "A large pothole on the road.",
                Category.ROADS, in.sakshambharat.domain.complaint.Priority.MEDIUM, 0.8, "llm-1");
        var c = created(MediaKind.VIDEO);
        w.pipeline.execute(c.id(), Optional.empty(), "c");
        assertThat(w.complaints.byId.get(c.id()).requireDraft().generatedBy().orElseThrow().confidence()).isEqualTo(0.8);
    }

    @Test
    void eachSourceUsesItsOwnSpeechChain() {
        var calls = Collections.synchronizedList(new ArrayList<String>());
        var videoPrimary = speech("sarvam", calls, true);
        var videoBackup = speech("wisprflow", calls, false);
        var voicePrimary = speech("wisprflow-voice", calls, false);
        var stage = new SpeechStage(List.of(videoPrimary, videoBackup), List.of(voicePrimary, videoPrimary),
                w.scripted.translation, w.aiCalls, w.metrics, w.io);
        var id = new in.sakshambharat.domain.shared.Ids.ComplaintId(java.util.UUID.randomUUID());

        stage.transcribe(id, List.of(new SpeechStage.Clip(new byte[] {1}, SpeechStage.Source.VIDEO)), Optional.empty());
        assertThat(calls).containsExactly("sarvam", "wisprflow"); // Sarvam failed, Wispr Flow answered
        assertThat(w.metrics.countOf("saksham.ai.speech_fallback{source=video,primary=sarvam,fallback=wisprflow}"))
                .isEqualTo(1);

        calls.clear();
        stage.transcribe(id, List.of(new SpeechStage.Clip(new byte[] {2}, SpeechStage.Source.VOICE)), Optional.empty());
        assertThat(calls).containsExactly("wisprflow-voice");
    }

    @Test
    void voiceRecordingsAreConvertedToWavBeforeTranscription() {
        var c = created(MediaKind.AUDIO);
        w.pipeline.execute(c.id(), Optional.empty(), "c");
        assertThat(w.scripted.convertedVoice).hasSize(1);
    }

    private static SpeechProvider speech(String name, List<String> calls, boolean fails) {
        return new SpeechProvider() {
            public String name() { return name; }

            public Transcription transcribe(byte[] wav, Optional<LanguageCode> hint) {
                calls.add(name);
                if (fails) throw new IllegalStateException(name + " down");
                return new Transcription(LanguageCode.EN, "pothole", OptionalDouble.empty(), name);
            }
        };
    }
}
