package in.sakshambharat.application.complaint;

import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.complaint.Actor;
import in.sakshambharat.domain.complaint.CitizenAction;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.port.DepartmentRepository;
import in.sakshambharat.domain.port.MediaRepository;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import jakarta.inject.Inject;
import java.time.Clock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Everything a citizen can do to their complaint after creating it. Each action first checks
 * {@link CitizenAction#allowedIn}, the same table the app uses to decide which buttons to show.
 */
public final class CitizenActions {
    private final ComplaintStore store;
    private final DepartmentRepository departments;
    private final MediaRepository media;
    private final Auditor auditor;
    private final Metrics metrics;
    private final Clock clock;

    @Inject
    public CitizenActions(ComplaintStore store, DepartmentRepository departments, MediaRepository media,
            Auditor auditor, Metrics metrics, Clock clock) {
        this.store = store;
        this.departments = departments;
        this.media = media;
        this.auditor = auditor;
        this.metrics = metrics;
        this.clock = clock;
    }

    /** Edits the draft. {@code expectedVersion} is the version the citizen saw (optimistic concurrency). */
    public Complaint editDraft(Caller caller, ComplaintId id, int expectedVersion, DraftFields.Changes changes) {
        if (changes.isEmpty()) throw DomainException.validation(Map.of("changes", List.of("At least one field must change")));
        var current = allowed(caller, id, CitizenAction.EDIT);
        var draft = current.requireDraft();
        requireVersion(draft.version(), expectedVersion);
        changes.departmentId().ifPresent(dept -> departments.findById(dept)
                .orElseThrow(() -> DomainException.validation(Map.of("departmentId", List.of("Unknown department")))));
        var next = applyEdit(draft, changes);
        var saved = store.change(current, c -> c.withDraft(next, clock.instant()), List.of());
        auditEdit(caller, id, draft.fields(), next.fields(), next.version());
        return saved;
    }

    /** "Add details by voice": re-drafts with an extra recording (DRAFT_READY → DRAFTING). */
    public Complaint addDetailsByVoice(Caller caller, ComplaintId id, int expectedVersion, MediaId audio) {
        var current = allowed(caller, id, CitizenAction.EDIT);
        requireVersion(current.requireDraft().version(), expectedVersion);
        requireCompleted(caller, audio, MediaKind.AUDIO);
        var saved = store.change(current,
                c -> c.transition(ComplaintStatus.DRAFTING, Actor.CITIZEN, Optional.of("Details added by voice"), clock.instant()),
                List.of(new DomainEvent.DraftRequested(id, Optional.of(audio.toString()))), List.of(audio));
        auditor.byCaller(caller, "complaint.details_added", "complaint", id, Map.of(), Map.of("audio", audio.toString()));
        metrics.count("saksham.draft.redraft_by_voice");
        return saved;
    }

    /** Submits the draft version the citizen reviewed; a stale version is rejected. */
    public Complaint submit(Caller caller, ComplaintId id, int draftVersion) {
        var current = allowed(caller, id, CitizenAction.SUBMIT);
        requireVersion(current.requireDraft().version(), draftVersion);
        var saved = store.change(current,
                c -> c.transition(ComplaintStatus.SUBMITTED, Actor.CITIZEN, Optional.empty(), clock.instant()),
                List.of(new DomainEvent.ComplaintSubmitted(id)));
        auditor.byCaller(caller, "complaint.submitted", "complaint", id, Map.of(), Map.of("draftVersion", draftVersion));
        recordDraftAccuracy(current.requireDraft());
        return saved;
    }

    /** Escalates and brings the next portal follow-up forward to now. */
    public Complaint escalate(Caller caller, ComplaintId id, Optional<String> reason) {
        var current = allowed(caller, id, CitizenAction.ESCALATE);
        var now = clock.instant();
        var saved = store.change(current,
                c -> c.transition(ComplaintStatus.ESCALATED, Actor.CITIZEN, reason, now)
                        .withNextFollowUp(Optional.of(now), now),
                List.of());
        auditor.byCaller(caller, "complaint.escalated", "complaint", id, Map.of("status", current.status().wire()),
                Map.of("status", ComplaintStatus.ESCALATED.wire()));
        metrics.count("saksham.complaint.escalated", "by", "citizen");
        return saved;
    }

    /** Asks for an update: the tracker checks the portal and follows up on its next run. */
    public Complaint askUpdate(Caller caller, ComplaintId id, Optional<String> text, Optional<MediaId> voiceNote) {
        if (text.isEmpty() && voiceNote.isEmpty()) {
            throw DomainException.validation(Map.of("text", List.of("Provide text or a voice note")));
        }
        voiceNote.ifPresent(v -> requireCompleted(caller, v, MediaKind.AUDIO));
        var current = allowed(caller, id, CitizenAction.ASK_UPDATE);
        var now = clock.instant();
        var saved = store.change(current, c -> c.withNextFollowUp(Optional.of(now), now), List.of(),
                voiceNote.stream().toList());
        auditor.byCaller(caller, "complaint.update_requested", "complaint", id, Map.of(),
                Map.of("viaVoice", voiceNote.isPresent()));
        return saved;
    }

    /** The citizen confirms the fix with a short video, or reopens (→ ESCALATED). */
    public Complaint confirmResolution(Caller caller, ComplaintId id, boolean resolved, Optional<MediaId> video,
            Optional<String> reason) {
        var current = store.getOwned(caller, id);
        var action = resolved ? CitizenAction.CONFIRM_RESOLVED : CitizenAction.REOPEN;
        requireAllowed(current, action);
        if (resolved) {
            var proof = video.orElseThrow(() -> DomainException.validation(
                    Map.of("videoMediaId", List.of("A short video is required to confirm"))));
            requireCompleted(caller, proof, MediaKind.VIDEO);
        }
        var now = clock.instant();
        var to = resolved ? ComplaintStatus.CLOSED : ComplaintStatus.ESCALATED;
        var saved = store.change(current,
                c -> {
                    var moved = c.transition(to, Actor.CITIZEN, resolved ? Optional.of("Confirmed by citizen") : reason, now);
                    return resolved ? moved.withNextFollowUp(Optional.empty(), now)
                            : moved.withNextFollowUp(Optional.of(now), now);
                },
                List.of(new DomainEvent.StatusChanged(id, current.owner(), to)),
                resolved ? video.stream().toList() : List.of()); // the proof of fix is kept with the complaint
        metrics.count("saksham.complaint.resolution_confirmed", "result", resolved ? "fixed" : "reopened");
        auditor.byCaller(caller, resolved ? "complaint.closed" : "complaint.reopened", "complaint", id,
                Map.of("status", current.status().wire()), Map.of("status", to.wire()));
        return saved;
    }

    // ---- helpers ----------------------------------------------------------------------------

    /**
     * The best live signal of AI draft quality: which fields citizens changed before submitting.
     * A field edited often means the model gets it wrong often.
     */
    private void recordDraftAccuracy(in.sakshambharat.domain.complaint.Draft submitted) {
        var provider = submitted.generatedBy().map(p -> p.provider()).orElse("none");
        metrics.count("saksham.draft.submitted", "edited", String.valueOf(!submitted.editedFields().isEmpty()),
                "provider", provider);
        for (var field : submitted.editedFields()) {
            metrics.count("saksham.draft.edited_field", "field", field.name().toLowerCase(java.util.Locale.ROOT),
                    "provider", provider);
        }
    }

    private Complaint allowed(Caller caller, ComplaintId id, CitizenAction action) {
        var complaint = store.getOwned(caller, id);
        requireAllowed(complaint, action);
        return complaint;
    }

    private static void requireAllowed(Complaint complaint, CitizenAction action) {
        if (!CitizenAction.allowedIn(complaint.status()).contains(action)) {
            throw DomainException.of(ErrorCode.ILLEGAL_TRANSITION,
                    action + " is not allowed while the complaint is " + complaint.status());
        }
    }

    private static void requireVersion(int current, int expected) {
        if (current != expected) {
            throw DomainException.conflict("Draft changed (now version " + current + "); reload and try again");
        }
    }

    private void requireCompleted(Caller caller, MediaId id, MediaKind kind) {
        var upload = media.findById(id).filter(u -> u.owner().equals(caller.userId()))
                .orElseThrow(() -> DomainException.notFound("Media " + id));
        if (upload.kind() != kind) throw DomainException.validation(Map.of("media", List.of("Expected " + kind.wire())));
        if (upload.status() != MediaUpload.Status.COMPLETED) throw DomainException.conflict("Media upload not completed");
    }

    private in.sakshambharat.domain.complaint.Draft applyEdit(in.sakshambharat.domain.complaint.Draft draft,
            DraftFields.Changes changes) {
        try {
            return draft.edit(changes, clock.instant());
        } catch (IllegalArgumentException e) {
            throw DomainException.validation(Map.of("changes", List.of(e.getMessage())));
        }
    }

    /** Audits only the fields that changed, with before and after values (app brief §6). */
    private void auditEdit(Caller caller, ComplaintId id, DraftFields before, DraftFields after, int version) {
        Map<String, Object> was = new HashMap<>();
        Map<String, Object> now = new HashMap<>();
        for (var field : after.diff(before)) {
            was.put(field.name().toLowerCase(java.util.Locale.ROOT), valueOf(before, field));
            now.put(field.name().toLowerCase(java.util.Locale.ROOT), valueOf(after, field));
        }
        now.put("draftVersion", version);
        auditor.byCaller(caller, "draft.edited", "complaint", id, was, now);
    }

    private static Object valueOf(DraftFields f, DraftFields.Field field) {
        return switch (field) {
            case TITLE -> f.title();
            case DESCRIPTION -> f.description();
            case CATEGORY -> f.category().wire();
            case DEPARTMENT_ID -> f.departmentId();
            // Location is coarsened in the audit trail (ADR 0021).
            case PLACE -> f.place().point().coarse().toString();
            case PRIORITY -> f.priority().wire();
        };
    }
}
