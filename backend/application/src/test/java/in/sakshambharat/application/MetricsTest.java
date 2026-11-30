package in.sakshambharat.application;

import static in.sakshambharat.application.TestWorld.DELHI;
import static in.sakshambharat.application.TestWorld.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.application.complaint.CreateComplaint;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.port.PortalAdapter;
import in.sakshambharat.domain.shared.GeoPoint;
import in.sakshambharat.domain.shared.Place;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** The metrics Saksham is run on (ADR 0025): AI quality, pipeline SLO, filing, tracking. */
class MetricsTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    @Test
    void recordsAiQualityForEveryDraft() {
        w.draftReady(w.citizen());
        var m = w.metrics;
        assertThat(m.countOf("saksham.pipeline.outcome{outcome=drafted}")).isEqualTo(1);
        assertThat(m.countOf("saksham.ai.routing{source=rule}")).isEqualTo(1);
        assertThat(m.observations.get("saksham.ai.draft.confidence{provider=llm-mock}")).containsExactly(0.9);
        assertThat(m.observations.get("saksham.ai.hallucination.ungrounded_numbers{provider=llm-mock}")).containsExactly(0.0);
        assertThat(m.timings).contains("saksham.ai.call{stage=transcribe,provider=primary,outcome=ok}",
                "saksham.ai.call{stage=translate,provider=translate-mock,outcome=ok}",
                "saksham.ai.call{stage=draft,provider=llm-mock,outcome=ok}",
                "saksham.pipeline.draft_ready_latency{kind=first}");
        assertThat(m.countOf("saksham.complaint.created{media=video}")).isEqualTo(1);
    }

    @Test
    void flagsHallucinatedNumbersAsLowConfidence() {
        w.scripted.suggestion = new LlmProvider.DraftSuggestion("Streetlight at house 42 broken",
                "Broken for 3 days near house 42.", Category.STREETLIGHT, Priority.HIGH, 0.95, "llm-1");
        w.draftReady(w.citizen());
        assertThat(w.metrics.countOf("saksham.ai.hallucination.flagged{provider=llm-mock,kind=ungrounded_number}")).isEqualTo(1);
        assertThat(w.metrics.countOf("saksham.ai.draft.low_confidence{provider=llm-mock}")).isEqualTo(1);
    }

    @Test
    void recordsFallbacksRejectedOutputAndLlmRouting() {
        w.scripted.primaryFailure = new IllegalStateException("down");
        var elsewhere = new Place(new GeoPoint(20.3, 85.8, 5), Optional.empty(), Optional.of("bhubaneswar"), Optional.empty());
        var caller = w.citizen();
        var c = w.createComplaint.execute(caller, new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.AUDIO)),
                elsewhere, NOW));
        w.pipeline.execute(c.id(), Optional.empty(), "c");
        assertThat(w.metrics.countOf("saksham.ai.speech_fallback{source=voice,primary=primary,fallback=fallback}")).isEqualTo(1);
        assertThat(w.metrics.timings).contains("saksham.ai.call{stage=transcribe,provider=primary,outcome=failed}");
        assertThat(w.metrics.countOf("saksham.ai.routing{source=llm}")).isEqualTo(1);

        w.scripted.chosenDepartment = "made-up";
        var d = w.createComplaint.execute(caller, new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.AUDIO)),
                elsewhere, NOW));
        assertThatThrownBy(() -> w.pipeline.execute(d.id(), Optional.empty(), "c")).isInstanceOf(IllegalStateException.class);
        assertThat(w.metrics.countOf("saksham.ai.output_rejected{stage=route,reason=unknown_department}")).isEqualTo(1);
    }

    @Test
    void measuresDraftAccuracyByWhatCitizensEdit() {
        var caller = w.citizen();
        var ready = w.draftReady(caller);
        w.actions.editDraft(caller, ready.id(), 1, new DraftFields.Changes(Optional.of("Lamp post is dark"), Optional.empty(),
                Optional.of(Category.ELECTRICITY), Optional.empty(), Optional.empty(), Optional.empty()));
        w.actions.submit(caller, ready.id(), 2);
        assertThat(w.metrics.countOf("saksham.draft.submitted{edited=true,provider=llm-mock}")).isEqualTo(1);
        assertThat(w.metrics.countOf("saksham.draft.edited_field{field=title,provider=llm-mock}")).isEqualTo(1);
        assertThat(w.metrics.countOf("saksham.draft.edited_field{field=category,provider=llm-mock}")).isEqualTo(1);
    }

    @Test
    void recordsFilingTrackingAndSla() {
        var filed = w.filed(w.citizen());
        assertThat(w.metrics.countOf("saksham.filing.outcome{portal=portal-mock,outcome=filed}")).isEqualTo(1);
        assertThat(w.metrics.timings).contains("saksham.filing.time_to_file{by=portal}");

        w.clock.advance(Duration.ofDays(4)); // past the 3-day SLA
        w.tracker.execute(10, "c");
        assertThat(w.metrics.countOf("saksham.sla.breached{priority=high}")).isEqualTo(1);
        assertThat(w.metrics.countOf("saksham.tracker.result{result=escalated}")).isEqualTo(1);

        w.scripted.portalStatus = new PortalAdapter.PortalStatus(PortalAdapter.PortalState.RESOLVED, Optional.empty());
        w.complaints.byId.computeIfPresent(filed.id(), (id, c) -> c.withNextFollowUp(Optional.of(w.clock.instant()),
                c.updatedAt()));
        w.tracker.execute(10, "c");
        assertThat(w.metrics.timings).contains("saksham.complaint.resolution_time{portal=portal-mock}");
    }

    @Test
    void noopMetricsAcceptEverything() {
        var noop = Metrics.noop();
        noop.count("x", "a", "b");
        noop.time("x", Duration.ZERO);
        noop.observe("x", 1.0);
    }
}
