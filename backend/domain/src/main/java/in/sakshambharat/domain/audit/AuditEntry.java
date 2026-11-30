package in.sakshambharat.domain.audit;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;

/**
 * One append-only audit record (ADR 0021): who did what to which entity, with a before/after
 * diff of the changed fields only. Values must already be PII-safe (masked or coarsened).
 */
public record AuditEntry(
        Instant at,
        Optional<String> actorId,
        String actorRole,
        String action,
        String entityType,
        String entityId,
        Map<String, Object> before,
        Map<String, Object> after,
        String correlationId,
        Map<String, Object> context) {

    public AuditEntry {
        before = Map.copyOf(before);
        after = Map.copyOf(after);
        context = Map.copyOf(context);
    }

    /** An entry with no device context (everything the backend records itself). */
    public AuditEntry(Instant at, Optional<String> actorId, String actorRole, String action, String entityType,
            String entityId, Map<String, Object> before, Map<String, Object> after, String correlationId) {
        this(at, actorId, actorRole, action, entityType, entityId, before, after, correlationId, Map.of());
    }
}
