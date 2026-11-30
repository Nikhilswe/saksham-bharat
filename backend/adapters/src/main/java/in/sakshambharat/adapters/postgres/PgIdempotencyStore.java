package in.sakshambharat.adapters.postgres;

import static in.sakshambharat.adapters.postgres.PgComplaintRepository.ts;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.platform.config.AppConfig;
import java.time.Clock;

/**
 * Idempotency-Key support (backend brief §3). The first request with a key reserves it; when it
 * finishes, its response is stored. A retry with the same key and body gets the stored response;
 * the same key with a different body is a client error (CONFLICT).
 */
@Singleton
public final class PgIdempotencyStore {
    public sealed interface Reservation {
        /** First time this key is seen: process the request, then call {@link #complete}. */
        record Reserved() implements Reservation {}

        /** Seen before and finished: return this response again. */
        record Replay(int status, byte[] body) implements Reservation {}
    }

    private final JdbiTransactions db;
    private final Clock clock;
    private final AppConfig config;

    @Inject
    public PgIdempotencyStore(JdbiTransactions db, Clock clock, AppConfig config) {
        this.db = db;
        this.clock = clock;
        this.config = config;
    }

    public Reservation reserve(UserId user, String key, String requestHash) {
        return db.withHandle(h -> {
            var inserted = h.createUpdate("""
                            insert into idempotency_keys (user_id, key, request_hash) values (:u, :k, :hash)
                            on conflict (user_id, key) do nothing""")
                    .bind("u", user.value()).bind("k", key).bind("hash", requestHash).execute();
            if (inserted == 1) return new Reservation.Reserved();

            var existing = h.createQuery("""
                            select request_hash, status_code, response, created_at from idempotency_keys
                            where user_id = :u and key = :k""")
                    .bind("u", user.value()).bind("k", key)
                    .map((rs, ctx) -> new Stored(rs.getString("request_hash"), (Integer) rs.getObject("status_code"),
                            rs.getBytes("response"), rs.getTimestamp("created_at").toInstant()))
                    .one();
            if (existing.createdAt().isBefore(clock.instant().minus(config.idempotencyTtl()))) {
                // Expired: treat as new by taking the key over.
                h.createUpdate("""
                                update idempotency_keys set request_hash = :hash, status_code = null, response = null,
                                    created_at = now() where user_id = :u and key = :k""")
                        .bind("u", user.value()).bind("k", key).bind("hash", requestHash).execute();
                return new Reservation.Reserved();
            }
            if (!existing.requestHash().equals(requestHash)) {
                throw DomainException.conflict("Idempotency-Key was already used for a different request");
            }
            if (existing.status() == null) throw DomainException.conflict("The original request is still in progress");
            return new Reservation.Replay(existing.status(), existing.body());
        });
    }

    public void complete(UserId user, String key, int status, byte[] body) {
        db.withHandle(h -> h.createUpdate("""
                        update idempotency_keys set status_code = :status, response = :body
                        where user_id = :u and key = :k""")
                .bind("u", user.value()).bind("k", key).bind("status", status).bind("body", body).execute());
    }

    /** Frees the key when the request failed, so the client can retry it. */
    public void release(UserId user, String key) {
        db.withHandle(h -> h.createUpdate("delete from idempotency_keys where user_id = :u and key = :k and status_code is null")
                .bind("u", user.value()).bind("k", key).execute());
    }

    /** Housekeeping: removes keys older than the TTL. */
    public int purgeExpired() {
        return db.withHandle(h -> h.createUpdate("delete from idempotency_keys where created_at < :cutoff")
                .bind("cutoff", ts(clock.instant().minus(config.idempotencyTtl()))).execute());
    }

    private record Stored(String requestHash, Integer status, byte[] body, java.time.Instant createdAt) {}
}
