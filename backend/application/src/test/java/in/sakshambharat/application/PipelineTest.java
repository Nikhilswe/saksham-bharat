package in.sakshambharat.application;

import static in.sakshambharat.application.TestWorld.DELHI;
import static in.sakshambharat.application.TestWorld.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.application.complaint.CreateComplaint;
import in.sakshambharat.application.pipeline.DraftComplaint;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.shared.GeoPoint;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.Place;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class PipelineTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    private in.sakshambharat.domain.complaint.Complaint created(List<MediaKind> kinds, Place place) {
        var caller = w.citizen();
        var media = kinds.stream().map(k -> w.uploaded(caller, k)).toList();
        return w.createComplaint.execute(caller, new CreateComplaint.Input(media, place, NOW));
    }

    @Test
    void draftsFromVideoWithTranscriptTranslationAndRules() {
        var c = created(List.of(MediaKind.VIDEO), DELHI);
        assertThat(w.pipeline.execute(c.id(), Optional.empty(), "corr")).isEqualTo(DraftComplaint.Outcome.DRAFTED);

        var drafted = w.complaints.byId.get(c.id());
        var draft = drafted.requireDraft();
        assertThat(drafted.status()).isEqualTo(ComplaintStatus.DRAFT_READY);
        assertThat(draft.fields().departmentId()).isEqualTo("mcd-electrical"); // rule: delhi + streetlight
        assertThat(draft.transcript().orElseThrow().english()).isEqualTo("The streetlight has been broken for 3 days");
        assertThat(draft.generatedBy().orElseThrow().confidence()).isEqualTo(0.9);
        // The video's keyframe is moderated and identified by vision models; only text reaches the LLM.
        assertThat(w.audit.decisions).extracting(d -> d.stage())
                .containsExactlyInAnyOrder("moderate", "identify", "transcribe", "translate", "draft");
        assertThat(w.audit.decisions).filteredOn(d -> d.stage().equals("draft")).first()
                .satisfies(d -> assertThat(d.modelId()).isEqualTo("llm-1"));
        assertThat(w.outbox.published).contains(new DomainEvent.StatusChanged(c.id(), c.owner(), ComplaintStatus.DRAFT_READY));
    }

    @Test
    void transcribesEveryClipAndDecodesEveryVideoConcurrently() {
        var c = created(List.of(MediaKind.VIDEO, MediaKind.VIDEO, MediaKind.AUDIO, MediaKind.IMAGE), DELHI);
        w.pipeline.execute(c.id(), Optional.empty(), "corr");
        assertThat(w.scripted.speechCalls).hasSize(3); // two video soundtracks + one audio clip
        assertThat(w.scripted.translated).hasSize(1); // combined text translated once
    }

    @Test
    void fallsBackToTheSecondSpeechProvider() {
        w.scripted.primaryFailure = new IllegalStateException("primary down");
        var c = created(List.of(MediaKind.AUDIO), DELHI);
        w.pipeline.execute(c.id(), Optional.empty(), "corr");
        assertThat(w.scripted.speechCalls).containsExactly("primary", "fallback");
        assertThat(w.audit.decisions).extracting(d -> d.outputSummary()).anyMatch(s -> s.startsWith("failed"));
    }

    @Test
    void skipsTranslationForEnglishAndDraftsFromImagesAlone() {
        w.scripted.transcription = new SpeechProvider.Transcription(LanguageCode.EN, "Pothole on the main road", java.util.OptionalDouble.of(0.9), "stt");
        var english = created(List.of(MediaKind.AUDIO), DELHI);
        w.pipeline.execute(english.id(), Optional.empty(), "c");
        assertThat(w.scripted.translated).isEmpty();

        var images = created(List.of(MediaKind.IMAGE), DELHI);
        w.pipeline.execute(images.id(), Optional.empty(), "c");
        assertThat(w.complaints.byId.get(images.id()).requireDraft().transcript()).isEmpty();
    }

    @Test
    void rejectsWhenNothingCanBeHeardOrSeen() {
        w.scripted.extractedAudio = new byte[0];
        w.scripted.transcription = new SpeechProvider.Transcription(LanguageCode.HI, "  ", java.util.OptionalDouble.of(0.1), "stt");
        var c = created(List.of(MediaKind.AUDIO), DELHI);
        assertThat(w.pipeline.execute(c.id(), Optional.empty(), "c")).isEqualTo(DraftComplaint.Outcome.REJECTED);
        assertThat(w.complaints.byId.get(c.id()).status()).isEqualTo(ComplaintStatus.REJECTED);
    }

    @Test
    void flagsDraftsWithNumbersTheCitizenNeverSaid() {
        w.scripted.suggestion = new LlmProvider.DraftSuggestion("Streetlight at house 42 broken",
                "Broken for 3 days near house 42.", Category.STREETLIGHT, Priority.HIGH, 0.95, "llm-1");
        var c = created(List.of(MediaKind.AUDIO), DELHI);
        w.pipeline.execute(c.id(), Optional.empty(), "c");
        assertThat(w.complaints.byId.get(c.id()).requireDraft().generatedBy().orElseThrow().confidence()).isLessThan(0.6);
    }

    @Test
    void asksTheLlmToRouteWhenNoRuleMatches() {
        var elsewhere = new Place(new GeoPoint(20.3, 85.8, 5), Optional.empty(), Optional.of("bhubaneswar"), Optional.empty());
        var c = created(List.of(MediaKind.AUDIO), elsewhere);
        w.pipeline.execute(c.id(), Optional.empty(), "c");
        assertThat(w.complaints.byId.get(c.id()).requireDraft().fields().departmentId()).isEqualTo("jal-board");
        assertThat(w.audit.decisions).extracting(d -> d.stage()).contains("route");
    }

    private static final Place NO_CITY =
            new Place(new GeoPoint(20.3, 85.8, 5), Optional.empty(), Optional.empty(), Optional.empty());

    @Test
    void neverStoresADepartmentTheLlmMadeUp() {
        w.scripted.chosenDepartment = "made-up";
        var c = created(List.of(MediaKind.AUDIO), NO_CITY);
        assertThatThrownBy(() -> w.pipeline.execute(c.id(), Optional.empty(), "c")).hasMessageContaining("unknown department");
        assertThat(w.complaints.byId.get(c.id()).status()).isEqualTo(ComplaintStatus.DRAFTING); // retried later
    }

    @Test
    void rejectsAnInvalidAiDraftBeforeSpendingARoutingCall() {
        w.scripted.suggestion = new LlmProvider.DraftSuggestion("bad", "short", Category.ROADS, Priority.LOW, 0.9, "llm");
        var c = created(List.of(MediaKind.AUDIO), NO_CITY);
        assertThatThrownBy(() -> w.pipeline.execute(c.id(), Optional.empty(), "c")).hasMessageContaining("failed validation");
        assertThat(w.audit.decisions).extracting(d -> d.stage()).doesNotContain("route");
        assertThat(w.complaints.byId.get(c.id()).status()).isEqualTo(ComplaintStatus.DRAFTING);
    }

    @Test
    void failsClearlyWhenNoDepartmentsAreConfigured() {
        w.departmentRepo.all.clear();
        var c = created(List.of(MediaKind.AUDIO), NO_CITY);
        assertThatThrownBy(() -> w.pipeline.execute(c.id(), Optional.empty(), "c")).hasMessageContaining("No departments");
    }

    @Test
    void isIdempotentUnderRedelivery() {
        var c = created(List.of(MediaKind.AUDIO), DELHI);
        w.pipeline.execute(c.id(), Optional.empty(), "c");
        assertThat(w.pipeline.execute(c.id(), Optional.empty(), "c")).isEqualTo(DraftComplaint.Outcome.SKIPPED);
        assertThat(w.complaints.byId.get(c.id()).requireDraft().version()).isEqualTo(1);
    }
}
