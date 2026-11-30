package in.sakshambharat.domain.complaint;

import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.Place;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The complaint aggregate. Immutable: every change returns a new instance. All status changes
 * go through {@link #transition}, which enforces the state machine and appends to the timeline,
 * so no code path can skip either.
 */
public record Complaint(
        ComplaintId id,
        String publicRef,
        UserId owner,
        ComplaintStatus status,
        Optional<Draft> draft,
        List<MediaId> mediaIds,
        Place capturedAt,
        Instant capturedTime,
        Optional<Filing> filing,
        Optional<Instant> slaDueAt,
        Optional<Instant> nextFollowUpAt,
        List<TimelineEvent> timeline,
        Instant createdAt,
        Instant updatedAt) {

    public static final int MAX_MEDIA = 6;

    public Complaint {
        Objects.requireNonNull(id);
        if (publicRef == null || !publicRef.matches("^SB-\\d{4}-\\d{5,}$")) {
            throw new IllegalArgumentException("publicRef must look like SB-2026-04821");
        }
        Objects.requireNonNull(owner);
        Objects.requireNonNull(status);
        mediaIds = List.copyOf(mediaIds);
        if (mediaIds.isEmpty() || mediaIds.size() > MAX_MEDIA) {
            throw new IllegalArgumentException("1–" + MAX_MEDIA + " media items");
        }
        timeline = List.copyOf(timeline);
    }

    /** A new complaint whose media is waiting for the pipeline. */
    public static Complaint create(
            ComplaintId id, String publicRef, UserId owner, List<MediaId> media, Place place, Instant capturedTime,
            Instant now) {
        var created = new TimelineEvent(UUID.randomUUID(), ComplaintStatus.DRAFTING, now, Actor.CITIZEN, Optional.empty());
        return new Complaint(id, publicRef, owner, ComplaintStatus.DRAFTING, Optional.empty(), media, place,
                capturedTime, Optional.empty(), Optional.empty(), Optional.empty(), List.of(created), now, now);
    }

    public Complaint transition(ComplaintStatus to, Actor actor, Optional<String> note, Instant at) {
        if (!status.canTransitionTo(to)) throw IllegalTransitionException.of(status, to);
        var events = new ArrayList<>(timeline);
        events.add(new TimelineEvent(UUID.randomUUID(), to, at, actor, note));
        return new Complaint(id, publicRef, owner, to, draft, mediaIds, capturedAt, capturedTime, filing, slaDueAt,
                nextFollowUpAt, events, createdAt, at);
    }

    public Complaint withDraft(Draft newDraft, Instant at) {
        return new Complaint(id, publicRef, owner, status, Optional.of(newDraft), mediaIds, capturedAt, capturedTime,
                filing, slaDueAt, nextFollowUpAt, timeline, createdAt, at);
    }

    /** Records the portal filing and starts the SLA clock ({@code slaDueAt} comes from the configured SLA policy). */
    public Complaint filed(Filing newFiling, Instant slaDue, Instant followUpAt) {
        return new Complaint(id, publicRef, owner, status, draft, mediaIds, capturedAt, capturedTime,
                Optional.of(newFiling), Optional.of(slaDue), Optional.of(followUpAt), timeline, createdAt,
                newFiling.filedAt())
                .transition(ComplaintStatus.FILED, Actor.PORTAL,
                        Optional.of("Reference " + newFiling.reference()), newFiling.filedAt());
    }

    public Complaint withNextFollowUp(Optional<Instant> at, Instant now) {
        return new Complaint(id, publicRef, owner, status, draft, mediaIds, capturedAt, capturedTime, filing, slaDueAt,
                at, timeline, createdAt, now);
    }

    public Draft requireDraft() {
        return draft.orElseThrow(() -> DomainException.conflict("Complaint has no draft yet"));
    }

    public void requireOwnedBy(UserId user) {
        // Same error as a missing complaint, so IDs can't be probed.
        if (!owner.equals(user)) throw DomainException.notFound("Complaint");
    }

    public boolean isSlaBreached(Instant now) {
        return status.isTracked() && slaDueAt.map(now::isAfter).orElse(false);
    }
}
