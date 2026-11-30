package in.sakshambharat.adapters.postgres;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.inject.Inject;
import com.google.inject.Singleton;
import com.google.inject.name.Named;
import in.sakshambharat.domain.complaint.Actor;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.Draft;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.complaint.Filing;
import in.sakshambharat.domain.complaint.TimelineEvent;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.port.Page;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.Place;
import in.sakshambharat.domain.shared.WireEnum;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.jdbi.v3.core.Handle;

/**
 * Complaints in Postgres. A complaint is a row plus append-only children: draft versions in
 * {@code complaint_drafts} and timeline events in {@code complaint_events}. Saving inserts the
 * children that are new and updates the row with a compare-and-set on {@code updated_at}.
 */
@Singleton
public final class PgComplaintRepository implements ComplaintRepository {
    private final JdbiTransactions db;
    private final ObjectMapper json;
    private final Duration claimLease;

    @Inject
    public PgComplaintRepository(JdbiTransactions db, ObjectMapper json, @Named("trackerClaimLease") Duration claimLease) {
        this.db = db;
        this.json = json;
        this.claimLease = claimLease;
    }

    @Override
    public void insert(Complaint c) {
        db.withHandle(h -> {
            h.createUpdate("""
                    insert into complaints (id, public_ref, owner_id, status, media_ids, place, captured_time,
                        draft_version, created_at, updated_at)
                    values (:id, :ref, :owner, :status, :media, cast(:place as jsonb), :captured, :draftVersion,
                        :created, :updated)""")
                    .bind("id", c.id().value()).bind("ref", c.publicRef()).bind("owner", c.owner().value())
                    .bind("status", c.status().wire())
                    .bind("media", c.mediaIds().stream().map(MediaId::value).toArray(UUID[]::new))
                    .bind("place", Json.write(json, c.capturedAt())).bind("captured", ts(c.capturedTime()))
                    .bind("draftVersion", c.draft().map(Draft::version).orElse(null))
                    .bind("created", ts(c.createdAt())).bind("updated", ts(c.updatedAt()))
                    .execute();
            saveChildren(h, c);
            return null;
        });
    }

    @Override
    public void update(Complaint c, Instant expectedUpdatedAt) {
        db.withHandle(h -> {
            var rows = h.createUpdate("""
                    update complaints set status = :status, draft_version = :draftVersion, portal = :portal,
                        portal_reference = :reference, filed_at = :filedAt, sla_due_at = :sla,
                        next_follow_up_at = :followUp, updated_at = :updated
                    where id = :id and updated_at = :expected""")
                    .bind("status", c.status().wire())
                    .bind("draftVersion", c.draft().map(Draft::version).orElse(null))
                    .bind("portal", c.filing().map(Filing::portal).orElse(null))
                    .bind("reference", c.filing().map(Filing::reference).orElse(null))
                    .bind("filedAt", c.filing().map(f -> ts(f.filedAt())).orElse(null))
                    .bind("sla", c.slaDueAt().map(PgComplaintRepository::ts).orElse(null))
                    .bind("followUp", c.nextFollowUpAt().map(PgComplaintRepository::ts).orElse(null))
                    .bind("updated", ts(c.updatedAt()))
                    .bind("id", c.id().value()).bind("expected", ts(expectedUpdatedAt))
                    .execute();
            if (rows == 0) throw DomainException.conflict("Complaint was changed by someone else; reload and retry");
            saveChildren(h, c);
            return null;
        });
    }

    /** Inserts draft versions and timeline events not yet stored (both are append-only). */
    private void saveChildren(Handle h, Complaint c) {
        c.draft().ifPresent(d -> h.createUpdate("""
                insert into complaint_drafts (complaint_id, version, fields, transcript, provider, model_id,
                    prompt_version, confidence, edited_fields, updated_at)
                values (:id, :version, cast(:fields as jsonb), cast(:transcript as jsonb), :provider, :model,
                    :prompt, :confidence, :edited, :updated)
                on conflict (complaint_id, version) do nothing""")
                .bind("id", c.id().value()).bind("version", d.version())
                .bind("fields", Json.write(json, d.fields()))
                .bind("transcript", d.transcript().map(t -> Json.write(json, t)).orElse(null))
                .bind("provider", d.generatedBy().map(Draft.Provenance::provider).orElse(null))
                .bind("model", d.generatedBy().map(Draft.Provenance::modelId).orElse(null))
                .bind("prompt", d.generatedBy().map(Draft.Provenance::promptVersion).orElse(null))
                .bind("confidence", d.generatedBy().map(Draft.Provenance::confidence).orElse(null))
                .bind("edited", d.editedFields().stream().map(Enum::name).toArray(String[]::new))
                .bind("updated", ts(d.updatedAt()))
                .execute());
        var batch = h.prepareBatch("""
                insert into complaint_events (id, complaint_id, status, at, actor, note)
                values (:id, :complaint, :status, :at, :actor, :note) on conflict (id) do nothing""");
        for (var e : c.timeline()) {
            batch.bind("id", e.id()).bind("complaint", c.id().value()).bind("status", e.status().wire())
                    .bind("at", ts(e.at())).bind("actor", e.actor().wire()).bind("note", e.note().orElse(null)).add();
        }
        batch.execute();
    }

    @Override
    public Optional<Complaint> findById(ComplaintId id) {
        return db.withHandle(h -> h.createQuery("select * from complaints where id = :id").bind("id", id.value())
                .map((rs, ctx) -> new Row(rs)).findOne().map(row -> assemble(h, row)));
    }

    @Override
    public Page<Complaint> listByOwner(UserId owner, Optional<String> cursor, int limit) {
        return db.withHandle(h -> {
            var after = cursor.map(PgComplaintRepository::decodeCursor);
            var rows = h.createQuery("""
                    select * from complaints where owner_id = :owner
                      and (cast(:afterAt as timestamptz) is null or (created_at, id) < (:afterAt, :afterId))
                    order by created_at desc, id desc limit :limit""")
                    .bind("owner", owner.value())
                    .bind("afterAt", after.map(a -> ts(a.at())).orElse(null))
                    .bind("afterId", after.map(Cursor::id).orElse(null))
                    .bind("limit", limit + 1)
                    .map((rs, ctx) -> new Row(rs)).list();
            var page = rows.stream().limit(limit).map(r -> assemble(h, r)).toList();
            var next = rows.size() > limit
                    ? Optional.of(encodeCursor(page.getLast().createdAt(), page.getLast().id().value()))
                    : Optional.<String>empty();
            return new Page<>(page, next);
        });
    }

    @Override
    public List<Complaint> listByStatus(Set<ComplaintStatus> statuses, int limit) {
        return db.withHandle(h -> h.createQuery("""
                        select * from complaints where status = any(:statuses) order by updated_at limit :limit""")
                .bind("statuses", statuses.stream().map(ComplaintStatus::wire).toArray(String[]::new))
                .bind("limit", limit)
                .map((rs, ctx) -> new Row(rs)).list().stream().map(r -> assemble(h, r)).toList());
    }

    /**
     * Claims due tracked complaints for this worker: pushes their follow-up time forward by the
     * lease in the same statement, skipping rows another worker has locked. Concurrent workers
     * therefore never process the same complaint.
     */
    @Override
    public List<Complaint> claimDueForFollowUp(Instant now, int limit) {
        return db.withHandle(h -> h.createQuery("""
                        update complaints set next_follow_up_at = :leaseUntil
                        where id in (
                            select id from complaints
                            where status in ('FILED', 'ASSIGNED', 'ESCALATED') and next_follow_up_at <= :now
                            order by next_follow_up_at limit :limit for update skip locked)
                        returning *""")
                .bind("now", ts(now)).bind("leaseUntil", ts(now.plus(claimLease))).bind("limit", limit)
                .map((rs, ctx) -> new Row(rs)).list().stream().map(r -> assemble(h, r)).toList());
    }

    @Override
    public int countCreatedSince(UserId owner, Instant since) {
        return db.withHandle(h -> h.createQuery(
                        "select count(*) from complaints where owner_id = :owner and created_at >= :since")
                .bind("owner", owner.value()).bind("since", ts(since)).mapTo(Integer.class).one());
    }

    @Override
    public long nextPublicRefNumber(int year) {
        return db.withHandle(h -> h.createQuery("""
                        insert into public_ref_sequences (year, last) values (:year, 1)
                        on conflict (year) do update set last = public_ref_sequences.last + 1
                        returning last""")
                .bind("year", year).mapTo(Long.class).one());
    }

    // ---- mapping ------------------------------------------------------------------------------

    /** The complaints row, read eagerly so the ResultSet can close. */
    private record Row(UUID id, String publicRef, UUID owner, String status, UUID[] media, String place,
            Instant captured, Integer draftVersion, String portal, String reference, Instant filedAt, Instant sla,
            Instant followUp, Instant created, Instant updated) {
        Row(java.sql.ResultSet rs) throws java.sql.SQLException {
            this(rs.getObject("id", UUID.class), rs.getString("public_ref"), rs.getObject("owner_id", UUID.class),
                    rs.getString("status"), (UUID[]) rs.getArray("media_ids").getArray(), rs.getString("place"),
                    instant(rs, "captured_time"), (Integer) rs.getObject("draft_version"), rs.getString("portal"),
                    rs.getString("portal_reference"), instant(rs, "filed_at"), instant(rs, "sla_due_at"),
                    instant(rs, "next_follow_up_at"), instant(rs, "created_at"), instant(rs, "updated_at"));
        }
    }

    private Complaint assemble(Handle h, Row r) {
        var draft = Optional.ofNullable(r.draftVersion()).map(v -> loadDraft(h, r.id(), v));
        var events = h.createQuery("""
                        select id, status, at, actor, note from complaint_events where complaint_id = :id
                        order by at, id""")
                .bind("id", r.id())
                .map((rs, ctx) -> new TimelineEvent(rs.getObject("id", UUID.class),
                        ComplaintStatus.valueOf(rs.getString("status")), instant(rs, "at"),
                        WireEnum.fromWire(Actor.class, rs.getString("actor")), Optional.ofNullable(rs.getString("note"))))
                .list();
        var filing = Optional.ofNullable(r.reference()).map(ref -> new Filing(r.portal(), ref, r.filedAt()));
        return new Complaint(new ComplaintId(r.id()), r.publicRef(), new UserId(r.owner()),
                ComplaintStatus.valueOf(r.status()), draft,
                Arrays.stream(r.media()).map(MediaId::new).toList(), Json.read(json, r.place(), Place.class),
                r.captured(), filing, Optional.ofNullable(r.sla()), Optional.ofNullable(r.followUp()), events,
                r.created(), r.updated());
    }

    private Draft loadDraft(Handle h, UUID complaint, int version) {
        return h.createQuery("select * from complaint_drafts where complaint_id = :id and version = :v")
                .bind("id", complaint).bind("v", version)
                .map((rs, ctx) -> {
                    var provider = rs.getString("provider");
                    var provenance = provider == null ? Optional.<Draft.Provenance>empty()
                            : Optional.of(new Draft.Provenance(provider, rs.getString("model_id"),
                                    rs.getString("prompt_version"), rs.getDouble("confidence")));
                    var transcript = Optional.ofNullable(rs.getString("transcript"))
                            .map(t -> Json.read(json, t, Draft.Transcript.class));
                    var edited = EnumSet.noneOf(DraftFields.Field.class);
                    for (var name : (String[]) rs.getArray("edited_fields").getArray()) edited.add(DraftFields.Field.valueOf(name));
                    return new Draft(rs.getInt("version"), Json.read(json, rs.getString("fields"), DraftFields.class),
                            transcript, provenance, edited, instant(rs, "updated_at"));
                })
                .one();
    }

    // ---- small helpers --------------------------------------------------------------------------

    private record Cursor(Instant at, UUID id) {}

    static String encodeCursor(Instant at, UUID id) {
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString((at.toString() + "|" + id).getBytes(StandardCharsets.UTF_8));
    }

    private static Cursor decodeCursor(String cursor) {
        try {
            var parts = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8).split("\\|", 2);
            return new Cursor(Instant.parse(parts[0]), UUID.fromString(parts[1]));
        } catch (RuntimeException e) {
            throw DomainException.validation(Map.of("cursor", List.of("Invalid cursor")));
        }
    }

    static Timestamp ts(Instant i) {
        return Timestamp.from(i);
    }

    static Instant instant(java.sql.ResultSet rs, String column) throws java.sql.SQLException {
        var t = rs.getTimestamp(column);
        return t == null ? null : t.toInstant();
    }
}
