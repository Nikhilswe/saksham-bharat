package in.sakshambharat.domain.port;

import in.sakshambharat.domain.complaint.Complaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public interface ComplaintRepository {
    void insert(Complaint complaint);

    /**
     * Saves a changed complaint. Optimistic concurrency: fails with {@code CONFLICT} if another
     * writer saved the same complaint since {@code expectedUpdatedAt}.
     */
    void update(Complaint complaint, Instant expectedUpdatedAt);

    Optional<Complaint> findById(ComplaintId id);

    Page<Complaint> listByOwner(UserId owner, Optional<String> cursor, int limit);

    List<Complaint> listByStatus(Set<ComplaintStatus> statuses, int limit);

    /** Tracked complaints whose follow-up time has passed, oldest first, locked for this worker. */
    List<Complaint> claimDueForFollowUp(Instant now, int limit);

    int countCreatedSince(UserId owner, Instant since);

    /** Next number in the yearly public reference sequence (SB-2026-00001). */
    long nextPublicRefNumber(int year);
}
