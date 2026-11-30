package in.sakshambharat.domain.event;

import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.util.Optional;

/**
 * Events written to the transactional outbox in the same transaction as the change that
 * caused them, then published to a queue by the outbox dispatcher (ADR 0024).
 */
public sealed interface DomainEvent {
    ComplaintId complaintId();

    /** Routing key: which queue the dispatcher sends the event to. */
    Topic topic();

    enum Topic { PIPELINE, FILING, NOTIFICATIONS }

    /** New media is ready for drafting (also used for "add details by voice"). */
    record DraftRequested(ComplaintId complaintId, Optional<String> extraAudioMediaId) implements DomainEvent {
        public Topic topic() { return Topic.PIPELINE; }
    }

    record ComplaintSubmitted(ComplaintId complaintId) implements DomainEvent {
        public Topic topic() { return Topic.FILING; }
    }

    /** A status change the citizen should hear about. */
    record StatusChanged(ComplaintId complaintId, UserId owner, ComplaintStatus status) implements DomainEvent {
        public Topic topic() { return Topic.NOTIFICATIONS; }
    }
}
