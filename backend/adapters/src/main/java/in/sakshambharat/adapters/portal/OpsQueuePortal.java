package in.sakshambharat.adapters.portal;

import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.port.PortalAdapter;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * beta/prod default until a portal integration is approved (ADR 0019): every complaint goes to
 * the human ops queue. Ops agents file it on the portal and record the reference and later
 * status changes through the ops API. Follow-ups are logged for the ops dashboard.
 */
public final class OpsQueuePortal implements PortalAdapter {
    private static final Logger log = LoggerFactory.getLogger(OpsQueuePortal.class);

    @Override
    public String name() {
        return "ops-queue";
    }

    @Override
    public FilingOutcome file(Complaint complaint) {
        return new FilingOutcome.QueuedForOps();
    }

    /** Status changes for manually filed complaints are recorded by ops, not polled. */
    @Override
    public PortalStatus status(String reference) {
        return new PortalStatus(PortalState.UNCHANGED, Optional.empty());
    }

    @Override
    public void followUp(String reference, String message) {
        log.info("ops follow-up needed on {}: {}", reference, message);
    }
}
