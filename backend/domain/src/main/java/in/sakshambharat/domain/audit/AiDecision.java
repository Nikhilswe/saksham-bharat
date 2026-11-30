package in.sakshambharat.domain.audit;

import in.sakshambharat.domain.shared.Ids.ComplaintId;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/** Every AI call is recorded (backend brief §5): provider, model, prompt, hashes, cost and latency. */
public record AiDecision(
        ComplaintId complaint,
        String stage,
        String provider,
        String modelId,
        Optional<String> promptVersion,
        String inputSha256,
        String outputSummary,
        Optional<Double> confidence,
        Duration latency,
        Optional<Double> costInr,
        Instant at) {}
