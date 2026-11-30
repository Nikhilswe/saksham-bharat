package in.sakshambharat.application;

import static in.sakshambharat.application.Errors.assertCode;
import static in.sakshambharat.application.TestWorld.DELHI;
import static in.sakshambharat.application.TestWorld.NOW;
import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.application.complaint.CreateComplaint;
import in.sakshambharat.application.shared.RecordClientEvents;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.shared.Ids.MediaId;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class ComplaintLifecycleTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    private static DraftFields.Changes title(String t) {
        return new DraftFields.Changes(Optional.of(t), Optional.empty(), Optional.empty(), Optional.empty(),
                Optional.empty(), Optional.empty());
    }

    @Test
    void createsWithAPublicReferenceAndStartsThePipeline() {
        var caller = w.citizen();
        var complaint = w.createComplaint.execute(caller,
                new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.VIDEO)), DELHI, NOW));

        assertThat(complaint.publicRef()).isEqualTo("SB-2026-00001");
        assertThat(complaint.status()).isEqualTo(ComplaintStatus.DRAFTING);
        assertThat(w.outbox.published).containsExactly(new DomainEvent.DraftRequested(complaint.id(), Optional.empty()));
        assertThat(w.audit.actions()).containsExactly("complaint.created");
        assertThat(w.readComplaints.get(caller, complaint.id())).isEqualTo(complaint);
        assertThat(w.readComplaints.list(caller, Optional.empty(), 500).items()).containsExactly(complaint);
    }

    @Test
    void enforcesMediaRules() {
        var caller = w.citizen();
        var video = w.uploaded(caller, MediaKind.VIDEO);
        assertCode(ErrorCode.VALIDATION_FAILED, () -> create(caller, List.of()));
        assertCode(ErrorCode.VALIDATION_FAILED, () -> create(caller, List.of(video, video)));
        assertCode(ErrorCode.NOT_FOUND, () -> create(caller, List.of(new MediaId(UUID.randomUUID()))));
        assertCode(ErrorCode.NOT_FOUND, () -> create(caller, List.of(w.uploaded(w.citizen(), MediaKind.VIDEO))));

        var pending = w.uploaded(caller, MediaKind.AUDIO);
        w.media.update(new MediaUpload(pending, caller.userId(), MediaKind.AUDIO, "audio/mp4", 1, Optional.of(1L),
                "a".repeat(64), "k", "u", MediaUpload.Status.PENDING, NOW));
        assertCode(ErrorCode.CONFLICT, () -> create(caller, List.of(pending)));

        var sixImages = new ArrayList<MediaId>();
        IntStream.range(0, 6).forEach(i -> sixImages.add(w.uploaded(caller, MediaKind.IMAGE)));
        assertCode(ErrorCode.VALIDATION_FAILED, () -> create(caller, sixImages));
        assertCode(ErrorCode.CONSENT_REQUIRED, () -> create(w.citizenWithoutConsent(), List.of(video)));
    }

    @Test
    void appliesTheMonthlyQuotaOfThePlan() {
        var caller = w.citizen(); // FREE quota is 3 in this world
        for (int i = 0; i < 3; i++) create(caller, List.of(w.uploaded(caller, MediaKind.VIDEO)));
        assertCode(ErrorCode.QUOTA_EXCEEDED, () -> create(caller, List.of(w.uploaded(caller, MediaKind.VIDEO))));

        w.billing.plans.put(caller.userId(), Entitlement.PLUS);
        create(caller, List.of(w.uploaded(caller, MediaKind.VIDEO)));

        w.clock.advance(Duration.ofDays(5)); // into December: the count resets
        w.billing.plans.remove(caller.userId());
        create(caller, List.of(w.uploaded(caller, MediaKind.VIDEO)));
    }

    @Test
    void editsTheDraftWithVersionsAndAuditsBeforeAndAfter() {
        var caller = w.citizen();
        var ready = w.draftReady(caller);

        var edited = w.actions.editDraft(caller, ready.id(), 1, new DraftFields.Changes(Optional.of("Lamp post dark"),
                Optional.empty(), Optional.of(Category.ELECTRICITY), Optional.of("jal-board"), Optional.of(DELHI),
                Optional.of(Priority.URGENT)));

        var draft = edited.requireDraft();
        assertThat(draft.version()).isEqualTo(2);
        assertThat(draft.fields().title()).isEqualTo("Lamp post dark");
        var entry = w.audit.entries.getLast();
        assertThat(entry.action()).isEqualTo("draft.edited");
        assertThat(entry.before()).containsEntry("title", "Streetlight broken for 3 days").containsEntry("priority", "high");
        assertThat(entry.after()).containsEntry("title", "Lamp post dark").containsEntry("priority", "urgent")
                .containsEntry("draftVersion", 2).doesNotContainKey("place");
    }

    @Test
    void rejectsStaleUnknownOrInvalidEdits() {
        var caller = w.citizen();
        var ready = w.draftReady(caller);
        assertCode(ErrorCode.CONFLICT, () -> w.actions.editDraft(caller, ready.id(), 7, title("Valid new title")));
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.actions.editDraft(caller, ready.id(), 1, title("abc")));
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.actions.editDraft(caller, ready.id(), 1,
                new DraftFields.Changes(Optional.empty(), Optional.empty(), Optional.empty(), Optional.of("nope"),
                        Optional.empty(), Optional.empty())));
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.actions.editDraft(caller, ready.id(), 1,
                new DraftFields.Changes(Optional.empty(), Optional.empty(), Optional.empty(), Optional.empty(),
                        Optional.empty(), Optional.empty())));
        assertCode(ErrorCode.NOT_FOUND, () -> w.actions.editDraft(w.citizen(), ready.id(), 1, title("Valid new title")));
    }

    @Test
    void addingDetailsByVoiceRedrafts() {
        var caller = w.citizen();
        var ready = w.draftReady(caller);
        var audio = w.uploaded(caller, MediaKind.AUDIO);

        var redrafting = w.actions.addDetailsByVoice(caller, ready.id(), 1, audio);
        assertThat(redrafting.status()).isEqualTo(ComplaintStatus.DRAFTING);
        assertThat(w.outbox.published).contains(new DomainEvent.DraftRequested(ready.id(), Optional.of(audio.toString())));

        w.pipeline.execute(ready.id(), Optional.of(audio), "c");
        var redrafted = w.complaints.byId.get(ready.id());
        assertThat(redrafted.status()).isEqualTo(ComplaintStatus.DRAFT_READY);
        assertThat(redrafted.requireDraft().version()).isEqualTo(2);
        // The new recording is appended to what the citizen said before.
        assertThat(redrafted.requireDraft().transcript().orElseThrow().original()).contains("\n");
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.actions.addDetailsByVoice(caller, ready.id(), 2,
                w.uploaded(caller, MediaKind.VIDEO)));
    }

    @Test
    void submitsOnlyTheReviewedVersion() {
        var caller = w.citizen();
        var ready = w.draftReady(caller);
        assertCode(ErrorCode.CONFLICT, () -> w.actions.submit(caller, ready.id(), 2));

        var submitted = w.actions.submit(caller, ready.id(), 1);
        assertThat(submitted.status()).isEqualTo(ComplaintStatus.SUBMITTED);
        assertThat(w.outbox.published).contains(new DomainEvent.ComplaintSubmitted(ready.id()));
        assertCode(ErrorCode.ILLEGAL_TRANSITION, () -> w.actions.submit(caller, ready.id(), 1));
    }

    @Test
    void escalatesAndAsksForUpdatesOnFiledComplaints() {
        var caller = w.citizen();
        var filed = w.filed(caller);
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.actions.askUpdate(caller, filed.id(), Optional.empty(), Optional.empty()));

        var asked = w.actions.askUpdate(caller, filed.id(), Optional.of("Any news?"), Optional.empty());
        assertThat(asked.nextFollowUpAt()).contains(w.clock.instant());

        var escalated = w.actions.escalate(caller, filed.id(), Optional.of("Still dark"));
        assertThat(escalated.status()).isEqualTo(ComplaintStatus.ESCALATED);
        assertThat(escalated.timeline().getLast().note()).contains("Still dark");
        assertCode(ErrorCode.ILLEGAL_TRANSITION, () -> w.actions.escalate(caller, filed.id(), Optional.empty()));
        assertThat(w.actions.askUpdate(caller, filed.id(), Optional.empty(), Optional.of(w.uploaded(caller, MediaKind.AUDIO)))
                .status()).isEqualTo(ComplaintStatus.ESCALATED);
    }

    @Test
    void confirmsResolutionWithVideoOrReopens() {
        var caller = w.citizen();
        var filed = w.filed(caller);
        w.scripted.portalStatus = new in.sakshambharat.domain.port.PortalAdapter.PortalStatus(
                in.sakshambharat.domain.port.PortalAdapter.PortalState.RESOLVED, Optional.of("Lamp replaced"));
        w.clock.advance(Duration.ofDays(3));
        w.tracker.execute(10, "c");
        assertThat(w.complaints.byId.get(filed.id()).status()).isEqualTo(ComplaintStatus.RESOLVED_PENDING_CONFIRMATION);

        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.actions.confirmResolution(caller, filed.id(), true,
                Optional.empty(), Optional.empty()));
        var reopened = w.actions.confirmResolution(caller, filed.id(), false, Optional.empty(), Optional.of("Still dark"));
        assertThat(reopened.status()).isEqualTo(ComplaintStatus.ESCALATED);
        assertCode(ErrorCode.ILLEGAL_TRANSITION, () -> w.actions.confirmResolution(caller, filed.id(), true,
                Optional.of(w.uploaded(caller, MediaKind.VIDEO)), Optional.empty()));
    }

    @Test
    void closesWhenTheCitizenConfirms() {
        var caller = w.citizen();
        var filed = w.filed(caller);
        w.scripted.portalStatus = new in.sakshambharat.domain.port.PortalAdapter.PortalStatus(
                in.sakshambharat.domain.port.PortalAdapter.PortalState.RESOLVED, Optional.empty());
        w.clock.advance(Duration.ofDays(3));
        w.tracker.execute(10, "c");

        var closed = w.actions.confirmResolution(caller, filed.id(), true, Optional.of(w.uploaded(caller, MediaKind.VIDEO)),
                Optional.empty());
        assertThat(closed.status()).isEqualTo(ComplaintStatus.CLOSED);
        assertThat(closed.nextFollowUpAt()).isEmpty();
        assertThat(w.audit.actions()).contains("complaint.closed");
    }

    @Test
    void listsDepartmentsAndStoresAppAuditEvents() {
        assertThat(w.departments.list()).hasSize(2);
        var caller = w.citizen();
        var context = Map.<String, Object>of("platform", "android", "appVersion", "1.0.0", "screen", "DraftReview");
        var events = List.of(new RecordClientEvents.ClientEvent(NOW, "draft.viewed", "complaint", "x", Map.of(), Map.of(),
                "app-corr-7", context));
        assertThat(w.clientEvents.execute(caller, events)).isEqualTo(1);
        var entry = w.audit.entries.getLast();
        assertThat(entry.action()).isEqualTo("app.draft.viewed");
        // Joins the app's own API call, says where it happened, and the actor is the caller.
        assertThat(entry.correlationId()).isEqualTo("app-corr-7");
        assertThat(entry.context()).containsEntry("screen", "DraftReview");
        assertThat(entry.actorId()).contains(caller.userId().toString());
        var tooMany = IntStream.range(0, 101).mapToObj(i -> events.getFirst()).toList();
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.clientEvents.execute(caller, tooMany));
    }

    private void create(in.sakshambharat.application.shared.Caller caller, List<MediaId> media) {
        w.createComplaint.execute(caller, new CreateComplaint.Input(media, DELHI, w.clock.instant()));
    }
}
