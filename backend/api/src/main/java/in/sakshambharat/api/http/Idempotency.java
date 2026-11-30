package in.sakshambharat.api.http;

import in.sakshambharat.adapters.postgres.PgIdempotencyStore;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.domain.error.DomainException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/**
 * Every authenticated write takes an {@code Idempotency-Key} (backend brief §3). The first request
 * runs and its reply is stored; a retry with the same key and body gets the stored reply; the same
 * key with a different body is CONFLICT. If the request fails, the key is released for a retry.
 */
public final class Idempotency {
    /** The serialised reply, so a replay is byte-for-byte identical. */
    public record StoredReply(int status, byte[] body) {}

    @FunctionalInterface
    public interface Execution {
        StoredReply run() throws Exception;
    }

    private static final int MAX_KEY_LENGTH = 128;

    private final PgIdempotencyStore store;
    private final io.micrometer.core.instrument.Counter replays;

    public Idempotency(PgIdempotencyStore store, io.micrometer.core.instrument.MeterRegistry metrics) {
        this.store = store;
        this.replays = metrics.counter("saksham.idempotency.replays");
    }

    public StoredReply execute(Caller caller, String key, String method, String path, byte[] body, Execution execution)
            throws Exception {
        if (key == null || key.isBlank() || key.length() > MAX_KEY_LENGTH) {
            throw DomainException.validation(Map.of(Headers.IDEMPOTENCY_KEY,
                    List.of("Required on writes (1–" + MAX_KEY_LENGTH + " characters)")));
        }
        var hash = sha256(method, path, body);
        switch (store.reserve(caller.userId(), key, hash)) {
            case PgIdempotencyStore.Reservation.Replay replay -> {
                replays.increment();
                return new StoredReply(replay.status(), replay.body());
            }
            case PgIdempotencyStore.Reservation.Reserved ignored -> {
                try {
                    var reply = execution.run();
                    store.complete(caller.userId(), key, reply.status(), reply.body());
                    return reply;
                } catch (Exception e) {
                    store.release(caller.userId(), key);
                    throw e;
                }
            }
        }
    }

    private static String sha256(String method, String path, byte[] body) {
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            digest.update((method + " " + path + "\n").getBytes(StandardCharsets.UTF_8));
            digest.update(body);
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
