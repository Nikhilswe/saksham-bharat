package in.sakshambharat.application.media;

import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.port.MediaRepository;
import in.sakshambharat.domain.port.MediaRepository.StoredObject;
import in.sakshambharat.domain.port.MediaStorage;
import in.sakshambharat.domain.shared.Ids.UserId;
import jakarta.inject.Inject;
import java.time.Clock;
import java.util.List;
import java.util.Map;

/**
 * Deletes citizens' raw media (ADR 0022): on a schedule once it is past retention, and all of a
 * citizen's media when they ask for their data to be erased. Each object is deleted from storage
 * first and then marked deleted, so a failure part-way is simply retried (both steps are
 * idempotent).
 */
public final class PurgeMedia {
    private final MediaRepository media;
    private final MediaStorage storage;
    private final Settings.Media settings;
    private final Auditor auditor;
    private final Metrics metrics;
    private final Clock clock;

    @Inject
    public PurgeMedia(MediaRepository media, MediaStorage storage, Settings.Media settings, Auditor auditor,
            Metrics metrics, Clock clock) {
        this.media = media;
        this.storage = storage;
        this.settings = settings;
        this.auditor = auditor;
        this.metrics = metrics;
        this.clock = clock;
    }

    /** Deletes up to {@code batchSize} objects past retention; returns how many were deleted. */
    public int expired(int batchSize, String correlationId) {
        var now = clock.instant();
        var due = media.findExpired(now.minus(settings.retentionAfterClose()), now.minus(settings.abandonedAfter()),
                batchSize);
        return delete(due, "retention", correlationId);
    }

    /** Deletes every object a citizen uploaded (DPDP erasure); returns how many were deleted. */
    public int ownedBy(UserId owner, String correlationId) {
        return delete(media.findByOwner(owner), "erasure", correlationId);
    }

    private int delete(List<StoredObject> objects, String reason, String correlationId) {
        for (var object : objects) {
            storage.delete(object.objectKey());
            media.markDeleted(object.id(), clock.instant());
            metrics.count("saksham.media.purged", "reason", reason);
            auditor.bySystem("media.deleted", "media", object.id(), Map.of("reason", reason), correlationId);
        }
        return objects.size();
    }
}
