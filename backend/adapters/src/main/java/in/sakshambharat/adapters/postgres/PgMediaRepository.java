package in.sakshambharat.adapters.postgres;

import static in.sakshambharat.adapters.postgres.PgComplaintRepository.instant;
import static in.sakshambharat.adapters.postgres.PgComplaintRepository.ts;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.port.MediaRepository;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.WireEnum;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Singleton
public final class PgMediaRepository implements MediaRepository {
    private final JdbiTransactions db;

    @Inject
    public PgMediaRepository(JdbiTransactions db) {
        this.db = db;
    }

    @Override
    public void insert(MediaUpload m) {
        db.withHandle(h -> h.createUpdate("""
                        insert into media (id, owner_id, kind, mime_type, size_bytes, duration_ms, sha256, object_key,
                            upload_id, status, created_at)
                        values (:id, :owner, :kind, :mime, :size, :duration, :sha, :key, :upload, :status, :created)""")
                .bind("id", m.id().value()).bind("owner", m.owner().value()).bind("kind", m.kind().wire())
                .bind("mime", m.mimeType()).bind("size", m.sizeBytes()).bind("duration", m.durationMs().orElse(null))
                .bind("sha", m.sha256()).bind("key", m.objectKey()).bind("upload", m.uploadId())
                .bind("status", m.status().name()).bind("created", ts(m.createdAt())).execute());
    }

    @Override
    public void update(MediaUpload m) {
        db.withHandle(h -> h.createUpdate("update media set status = :status where id = :id")
                .bind("id", m.id().value()).bind("status", m.status().name()).execute());
    }

    @Override
    public Optional<MediaUpload> findById(MediaId id) {
        return db.withHandle(h -> h.createQuery("select * from media where id = :id").bind("id", id.value())
                .map((rs, ctx) -> new MediaUpload(new MediaId(rs.getObject("id", UUID.class)),
                        new UserId(rs.getObject("owner_id", UUID.class)),
                        WireEnum.fromWire(MediaKind.class, rs.getString("kind")), rs.getString("mime_type"),
                        rs.getLong("size_bytes"), Optional.ofNullable((Long) rs.getObject("duration_ms")),
                        rs.getString("sha256"), rs.getString("object_key"), rs.getString("upload_id"),
                        MediaUpload.Status.valueOf(rs.getString("status")), instant(rs, "created_at")))
                .findOne());
    }

    @Override
    public void attach(MediaId media, ComplaintId complaint) {
        db.withHandle(h -> h.createUpdate("update media set complaint_id = :complaint where id = :id")
                .bind("id", media.value()).bind("complaint", complaint.value()).execute());
    }

    @Override
    public List<StoredObject> findExpired(Instant endedBefore, Instant abandonedBefore, int limit) {
        // A complaint's updated_at is when it ended: CLOSED and REJECTED are terminal.
        return db.withHandle(h -> h.createQuery("""
                        select m.id, m.object_key
                        from media m
                        where m.deleted_at is null
                          and (
                            exists (select 1 from complaints c
                                    where (c.id = m.complaint_id or m.id = any (c.media_ids))
                                      and c.status in ('CLOSED', 'REJECTED') and c.updated_at < :ended)
                            or (m.complaint_id is null and m.created_at < :abandoned
                                and not exists (select 1 from complaints c where m.id = any (c.media_ids)))
                          )
                        order by m.created_at
                        limit :limit""")
                .bind("ended", ts(endedBefore)).bind("abandoned", ts(abandonedBefore)).bind("limit", limit)
                .map((rs, ctx) -> stored(rs)).list());
    }

    @Override
    public List<StoredObject> findByOwner(UserId owner) {
        return db.withHandle(h -> h.createQuery(
                        "select id, object_key from media where owner_id = :owner and deleted_at is null")
                .bind("owner", owner.value()).map((rs, ctx) -> stored(rs)).list());
    }

    @Override
    public void markDeleted(MediaId id, Instant at) {
        db.withHandle(h -> h.createUpdate("update media set deleted_at = :at where id = :id and deleted_at is null")
                .bind("id", id.value()).bind("at", ts(at)).execute());
    }

    private static StoredObject stored(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new StoredObject(new MediaId(rs.getObject("id", UUID.class)), rs.getString("object_key"));
    }
}
