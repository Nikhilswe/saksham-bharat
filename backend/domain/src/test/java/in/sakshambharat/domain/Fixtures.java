package in.sakshambharat.domain;

import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.Draft;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.shared.GeoPoint;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.Place;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Shared test data, so each test states only what it is about. */
public final class Fixtures {
    public static final Instant NOW = Instant.parse("2026-11-28T09:30:00Z");
    public static final UserId OWNER = new UserId(UUID.fromString("00000000-0000-4000-8000-000000000001"));
    public static final Place PLACE = new Place(new GeoPoint(28.6139, 77.2090, 8), Optional.of("Ward 12"),
            Optional.of("delhi"), Optional.empty());

    private Fixtures() {}

    public static DraftFields fields() {
        return new DraftFields("Streetlight not working", "The pole near the lane is dark at night.",
                Category.STREETLIGHT, "mcd-electrical", PLACE, Priority.HIGH);
    }

    public static Draft draft() {
        return Draft.generated(fields(), new Draft.Transcript(LanguageCode.HI, "बत्ती खराब है", "The light is broken"),
                new Draft.Provenance("mock", "mock-llm", "draft.v1", 0.9), NOW);
    }

    public static Complaint newComplaint() {
        return Complaint.create(new ComplaintId(UUID.randomUUID()), "SB-2026-00001", OWNER,
                List.of(new MediaId(UUID.randomUUID())), PLACE, NOW, NOW);
    }

    /** A complaint whose draft is ready for the citizen. */
    public static Complaint draftReady() {
        return newComplaint().withDraft(draft(), NOW)
                .transition(in.sakshambharat.domain.complaint.ComplaintStatus.DRAFT_READY,
                        in.sakshambharat.domain.complaint.Actor.SAKSHAM, Optional.empty(), NOW);
    }
}
