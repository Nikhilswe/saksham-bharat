package in.sakshambharat.application;

import in.sakshambharat.domain.audit.AiDecision;
import in.sakshambharat.domain.audit.AuditEntry;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.consent.ConsentNotice;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.ConsentRecord;
import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.port.*;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.user.User;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Supplier;

/**
 * In-memory implementations of the ports, so use cases are tested for behaviour without a
 * database. Thread-safe where the use case is concurrent (pipeline, tracker, notifications).
 */
public final class Fakes {
    private Fakes() {}

    public static final class Tx implements Transactions {
        @Override
        public <T> T inTransaction(Supplier<T> work) {
            return work.get();
        }
    }

    public static final class Users implements UserRepository {
        public final Map<UserId, User> byId = new ConcurrentHashMap<>();
        public final Set<UserId> anonymised = ConcurrentHashMap.newKeySet();

        public Optional<User> findById(UserId id) { return Optional.ofNullable(byId.get(id)); }
        public Optional<User> findByAuthSubject(String s) {
            return byId.values().stream().filter(u -> u.authSubject().equals(s)).findFirst();
        }
        public void insert(User u) { byId.put(u.id(), u); }
        public void update(User u) { byId.put(u.id(), u); }
        public void anonymise(UserId id) { anonymised.add(id); }
    }

    public static final class Complaints implements ComplaintRepository {
        public final Map<ComplaintId, Complaint> byId = new ConcurrentHashMap<>();
        private long refs;

        public void insert(Complaint c) { byId.put(c.id(), c); }
        public synchronized void update(Complaint c, Instant expectedUpdatedAt) {
            var current = byId.get(c.id());
            if (!current.updatedAt().equals(expectedUpdatedAt)) throw DomainException.conflict("stale");
            byId.put(c.id(), c);
        }
        public Optional<Complaint> findById(ComplaintId id) { return Optional.ofNullable(byId.get(id)); }
        public Page<Complaint> listByOwner(UserId owner, Optional<String> cursor, int limit) {
            var items = byId.values().stream().filter(c -> c.owner().equals(owner))
                    .sorted(Comparator.comparing(Complaint::createdAt).reversed()).limit(limit).toList();
            return new Page<>(items, Optional.empty());
        }
        public List<Complaint> listByStatus(Set<ComplaintStatus> statuses, int limit) {
            return byId.values().stream().filter(c -> statuses.contains(c.status())).limit(limit).toList();
        }
        public List<Complaint> claimDueForFollowUp(Instant now, int limit) {
            return byId.values().stream().filter(c -> c.status().isTracked())
                    .filter(c -> c.nextFollowUpAt().map(t -> !t.isAfter(now)).orElse(false)).limit(limit).toList();
        }
        public int countCreatedSince(UserId owner, Instant since) {
            return (int) byId.values().stream().filter(c -> c.owner().equals(owner) && !c.createdAt().isBefore(since)).count();
        }
        public synchronized long nextPublicRefNumber(int year) { return ++refs; }
    }

    /** Media, with the same retention rules as the Postgres query (complaints decide what has ended). */
    public static final class Media implements MediaRepository {
        public final Map<MediaId, MediaUpload> byId = new ConcurrentHashMap<>();
        public final Map<MediaId, in.sakshambharat.domain.shared.Ids.ComplaintId> attachedTo = new ConcurrentHashMap<>();
        public final Map<MediaId, java.time.Instant> deleted = new ConcurrentHashMap<>();
        private final Complaints complaints;

        public Media(Complaints complaints) { this.complaints = complaints; }

        public void insert(MediaUpload m) { byId.put(m.id(), m); }
        public void update(MediaUpload m) { byId.put(m.id(), m); }
        public Optional<MediaUpload> findById(MediaId id) { return Optional.ofNullable(byId.get(id)); }
        public void attach(MediaId m, in.sakshambharat.domain.shared.Ids.ComplaintId c) { attachedTo.put(m, c); }
        public void markDeleted(MediaId id, java.time.Instant at) { deleted.putIfAbsent(id, at); }

        public List<StoredObject> findExpired(java.time.Instant endedBefore, java.time.Instant abandonedBefore, int limit) {
            return live().filter(m -> {
                var users = complaints.byId.values().stream()
                        .filter(c -> c.mediaIds().contains(m.id()) || c.id().equals(attachedTo.get(m.id()))).toList();
                if (users.isEmpty()) return m.createdAt().isBefore(abandonedBefore);
                return users.stream().anyMatch(c -> (c.status() == in.sakshambharat.domain.complaint.ComplaintStatus.CLOSED
                        || c.status() == in.sakshambharat.domain.complaint.ComplaintStatus.REJECTED)
                        && c.updatedAt().isBefore(endedBefore));
            }).sorted(java.util.Comparator.comparing(MediaUpload::createdAt)).limit(limit)
                    .map(m -> new StoredObject(m.id(), m.objectKey())).toList();
        }

        public List<StoredObject> findByOwner(in.sakshambharat.domain.shared.Ids.UserId owner) {
            return live().filter(m -> m.owner().equals(owner)).map(m -> new StoredObject(m.id(), m.objectKey())).toList();
        }

        private java.util.stream.Stream<MediaUpload> live() {
            return byId.values().stream().filter(m -> !deleted.containsKey(m.id()));
        }
    }

    public static final class Storage implements MediaStorage {
        public final Map<String, byte[]> objects = new ConcurrentHashMap<>();
        public final List<String> completed = new CopyOnWriteArrayList<>();
        public String startMultipart(String key, String mime) { return "upload-" + key; }
        public URI presignPart(String key, String uploadId, int part, Duration ttl) {
            return URI.create("https://storage.test/" + key + "?part=" + part);
        }
        public void completeMultipart(String key, String uploadId, List<CompletedPart> parts) { completed.add(key); }
        public byte[] read(String key) { return objects.getOrDefault(key, new byte[] {1, 2, 3}); }
        public void write(String key, byte[] content, String mime) { objects.put(key, content); }
        public final List<String> deletedKeys = new CopyOnWriteArrayList<>();
        public RuntimeException deleteFailure;
        public void delete(String key) {
            if (deleteFailure != null) throw deleteFailure;
            objects.remove(key);
            deletedKeys.add(key);
        }
    }

    public static final class Consents implements ConsentRepository {
        public final List<ConsentRecord> records = new CopyOnWriteArrayList<>();
        public final Map<java.util.UUID, DataRequest> requests = new ConcurrentHashMap<>();
        public void append(List<ConsentRecord> r) { records.addAll(r); }
        public List<ConsentRecord> findByUser(UserId u) { return records.stream().filter(r -> r.user().equals(u)).toList(); }
        public void insert(DataRequest r) { requests.put(r.id(), r); }
        public void update(DataRequest r) { requests.put(r.id(), r); }
        public List<DataRequest> listByUser(UserId u) { return requests.values().stream().filter(r -> r.user().equals(u)).toList(); }
        public List<DataRequest> claimPending(int limit) {
            return requests.values().stream().filter(r -> r.status() == DataRequest.Status.RECEIVED).limit(limit).toList();
        }
    }

    public static final class Notices implements ConsentNotices {
        public static final String VERSION = "2026-11-28";
        public List<ConsentNotice> current() {
            return java.util.Arrays.stream(ConsentPurpose.values()).map(p -> new ConsentNotice(p, VERSION)).toList();
        }
    }

    public static final class Departments implements DepartmentRepository {
        public final List<Department> all = new ArrayList<>(List.of(
                new Department("mcd-electrical", "Electrical", Optional.of("cpgrams")),
                new Department("jal-board", "Jal Board", Optional.of("cpgrams"))));
        public final Map<String, String> rules = new HashMap<>(Map.of("delhi/streetlight", "mcd-electrical"));
        public List<Department> findAll() { return List.copyOf(all); }
        public Optional<Department> findById(String id) { return all.stream().filter(d -> d.id().equals(id)).findFirst(); }
        public Optional<Department> route(String city, Category category) {
            return Optional.ofNullable(rules.get(city + "/" + category.wire())).flatMap(this::findById);
        }
    }

    public static final class Audit implements AuditLog {
        public final List<AuditEntry> entries = new CopyOnWriteArrayList<>();
        public final List<AiDecision> decisions = new CopyOnWriteArrayList<>();
        public void append(AuditEntry e) { entries.add(e); }
        public void appendAll(List<AuditEntry> e) { entries.addAll(e); }
        public void record(AiDecision d) { decisions.add(d); }
        public List<String> actions() { return entries.stream().map(AuditEntry::action).toList(); }
    }

    public static final class Events implements Outbox {
        public final List<DomainEvent> published = new CopyOnWriteArrayList<>();
        public void add(DomainEvent e) { published.add(e); }
    }

    public static final class Devices implements DeviceRepository {
        public final List<Device> all = new CopyOnWriteArrayList<>();
        public void upsert(Device d) { all.removeIf(x -> x.token().equals(d.token())); all.add(d); }
        public List<Device> findByUser(UserId u) { return all.stream().filter(d -> d.user().equals(u)).toList(); }
    }

    public static final class Billing implements BillingRepository {
        public final Map<UserId, Entitlement> plans = new ConcurrentHashMap<>();
        public final Set<String> processed = new HashSet<>();
        public final Map<UserId, Instant> until = new ConcurrentHashMap<>();
        public Entitlement entitlementOf(UserId u) { return plans.getOrDefault(u, Entitlement.FREE); }
        public Optional<Instant> validUntil(UserId u) { return Optional.ofNullable(until.get(u)); }
        public void setEntitlement(UserId u, Entitlement e, Instant validUntil) {
            plans.put(u, e);
            until.put(u, validUntil);
        }
        public synchronized boolean markEventProcessed(String id) { return processed.add(id); }
    }

    /** Records metrics as "name{k=v,…}" strings, so tests can assert what was emitted. */
    public static final class RecordedMetrics implements in.sakshambharat.application.shared.Metrics {
        public final List<String> counts = new CopyOnWriteArrayList<>();
        public final List<String> timings = new CopyOnWriteArrayList<>();
        public final Map<String, List<Double>> observations = new ConcurrentHashMap<>();

        public void count(String name, String... tags) { counts.add(key(name, tags)); }
        public void time(String name, Duration d, String... tags) { timings.add(key(name, tags)); }
        public void observe(String name, double v, String... tags) {
            observations.computeIfAbsent(key(name, tags), k -> new CopyOnWriteArrayList<>()).add(v);
        }

        public long countOf(String key) { return counts.stream().filter(key::equals).count(); }

        static String key(String name, String... tags) {
            var b = new StringBuilder(name).append('{');
            for (int i = 0; i + 1 < tags.length; i += 2) {
                if (i > 0) b.append(',');
                b.append(tags[i]).append('=').append(tags[i + 1]);
            }
            return b.append('}').toString();
        }
    }

    public static final class Exports implements DataExportStore {
        public final Map<java.util.UUID, Map<String, Object>> documents = new ConcurrentHashMap<>();
        public void store(DataRequest r, Map<String, Object> doc) { documents.put(r.id(), doc); }
    }
}
