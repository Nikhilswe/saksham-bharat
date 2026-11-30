package in.sakshambharat.domain.port;

import in.sakshambharat.domain.complaint.Complaint;
import java.util.Optional;

/** One implementation per government portal (ADR 0019). */
public interface PortalAdapter {
    sealed interface FilingOutcome {
        /** The portal accepted it and issued a reference. */
        record Filed(String reference) implements FilingOutcome {}

        /** No automation: a human ops agent will file it and record the reference. */
        record QueuedForOps() implements FilingOutcome {}

        /** Filing failed; {@code retryable} decides between retry and FAILED_FILING. */
        record Failed(String reason, boolean retryable) implements FilingOutcome {}
    }

    enum PortalState { UNCHANGED, ASSIGNED, RESOLVED, REJECTED }

    record PortalStatus(PortalState state, Optional<String> note) {}

    String name();

    FilingOutcome file(Complaint complaint);

    PortalStatus status(String reference);

    /** Sends a reminder on the portal (auto follow-up / escalation). */
    void followUp(String reference, String message);
}
