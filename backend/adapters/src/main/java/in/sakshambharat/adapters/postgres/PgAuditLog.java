package in.sakshambharat.adapters.postgres;

import static in.sakshambharat.adapters.postgres.PgComplaintRepository.ts;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.audit.AiDecision;
import in.sakshambharat.domain.audit.AuditEntry;
import in.sakshambharat.domain.port.AuditLog;
import java.util.List;

/** Append-only audit trail; the table itself rejects UPDATE and DELETE (V1 migration). */
@Singleton
public final class PgAuditLog implements AuditLog {
    private final JdbiTransactions db;
    private final ObjectMapper json;

    @Inject
    public PgAuditLog(JdbiTransactions db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    @Override
    public void append(AuditEntry entry) {
        appendAll(List.of(entry));
    }

    @Override
    public void appendAll(List<AuditEntry> entries) {
        if (entries.isEmpty()) return;
        db.withHandle(h -> {
            var batch = h.prepareBatch("""
                    insert into audit_log (at, actor_id, actor_role, action, entity_type, entity_id, before, after,
                        correlation_id, context)
                    values (:at, :actor, :role, :action, :type, :entity, cast(:before as jsonb), cast(:after as jsonb),
                        :correlation, cast(:context as jsonb))""");
            for (var e : entries) {
                batch.bind("at", ts(e.at())).bind("actor", e.actorId().orElse(null)).bind("role", e.actorRole())
                        .bind("action", e.action()).bind("type", e.entityType()).bind("entity", e.entityId())
                        .bind("before", Json.write(json, e.before())).bind("after", Json.write(json, e.after()))
                        .bind("correlation", e.correlationId()).bind("context", Json.write(json, e.context())).add();
            }
            return batch.execute();
        });
    }

    @Override
    public void record(AiDecision d) {
        db.withHandle(h -> h.createUpdate("""
                        insert into ai_decisions (complaint_id, stage, provider, model_id, prompt_version, input_sha256,
                            output_summary, confidence, latency_ms, cost_inr, at)
                        values (:complaint, :stage, :provider, :model, :prompt, :hash, :summary, :confidence, :latency,
                            :cost, :at)""")
                .bind("complaint", d.complaint().value()).bind("stage", d.stage()).bind("provider", d.provider())
                .bind("model", d.modelId()).bind("prompt", d.promptVersion().orElse(null))
                .bind("hash", d.inputSha256()).bind("summary", d.outputSummary())
                .bind("confidence", d.confidence().orElse(null)).bind("latency", d.latency().toMillis())
                .bind("cost", d.costInr().orElse(null)).bind("at", ts(d.at())).execute());
    }
}
