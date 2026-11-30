package in.sakshambharat.application.shared;

import in.sakshambharat.domain.audit.AuditEntry;
import in.sakshambharat.domain.port.AuditLog;
import jakarta.inject.Inject;
import java.time.Clock;
import java.util.Map;
import java.util.Optional;

/** Builds audit entries consistently (ADR 0021), so use cases state only what happened. */
public final class Auditor {
    /** Actor recorded for work done by Saksham itself (pipeline, tracker). */
    public static final String SYSTEM = "system";

    private final AuditLog log;
    private final Clock clock;

    @Inject
    public Auditor(AuditLog log, Clock clock) {
        this.log = log;
        this.clock = clock;
    }

    public void byCaller(Caller caller, String action, String entityType, Object entityId,
            Map<String, Object> before, Map<String, Object> after) {
        var role = caller.roles().stream().map(r -> r.wire()).sorted().findFirst().orElse("citizen");
        log.append(new AuditEntry(clock.instant(), Optional.of(caller.userId().toString()), role, action, entityType,
                entityId.toString(), before, after, caller.correlationId()));
    }

    public void bySystem(String action, String entityType, Object entityId, Map<String, Object> after, String correlationId) {
        log.append(new AuditEntry(clock.instant(), Optional.empty(), SYSTEM, action, entityType, entityId.toString(),
                Map.of(), after, correlationId));
    }
}
