package in.sakshambharat.domain.media;

import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/** A media file uploaded straight to object storage with pre-signed multipart URLs. */
public record MediaUpload(
        MediaId id,
        UserId owner,
        MediaKind kind,
        String mimeType,
        long sizeBytes,
        Optional<Long> durationMs,
        String sha256,
        String objectKey,
        String uploadId,
        Status status,
        Instant createdAt) {

    public enum Status { PENDING, COMPLETED }

    public MediaUpload {
        Objects.requireNonNull(id);
        Objects.requireNonNull(owner);
        durationMs = Objects.requireNonNullElse(durationMs, Optional.empty());
    }

    /**
     * Checks a declared upload against the limits. Collects every problem, so the client can
     * fix them all at once (same rules as {@code CreateUploadRequest}).
     */
    public static void validate(MediaKind kind, String mimeType, long sizeBytes, Optional<Long> durationMs, String sha256) {
        Map<String, List<String>> errors = new HashMap<>();
        if (!kind.mimeTypes().contains(mimeType)) add(errors, "mimeType", "Unsupported " + kind.wire() + " type");
        if (sizeBytes <= 0 || sizeBytes > kind.maxBytes()) add(errors, "sizeBytes", "File too large");
        kind.maxDurationMs().ifPresent(max -> {
            if (durationMs.isEmpty()) add(errors, "durationMs", "Duration required");
            else if (durationMs.get() > max) add(errors, "durationMs", "Recording too long");
        });
        if (sha256 == null || !sha256.matches("^[a-f0-9]{64}$")) add(errors, "sha256", "Expected a hex SHA-256");
        if (!errors.isEmpty()) throw DomainException.validation(errors);
    }

    private static void add(Map<String, List<String>> errors, String field, String message) {
        errors.computeIfAbsent(field, k -> new ArrayList<>()).add(message);
    }

    public MediaUpload completed() {
        return new MediaUpload(id, owner, kind, mimeType, sizeBytes, durationMs, sha256, objectKey, uploadId,
                Status.COMPLETED, createdAt);
    }

    /** Number of parts the client must upload. */
    public static int partCount(long sizeBytes, long partSizeBytes) {
        if (sizeBytes <= 0 || partSizeBytes <= 0) throw new IllegalArgumentException("Sizes must be positive");
        return (int) ((sizeBytes + partSizeBytes - 1) / partSizeBytes);
    }
}
