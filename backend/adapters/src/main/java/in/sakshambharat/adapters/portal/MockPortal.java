package in.sakshambharat.adapters.portal;

import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.port.PortalAdapter;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Test environment: a simulated portal (ADR 0019). It files instantly, then reports ASSIGNED and
 * RESOLVED after the configured delays, so the app's tracking screens move on their own. The
 * filing time is encoded in the reference, so the simulation survives restarts.
 */
public final class MockPortal implements PortalAdapter {
    private static final Logger log = LoggerFactory.getLogger(MockPortal.class);

    private final Clock clock;
    private final Duration assignAfter;
    private final Duration resolveAfter;
    private final AtomicLong sequence = new AtomicLong();

    public MockPortal(Clock clock, Duration assignAfter, Duration resolveAfter) {
        this.clock = clock;
        this.assignAfter = assignAfter;
        this.resolveAfter = resolveAfter;
    }

    @Override
    public String name() {
        return "mock-portal";
    }

    @Override
    public FilingOutcome file(Complaint complaint) {
        return new FilingOutcome.Filed("MOCK-" + clock.millis() + "-" + sequence.incrementAndGet());
    }

    @Override
    public PortalStatus status(String reference) {
        var filedAt = Instant.ofEpochMilli(Long.parseLong(reference.split("-")[1]));
        var elapsed = Duration.between(filedAt, clock.instant());
        if (elapsed.compareTo(resolveAfter) >= 0) {
            return new PortalStatus(PortalState.RESOLVED, Optional.of("Resolved by the department"));
        }
        if (elapsed.compareTo(assignAfter) >= 0) {
            return new PortalStatus(PortalState.ASSIGNED, Optional.of("Assigned to field team"));
        }
        return new PortalStatus(PortalState.UNCHANGED, Optional.empty());
    }

    @Override
    public void followUp(String reference, String message) {
        log.info("mock portal follow-up on {}: {}", reference, message);
    }
}
