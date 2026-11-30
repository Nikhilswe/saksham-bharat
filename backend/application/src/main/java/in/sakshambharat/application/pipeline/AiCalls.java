package in.sakshambharat.application.pipeline;

import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.domain.audit.AiDecision;
import in.sakshambharat.domain.port.AuditLog;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Supplier;

/**
 * Runs one AI call and records it, success or failure: an {@link AiDecision} in the audit log
 * (provider, the model that answered, prompt version, input hash, a short output summary,
 * latency) and the {@code saksham.ai.call} timer.
 */
public final class AiCalls {
    private final AuditLog auditLog;
    private final Metrics metrics;
    private final Clock clock;

    @Inject
    public AiCalls(AuditLog auditLog, Metrics metrics, Clock clock) {
        this.auditLog = auditLog;
        this.metrics = metrics;
        this.clock = clock;
    }

    /** What a call is, for the record: which stage, which provider, which prompt, which input. */
    public record Call(ComplaintId complaint, String stage, String provider, Optional<String> promptVersion,
            String inputHash) {}

    public <T> T run(Call call, Supplier<T> work, Function<T, String> summary, Function<T, String> modelOf) {
        var started = clock.instant();
        try {
            T result = work.get();
            record(call, modelOf.apply(result), summary.apply(result), started);
            time(call, started, "ok");
            return result;
        } catch (RuntimeException e) {
            record(call, "unknown", "failed: " + e.getClass().getSimpleName(), started);
            time(call, started, "failed");
            throw e;
        }
    }

    private void time(Call call, Instant started, String outcome) {
        metrics.time("saksham.ai.call", Duration.between(started, clock.instant()), "stage", call.stage(),
                "provider", call.provider(), "outcome", outcome);
    }

    private void record(Call call, String modelId, String summary, Instant started) {
        var now = clock.instant();
        auditLog.record(new AiDecision(call.complaint(), call.stage(), call.provider(), modelId, call.promptVersion(),
                call.inputHash(), summary, Optional.empty(), Duration.between(started, now), Optional.empty(), now));
    }
}
