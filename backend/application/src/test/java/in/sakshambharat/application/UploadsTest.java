package in.sakshambharat.application;

import static in.sakshambharat.application.Errors.assertCode;
import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.application.media.Uploads;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.port.MediaStorage.CompletedPart;
import in.sakshambharat.domain.shared.Ids.MediaId;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class UploadsTest {
    private final TestWorld w = new TestWorld();
    private final MediaId id = new MediaId(UUID.randomUUID());
    private final Uploads.Declared video =
            new Uploads.Declared(id, MediaKind.VIDEO, "video/mp4", 12, Optional.of(30_000L), "a".repeat(64));

    @AfterEach
    void close() {
        w.close();
    }

    @Test
    void plansOnePresignedUrlPerPart() {
        var plan = w.uploads.create(w.citizen(), video); // part size 5 → 12 bytes = 3 parts
        assertThat(plan.parts()).extracting(Uploads.Part::partNumber).containsExactly(1, 2, 3);
        assertThat(plan.partSizeBytes()).isEqualTo(5);
        assertThat(plan.expiresAt()).isEqualTo(TestWorld.NOW.plusSeconds(900));
    }

    @Test
    void aRetriedCreateReturnsTheSameUpload() {
        var caller = w.citizen();
        var first = w.uploads.create(caller, video);
        var second = w.uploads.create(caller, video);
        assertThat(second.uploadId()).isEqualTo(first.uploadId());
        assertThat(w.media.byId).hasSize(1);
    }

    @Test
    void guardsConsentLimitsAndOwnership() {
        assertCode(ErrorCode.CONSENT_REQUIRED, () -> w.uploads.create(w.citizenWithoutConsent(), video));
        var tooLong = new Uploads.Declared(id, MediaKind.VIDEO, "video/mp4", 12, Optional.of(90_000L), "a".repeat(64));
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.uploads.create(w.citizen(), tooLong));

        w.uploads.create(w.citizen(), video);
        assertCode(ErrorCode.CONFLICT, () -> w.uploads.create(w.citizen(), video)); // someone else's media ID
    }

    @Test
    void completesOnceWithTheRightParts() {
        var caller = w.citizen();
        var plan = w.uploads.create(caller, video);
        var parts = List.of(new CompletedPart(1, "e1"), new CompletedPart(2, "e2"), new CompletedPart(3, "e3"));

        assertCode(ErrorCode.CONFLICT, () -> w.uploads.complete(caller, id, "wrong", parts));
        assertCode(ErrorCode.CONFLICT, () -> w.uploads.complete(caller, id, plan.uploadId(), parts.subList(0, 2)));
        assertCode(ErrorCode.NOT_FOUND, () -> w.uploads.complete(w.citizen(), id, plan.uploadId(), parts));

        w.uploads.complete(caller, id, plan.uploadId(), parts);
        w.uploads.complete(caller, id, plan.uploadId(), parts); // idempotent
        assertThat(w.media.byId.get(id).status()).isEqualTo(MediaUpload.Status.COMPLETED);
        assertThat(w.storage.completed).hasSize(1);
        assertCode(ErrorCode.CONFLICT, () -> w.uploads.create(caller, video)); // can't reopen a completed upload
    }
}
