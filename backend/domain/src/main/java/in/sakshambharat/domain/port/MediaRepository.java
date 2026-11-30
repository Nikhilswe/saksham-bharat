package in.sakshambharat.domain.port;

import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface MediaRepository {
    /** A stored object: the media ID and its key in object storage. */
    record StoredObject(MediaId id, String objectKey) {}

    void insert(MediaUpload upload);

    void update(MediaUpload upload);

    Optional<MediaUpload> findById(MediaId id);

    /** Links media added to a complaint after it was created (voice details, proof of fix). */
    void attach(MediaId media, ComplaintId complaint);

    /**
     * Undeleted media past retention (ADR 0022): media of complaints that ended (closed or
     * rejected) before {@code endedBefore}, and uploads never used by a complaint that were made
     * before {@code abandonedBefore}. Oldest first.
     */
    List<StoredObject> findExpired(Instant endedBefore, Instant abandonedBefore, int limit);

    /** All of a citizen's undeleted media, for a DPDP erasure request. */
    List<StoredObject> findByOwner(UserId owner);

    void markDeleted(MediaId id, Instant at);
}
