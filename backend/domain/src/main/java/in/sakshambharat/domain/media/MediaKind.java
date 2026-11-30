package in.sakshambharat.domain.media;

import in.sakshambharat.domain.shared.WireEnum;
import java.util.Optional;
import java.util.Set;

/** Media types and their limits; identical to {@code MEDIA_LIMITS} in packages/contracts. */
public enum MediaKind implements WireEnum {
    VIDEO(Set.of("video/mp4", "video/quicktime"), 200L * 1024 * 1024, Optional.of(60_000L)),
    AUDIO(Set.of("audio/mp4", "audio/aac", "audio/mpeg", "audio/wav"), 25L * 1024 * 1024, Optional.of(300_000L)),
    IMAGE(Set.of("image/jpeg", "image/png", "image/heic", "image/webp"), 10L * 1024 * 1024, Optional.empty());

    /** Up to 5 photos per report (app brief §4). */
    public static final int MAX_IMAGES_PER_REPORT = 5;

    private final Set<String> mimeTypes;
    private final long maxBytes;
    private final Optional<Long> maxDurationMs;

    MediaKind(Set<String> mimeTypes, long maxBytes, Optional<Long> maxDurationMs) {
        this.mimeTypes = mimeTypes;
        this.maxBytes = maxBytes;
        this.maxDurationMs = maxDurationMs;
    }

    public Set<String> mimeTypes() { return mimeTypes; }
    public long maxBytes() { return maxBytes; }
    public Optional<Long> maxDurationMs() { return maxDurationMs; }

    @Override
    public String wire() {
        return name().toLowerCase(java.util.Locale.ROOT);
    }
}
