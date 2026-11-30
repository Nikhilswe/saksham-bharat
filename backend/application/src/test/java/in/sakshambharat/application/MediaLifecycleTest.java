package in.sakshambharat.application;

import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.domain.consent.DataRequest;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.port.PortalAdapter;
import java.time.Duration;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** Raw media is kept while needed and deleted after (ADR 0022): retention, abandonment, erasure. */
class MediaLifecycleTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    /** A closed complaint, with its capture video and the proof-of-fix video. */
    private in.sakshambharat.domain.complaint.Complaint closed(in.sakshambharat.application.shared.Caller caller,
            in.sakshambharat.domain.shared.Ids.MediaId proof) {
        var filed = w.filed(caller);
        w.scripted.portalStatus = new PortalAdapter.PortalStatus(PortalAdapter.PortalState.RESOLVED, Optional.empty());
        w.clock.advance(Duration.ofDays(3));
        w.tracker.execute(10, "c");
        return w.actions.confirmResolution(caller, filed.id(), true, Optional.of(proof), Optional.empty());
    }

    @Test
    void keepsTheProofOfFixWithItsComplaint() {
        var caller = w.citizen();
        var proof = w.uploaded(caller, MediaKind.VIDEO);
        var complaint = closed(caller, proof);
        assertThat(w.media.attachedTo).containsEntry(proof, complaint.id());
    }

    @Test
    void deletesMediaOnlyOnceRetentionAfterClosureHasPassed() {
        var caller = w.citizen();
        var proof = w.uploaded(caller, MediaKind.VIDEO);
        var complaint = closed(caller, proof);

        w.clock.advance(Duration.ofDays(89));
        assertThat(w.purgeMedia.expired(50, "c")).isZero();

        w.clock.advance(Duration.ofDays(2));
        assertThat(w.purgeMedia.expired(50, "c")).isEqualTo(2); // the capture video and the proof
        assertThat(w.media.deleted).containsKeys(complaint.mediaIds().getFirst(), proof);
        assertThat(w.storage.deletedKeys).hasSize(2);
        assertThat(w.metrics.countOf("saksham.media.purged{reason=retention}")).isEqualTo(2);
        assertThat(w.audit.actions()).contains("media.deleted");

        assertThat(w.purgeMedia.expired(50, "c")).as("already deleted").isZero();
    }

    @Test
    void keepsMediaOfOpenComplaintsAndDeletesAbandonedUploads() {
        var caller = w.citizen();
        var open = w.filed(caller);
        var abandoned = w.uploaded(caller, MediaKind.IMAGE);
        w.clock.advance(Duration.ofDays(400));

        assertThat(w.purgeMedia.expired(50, "c")).isEqualTo(1);
        assertThat(w.media.deleted).containsOnlyKeys(abandoned);
        assertThat(w.media.deleted).doesNotContainKey(open.mediaIds().getFirst());
    }

    @Test
    void erasureDeletesAllOfTheCitizensMediaBeforeAnonymising() {
        var caller = w.citizen();
        var complaint = w.filed(caller);
        var other = w.citizen();
        var othersUpload = w.uploaded(other, MediaKind.AUDIO);

        w.dataRequests.create(caller, DataRequest.Kind.DELETE);
        assertThat(w.processDataRequests.execute(10, "c")).isEqualTo(1);

        assertThat(w.media.deleted).containsKey(complaint.mediaIds().getFirst()).doesNotContainKey(othersUpload);
        assertThat(w.metrics.countOf("saksham.media.purged{reason=erasure}")).isEqualTo(1);
        assertThat(w.users.anonymised).containsExactly(caller.userId());
    }

    @Test
    void aFailedDeletionLeavesTheErasureToBeRetried() {
        var caller = w.citizen();
        w.filed(caller);
        w.storage.deleteFailure = new IllegalStateException("storage down");
        var request = w.dataRequests.create(caller, DataRequest.Kind.DELETE);

        assertThat(w.processDataRequests.execute(10, "c")).isZero();
        assertThat(w.users.anonymised).as("not anonymised while media remains").isEmpty();
        assertThat(w.consentRepo.requests.get(request.id()).status()).isNotEqualTo(DataRequest.Status.COMPLETED);
    }
}
