package in.sakshambharat.adapters.postgres;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.adapters.messaging.EventCodec;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.domain.port.Outbox;
import java.util.List;

/**
 * Transactional outbox (ADR 0024). {@link #add} runs inside the caller's transaction; the
 * dispatcher later claims unpublished rows, sends them to the queue, and marks them published.
 */
@Singleton
public final class PgOutbox implements Outbox {
    /** A claimed outbox row. */
    public record Message(long id, DomainEvent.Topic topic, String payload) {}

    private final JdbiTransactions db;
    private final EventCodec codec;

    @Inject
    public PgOutbox(JdbiTransactions db, ObjectMapper json) {
        this.db = db;
        this.codec = new EventCodec(json);
    }

    @Override
    public void add(DomainEvent event) {
        db.withHandle(h -> h.createUpdate("insert into outbox (topic, payload) values (:topic, cast(:payload as jsonb))")
                .bind("topic", event.topic().name()).bind("payload", codec.encode(event)).execute());
    }

    /**
     * Locks a batch of unpublished messages for the current transaction ({@code skip locked}, so
     * several dispatchers can run). Call inside {@code Transactions.inTransaction} together with
     * {@link #markPublished}.
     */
    public List<Message> lockUnpublished(int limit) {
        return db.withHandle(h -> h.createQuery("""
                        select id, topic, payload::text as payload from outbox where published_at is null
                        order by id limit :limit for update skip locked""")
                .bind("limit", limit)
                .map((rs, ctx) -> new Message(rs.getLong("id"), DomainEvent.Topic.valueOf(rs.getString("topic")),
                        rs.getString("payload")))
                .list());
    }

    /** Unpublished events and the age of the oldest, in seconds (0 when empty). */
    public record Backlog(long count, long oldestAgeSeconds) {}

    public Backlog backlog() {
        return db.withHandle(h -> h.createQuery(
                        "select count(*) as n, coalesce(extract(epoch from now() - min(created_at)), 0)::bigint as age "
                                + "from outbox where published_at is null")
                .map((rs, ctx) -> new Backlog(rs.getLong("n"), rs.getLong("age"))).one());
    }

    public void markPublished(List<Long> ids) {
        if (ids.isEmpty()) return;
        db.withHandle(h -> h.createUpdate("update outbox set published_at = now() where id = any(:ids)")
                .bind("ids", ids.toArray(Long[]::new)).execute());
    }
}
