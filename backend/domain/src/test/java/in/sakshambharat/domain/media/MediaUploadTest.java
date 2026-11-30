package in.sakshambharat.domain.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.shared.Ids.MediaId;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class MediaUploadTest {
    private static final String SHA = "a".repeat(64);

    @Test
    void acceptsAValidVideo() {
        MediaUpload.validate(MediaKind.VIDEO, "video/mp4", 5_000_000, Optional.of(30_000L), SHA);
    }

    @Test
    void reportsEveryProblemAtOnce() {
        assertThatThrownBy(() -> MediaUpload.validate(MediaKind.VIDEO, "image/png", 500L * 1024 * 1024,
                Optional.of(61_000L), "nope"))
                .isInstanceOfSatisfying(DomainException.class, e -> assertThat(e.fieldErrors())
                        .containsOnlyKeys("mimeType", "sizeBytes", "durationMs", "sha256"));
    }

    @Test
    void requiresDurationForTimedMediaOnly() {
        assertThatThrownBy(() -> MediaUpload.validate(MediaKind.AUDIO, "audio/mp4", 1000, Optional.empty(), SHA))
                .isInstanceOfSatisfying(DomainException.class, e -> assertThat(e.fieldErrors()).containsKey("durationMs"));
        MediaUpload.validate(MediaKind.IMAGE, "image/jpeg", 1000, Optional.empty(), SHA);
    }

    @Test
    void countsMultipartParts() {
        assertThat(MediaUpload.partCount(12, 5)).isEqualTo(3);
        assertThat(MediaUpload.partCount(10, 5)).isEqualTo(2);
        assertThatThrownBy(() -> MediaUpload.partCount(0, 5)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void completesAnUpload() {
        var upload = new MediaUpload(new MediaId(UUID.randomUUID()), new UserId(UUID.randomUUID()), MediaKind.IMAGE,
                "image/jpeg", 10, null, SHA, "k", "u", MediaUpload.Status.PENDING, Instant.EPOCH);
        assertThat(upload.durationMs()).isEmpty();
        assertThat(upload.completed().status()).isEqualTo(MediaUpload.Status.COMPLETED);
        assertThat(MediaKind.VIDEO.wire()).isEqualTo("video");
    }
}
