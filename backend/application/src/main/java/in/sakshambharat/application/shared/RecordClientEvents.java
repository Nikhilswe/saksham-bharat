package in.sakshambharat.application.shared;

import in.sakshambharat.domain.audit.AuditEntry;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.AuditLog;
import jakarta.inject.Inject;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** Stores audit events sent by the app's AuditSink queue (ADR 0021). */
public final class RecordClientEvents {
    /**
     * An action the app recorded. {@code correlationId} is the one the app sent with the API call
     * for that action ({@code X-Correlation-Id}), so app and server logs join up; {@code context}
     * says where it happened (platform, app version, screen). The actor is always the signed-in
     * caller, never a value the app supplies.
     */
    public record ClientEvent(Instant at, String action, String entityType, String entityId,
            Map<String, Object> before, Map<String, Object> after, String correlationId, Map<String, Object> context) {}

    private static final int MAX_BATCH = 100;

    private final AuditLog log;

    @Inject
    public RecordClientEvents(AuditLog log) {
        this.log = log;
    }

    public int execute(Caller caller, List<ClientEvent> events) {
        if (events.size() > MAX_BATCH) {
            throw DomainException.validation(Map.of("events", List.of("At most " + MAX_BATCH + " per batch")));
        }
        log.appendAll(events.stream()
                .map(e -> new AuditEntry(e.at(), Optional.of(caller.userId().toString()), "citizen", "app." + e.action(),
                        e.entityType(), e.entityId(), e.before(), e.after(), e.correlationId(), e.context()))
                .toList());
        return events.size();
    }
}
