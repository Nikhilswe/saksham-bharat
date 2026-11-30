package in.sakshambharat.domain.port;

import in.sakshambharat.domain.audit.AiDecision;
import in.sakshambharat.domain.audit.AuditEntry;
import java.util.List;

/** Append-only audit trail (ADR 0021). There is deliberately no update or delete. */
public interface AuditLog {
    void append(AuditEntry entry);

    void appendAll(List<AuditEntry> entries);

    void record(AiDecision decision);
}
