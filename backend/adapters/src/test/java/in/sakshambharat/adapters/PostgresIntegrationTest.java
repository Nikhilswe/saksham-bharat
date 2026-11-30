package in.sakshambharat.adapters;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.adapters.postgres.Database;
import in.sakshambharat.adapters.postgres.JdbiTransactions;
import in.sakshambharat.adapters.postgres.PgAuditLog;
import in.sakshambharat.adapters.postgres.PgBillingRepository;
import in.sakshambharat.adapters.postgres.PgComplaintRepository;
import in.sakshambharat.adapters.postgres.PgConsentRepository;
import in.sakshambharat.adapters.postgres.PgDepartmentRepository;
import in.sakshambharat.adapters.postgres.PgDeviceRepository;
import in.sakshambharat.adapters.postgres.PgIdempotencyStore;
import in.sakshambharat.adapters.postgres.PgMediaRepository;
import in.sakshambharat.adapters.postgres.PgOutbox;
import in.sakshambharat.adapters.postgres.PgUserRepository;
import in.sakshambharat.domain.audit.AiDecision;
import in.sakshambharat.domain.audit.AuditEntry;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Actor;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.Draft;
import in.sakshambharat.domain.complaint.DraftFields;
import in.sakshambharat.domain.complaint.Filing;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.ConsentRecord;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.port.DeviceRepository;
import in.sakshambharat.domain.shared.GeoPoint;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.port.MediaRepository;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.LanguageCode;
import in.sakshambharat.domain.shared.PhoneNumber;
import in.sakshambharat.domain.shared.Place;
import in.sakshambharat.domain.user.Role;
import in.sakshambharat.domain.user.User;
import in.sakshambharat.platform.config.AppConfig;
import in.sakshambharat.platform.config.ConfigLoader;
import in.sakshambharat.platform.config.Environment;
import in.sakshambharat.platform.json.Json;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** The Postgres adapters against a real Postgres 16, with the real Flyway migrations. */
@Tag("integration")
class PostgresIntegrationTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.MICROS);
    private static final Place PLACE = new Place(new GeoPoint(28.61, 77.2, 5), Optional.of("Ward 12"),
            Optional.of("delhi"), Optional.empty());

    private static PostgreSQLContainer postgres;
    private static Database database;
    private static JdbiTransactions tx;
    private static PgUserRepository users;
    private static PgComplaintRepository complaints;
    private static PgMediaRepository media;
    private static PgConsentRepository consents;
    private static PgOutbox outbox;
    private static PgAuditLog audit;
    private static PgIdempotencyStore idempotency;

    @BeforeAll
    static void start() {
        postgres = new PostgreSQLContainer("postgres:16.15-alpine3.23");
        postgres.start();
        var config = new AppConfig.Database(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword(), 8, true);
        database = new Database(config);
        tx = new JdbiTransactions(database.jdbi());
        var json = Json.newMapper();
        users = new PgUserRepository(tx);
        complaints = new PgComplaintRepository(tx, json, Duration.ofMinutes(5));
        media = new PgMediaRepository(tx);
        consents = new PgConsentRepository(tx, Clock.systemUTC(), Duration.ofMinutes(5));
        outbox = new PgOutbox(tx, json);
        audit = new PgAuditLog(tx, json);
        idempotency = new PgIdempotencyStore(tx, Clock.systemUTC(), ConfigLoader.load(Environment.TEST));
    }

    @AfterAll
    static void stop() {
        // Null-safe, so a failed start reports its real cause instead of an NPE here.
        if (database != null) database.close();
        if (postgres != null) postgres.stop();
    }

    private static User newUser() {
        var id = new UserId(UUID.randomUUID());
        var user = new User(id, "sub-" + id, PhoneNumber.parse("9876543210"), Optional.of("Asha"), LanguageCode.HI,
                Optional.of("delhi"), Optional.empty(), Set.of(Role.CITIZEN), NOW);
        users.insert(user);
        return user;
    }

    private static Complaint newComplaint(User owner) {
        var mediaId = new MediaId(UUID.randomUUID());
        media.insert(new MediaUpload(mediaId, owner.id(), MediaKind.VIDEO, "video/mp4", 100, Optional.of(10_000L),
                "a".repeat(64), "media/" + mediaId, "u", MediaUpload.Status.COMPLETED, NOW));
        var ref = "SB-2026-%05d".formatted(complaints.nextPublicRefNumber(2026));
        var complaint = Complaint.create(new ComplaintId(UUID.randomUUID()), ref, owner.id(), List.of(mediaId), PLACE, NOW, NOW);
        complaints.insert(complaint);
        return complaint;
    }

    @Test
    void migrationsSeedRoutingRules() {
        var departments = new PgDepartmentRepository(tx);
        assertThat(departments.findAll()).hasSizeGreaterThanOrEqualTo(6);
        assertThat(departments.route("delhi", Category.WATER_SUPPLY)).map(d -> d.id()).contains("jal-board");
        assertThat(departments.route("mumbai", Category.WATER_SUPPLY)).isEmpty();
        assertThat(departments.findById("pwd-roads")).isPresent();
    }

    @Test
    void roundTripsAComplaintWithDraftVersionsAndTimeline() {
        var owner = newUser();
        var created = newComplaint(owner);
        var fields = new DraftFields("Streetlight not working", "The pole near the lane is dark at night.",
                Category.STREETLIGHT, "mcd-electrical", PLACE, Priority.HIGH);
        var draft = Draft.generated(fields, new Draft.Transcript(LanguageCode.HI, "बत्ती खराब", "Light broken"),
                new Draft.Provenance("mock", "m1", "draft.v1", 0.8), NOW.plusSeconds(1));
        var ready = created.withDraft(draft, NOW.plusSeconds(1))
                .transition(ComplaintStatus.DRAFT_READY, Actor.SAKSHAM, Optional.empty(), NOW.plusSeconds(1));
        complaints.update(ready, created.updatedAt());

        var edited = ready.withDraft(draft.edit(new DraftFields.Changes(Optional.of("Lamp post dark"), Optional.empty(),
                Optional.empty(), Optional.empty(), Optional.empty(), Optional.of(Priority.URGENT)), NOW.plusSeconds(2)),
                NOW.plusSeconds(2));
        complaints.update(edited, ready.updatedAt());

        var loaded = complaints.findById(created.id()).orElseThrow();
        assertThat(loaded.status()).isEqualTo(ComplaintStatus.DRAFT_READY);
        assertThat(loaded.requireDraft().version()).isEqualTo(2);
        assertThat(loaded.requireDraft().fields().title()).isEqualTo("Lamp post dark");
        assertThat(loaded.requireDraft().editedFields()).containsExactlyInAnyOrder(DraftFields.Field.TITLE,
                DraftFields.Field.PRIORITY);
        assertThat(loaded.requireDraft().transcript().orElseThrow().english()).isEqualTo("Light broken");
        assertThat(loaded.capturedAt()).isEqualTo(PLACE);
        assertThat(loaded.timeline()).extracting(e -> e.status())
                .containsExactly(ComplaintStatus.DRAFTING, ComplaintStatus.DRAFT_READY);
        assertThat(loaded).isEqualTo(edited);
    }

    @Test
    void findsMediaPastRetentionAndRecordsDeletion() {
        var owner = newUser();
        var ended = newComplaint(owner);
        var rejected = ended.transition(ComplaintStatus.REJECTED, Actor.SAKSHAM, Optional.empty(), NOW.plusSeconds(1));
        complaints.update(rejected, ended.updatedAt());
        var proof = upload(owner, NOW);
        media.attach(proof, ended.id());
        var open = newComplaint(owner);
        var abandoned = upload(owner, NOW.minus(Duration.ofDays(10)));
        var recent = upload(owner, NOW);

        var mine = java.util.Set.of(ended.mediaIds().getFirst(), proof, open.mediaIds().getFirst(), abandoned, recent);
        java.util.function.Supplier<List<MediaId>> expired = () -> media
                .findExpired(NOW.plusSeconds(2), NOW.minus(Duration.ofDays(7)), 1000).stream()
                .map(MediaRepository.StoredObject::id).filter(mine::contains).toList();
        // The ended complaint's capture video and its attached proof, and the abandoned upload.
        assertThat(expired.get()).containsExactlyInAnyOrder(ended.mediaIds().getFirst(), proof, abandoned);
        // Not yet past retention: nothing from the ended complaint.
        assertThat(media.findExpired(NOW, NOW.minus(Duration.ofDays(7)), 1000).stream()
                .map(MediaRepository.StoredObject::id)).doesNotContain(proof, ended.mediaIds().getFirst());

        media.markDeleted(abandoned, NOW);
        media.markDeleted(abandoned, NOW.plusSeconds(9)); // idempotent
        assertThat(expired.get()).doesNotContain(abandoned);
        assertThat(media.findByOwner(owner.id())).extracting(MediaRepository.StoredObject::id)
                .containsExactlyInAnyOrder(ended.mediaIds().getFirst(), proof, open.mediaIds().getFirst(), recent);
    }

    private static MediaId upload(User owner, Instant at) {
        var id = new MediaId(UUID.randomUUID());
        media.insert(new MediaUpload(id, owner.id(), MediaKind.IMAGE, "image/jpeg", 10, Optional.empty(),
                "b".repeat(64), "media/" + id, "u", MediaUpload.Status.COMPLETED, at));
        return id;
    }

    @Test
    void rejectsAStaleUpdate() {
        var created = newComplaint(newUser());
        var moved = created.withNextFollowUp(Optional.of(NOW), NOW.plusSeconds(5));
        complaints.update(moved, created.updatedAt());
        assertThatThrownBy(() -> complaints.update(moved, created.updatedAt()))
                .isInstanceOfSatisfying(DomainException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.CONFLICT));
    }

    @Test
    void pagesWithAStableCursor() {
        var owner = newUser();
        var all = IntStream.range(0, 5).mapToObj(i -> newComplaint(owner)).toList();
        var first = complaints.listByOwner(owner.id(), Optional.empty(), 2);
        var second = complaints.listByOwner(owner.id(), first.nextCursor(), 2);
        var third = complaints.listByOwner(owner.id(), second.nextCursor(), 2);
        assertThat(first.items()).hasSize(2);
        assertThat(third.items()).hasSize(1);
        assertThat(third.nextCursor()).isEmpty();
        var seen = new java.util.HashSet<ComplaintId>();
        for (var p : List.of(first, second, third)) p.items().forEach(c -> seen.add(c.id()));
        assertThat(seen).containsExactlyInAnyOrderElementsOf(all.stream().map(Complaint::id).toList());
        assertThat(complaints.countCreatedSince(owner.id(), NOW.minusSeconds(1))).isEqualTo(5);
        assertThatThrownBy(() -> complaints.listByOwner(owner.id(), Optional.of("garbage!"), 2))
                .isInstanceOfSatisfying(DomainException.class,
                        e -> assertThat(e.code()).isEqualTo(ErrorCode.VALIDATION_FAILED));
    }

    @Test
    void concurrentClaimsNeverReturnTheSameComplaint() throws Exception {
        var owner = newUser();
        for (int i = 0; i < 20; i++) {
            var c = newComplaint(owner);
            var fields = new DraftFields("Streetlight not working", "The pole near the lane is dark at night.",
                    Category.STREETLIGHT, "mcd-electrical", PLACE, Priority.HIGH);
            var filed = c.withDraft(Draft.generated(fields, null, new Draft.Provenance("p", "m", "v", 0.5), NOW), NOW)
                    .transition(ComplaintStatus.DRAFT_READY, Actor.SAKSHAM, Optional.empty(), NOW)
                    .transition(ComplaintStatus.SUBMITTED, Actor.CITIZEN, Optional.empty(), NOW)
                    .filed(new Filing("p", "r" + i, NOW), NOW.plusSeconds(60), NOW.minusSeconds(1));
            complaints.update(filed, c.updatedAt());
        }
        try (var pool = Executors.newFixedThreadPool(4)) {
            var futures = IntStream.range(0, 4)
                    .mapToObj(i -> pool.submit(() -> tx.inTransaction(() -> complaints.claimDueForFollowUp(NOW, 10))))
                    .toList();
            var claimed = new java.util.ArrayList<ComplaintId>();
            for (var f : futures) f.get().forEach(c -> claimed.add(c.id()));
            assertThat(claimed).doesNotHaveDuplicates();
            assertThat(claimed.size()).isGreaterThanOrEqualTo(20);
        }
        assertThat(tx.inTransaction(() -> complaints.claimDueForFollowUp(NOW, 10))).isEmpty(); // all leased
        assertThat(complaints.listByStatus(Set.of(ComplaintStatus.FILED), 100)).hasSizeGreaterThanOrEqualTo(20);
    }

    @Test
    void storesUsersConsentsAndDataRequests() {
        var user = newUser();
        assertThat(users.findByAuthSubject(user.authSubject())).contains(user);
        var renamed = user.withProfile(Optional.of("Asha Devi"), LanguageCode.EN, Optional.empty(), Optional.of("Ward 3"));
        users.update(renamed);
        assertThat(users.findById(user.id())).contains(renamed);

        consents.append(List.of(new ConsentRecord(UUID.randomUUID(), user.id(), ConsentPurpose.LOCATION, "2026-11-28",
                true, NOW)));
        assertThat(consents.findByUser(user.id())).singleElement().satisfies(r -> assertThat(r.granted()).isTrue());

        var request = new DataRequest(UUID.randomUUID(), user.id(), DataRequest.Kind.DELETE, DataRequest.Status.RECEIVED,
                NOW, Optional.empty());
        consents.insert(request);
        var claimed = tx.inTransaction(() -> consents.claimPending(10));
        assertThat(claimed).extracting(DataRequest::id).contains(request.id());
        assertThat(tx.inTransaction(() -> consents.claimPending(10))).extracting(DataRequest::id).doesNotContain(request.id());

        users.anonymise(user.id());
        assertThat(users.findById(user.id())).isEmpty();
        assertThat(consents.listByUser(user.id())).hasSize(1);
    }

    @Test
    void outboxPublishesEachEventOnce() {
        var id = new ComplaintId(UUID.randomUUID());
        tx.run(() -> outbox.add(new DomainEvent.ComplaintSubmitted(id)));
        var locked = tx.inTransaction(() -> {
            var batch = outbox.lockUnpublished(100);
            outbox.markPublished(batch.stream().map(PgOutbox.Message::id).toList());
            return batch;
        });
        assertThat(locked).anySatisfy(m -> {
            assertThat(m.topic()).isEqualTo(DomainEvent.Topic.FILING);
            assertThat(m.payload()).contains(id.toString());
        });
        assertThat(tx.inTransaction(() -> outbox.lockUnpublished(100))).noneMatch(m -> m.payload().contains(id.toString()));
    }

    @Test
    void anOutboxEventRollsBackWithItsTransaction() {
        var id = new ComplaintId(UUID.randomUUID());
        assertThatThrownBy(() -> tx.run(() -> {
            outbox.add(new DomainEvent.ComplaintSubmitted(id));
            throw new IllegalStateException("boom");
        })).hasMessage("boom");
        assertThat(tx.inTransaction(() -> outbox.lockUnpublished(1000))).noneMatch(m -> m.payload().contains(id.toString()));
    }

    @Test
    void auditLogIsAppendOnly() {
        var complaint = newComplaint(newUser());
        audit.append(new AuditEntry(NOW, Optional.of("u1"), "citizen", "draft.edited", "complaint", "c1",
                Map.of("title", "a"), Map.of("title", "b"), "corr"));
        audit.record(new AiDecision(complaint.id(), "draft", "mock", "m1", Optional.of("v1"), "hash", "ok",
                Optional.of(0.9), Duration.ofMillis(120), Optional.empty(), NOW));
        assertThatThrownBy(() -> database.jdbi().useHandle(h -> h.execute("update audit_log set action = 'x'")))
                .hasMessageContaining("append-only");
        assertThatThrownBy(() -> database.jdbi().useHandle(h -> h.execute("delete from audit_log")))
                .hasMessageContaining("append-only");
    }

    @Test
    void idempotencyKeysReplayOrConflict() {
        var user = new UserId(UUID.randomUUID());
        assertThat(idempotency.reserve(user, "k1", "hash-a")).isInstanceOf(PgIdempotencyStore.Reservation.Reserved.class);
        assertThatThrownBy(() -> idempotency.reserve(user, "k1", "hash-a")).hasMessageContaining("still in progress");

        idempotency.complete(user, "k1", 201, "{\"ok\":true}".getBytes());
        var replay = (PgIdempotencyStore.Reservation.Replay) idempotency.reserve(user, "k1", "hash-a");
        assertThat(replay.status()).isEqualTo(201);
        assertThat(new String(replay.body())).isEqualTo("{\"ok\":true}");
        assertThatThrownBy(() -> idempotency.reserve(user, "k1", "hash-b")).hasMessageContaining("different request");

        idempotency.reserve(user, "k2", "h");
        idempotency.release(user, "k2");
        assertThat(idempotency.reserve(user, "k2", "h")).isInstanceOf(PgIdempotencyStore.Reservation.Reserved.class);
    }

    @Test
    void devicesAndEntitlements() {
        var user = newUser();
        var devices = new PgDeviceRepository(tx);
        devices.upsert(new DeviceRepository.Device(user.id(), "ios", "tok-" + user.id()));
        devices.upsert(new DeviceRepository.Device(user.id(), "ios", "tok-" + user.id()));
        assertThat(devices.findByUser(user.id())).hasSize(1);

        var billing = new PgBillingRepository(tx, Clock.systemUTC());
        assertThat(billing.entitlementOf(user.id())).isEqualTo(Entitlement.FREE);
        billing.setEntitlement(user.id(), Entitlement.PLUS, Instant.now().plus(Duration.ofDays(30)));
        assertThat(billing.entitlementOf(user.id())).isEqualTo(Entitlement.PLUS);
        billing.setEntitlement(user.id(), Entitlement.PLUS, Instant.now().minusSeconds(1)); // expired → free
        assertThat(billing.entitlementOf(user.id())).isEqualTo(Entitlement.FREE);
        var eventId = "evt-" + UUID.randomUUID();
        assertThat(billing.markEventProcessed(eventId)).isTrue();
        assertThat(billing.markEventProcessed(eventId)).isFalse();
    }
}
