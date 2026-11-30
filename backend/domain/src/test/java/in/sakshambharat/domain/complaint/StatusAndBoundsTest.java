package in.sakshambharat.domain.complaint;

import static in.sakshambharat.domain.Fixtures.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.domain.Fixtures;
import in.sakshambharat.domain.consent.ConsentNotice;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.media.MediaUpload;
import in.sakshambharat.domain.shared.GeoPoint;
import java.util.EnumSet;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/** Edge cases and boundaries: the branches that decide real behaviour (tracking, limits). */
class StatusAndBoundsTest {

    @ParameterizedTest
    @EnumSource(ComplaintStatus.class)
    void tracksOnlyComplaintsWaitingOnAPortal(ComplaintStatus status) {
        var tracked = EnumSet.of(ComplaintStatus.FILED, ComplaintStatus.ASSIGNED, ComplaintStatus.ESCALATED);
        assertThat(status.isTracked()).isEqualTo(tracked.contains(status));
    }

    @Test
    void aComplaintWithoutAnSlaIsNeverBreached() {
        assertThat(Fixtures.newComplaint().isSlaBreached(NOW.plusSeconds(1_000_000))).isFalse();
    }

    @Test
    void anUntrackedComplaintIsNeverBreachedEvenPastItsSla() {
        var closed = Fixtures.draftReady()
                .transition(ComplaintStatus.SUBMITTED, Actor.CITIZEN, Optional.empty(), NOW)
                .filed(new Filing("p", "r", NOW), NOW.plusSeconds(10), NOW)
                .transition(ComplaintStatus.RESOLVED_PENDING_CONFIRMATION, Actor.PORTAL, Optional.empty(), NOW);
        assertThat(closed.isSlaBreached(NOW.plusSeconds(100))).isFalse();
    }

    @Test
    void eachPartialEditFieldCountsAsAChange() {
        var none = new DraftFields.Changes(Optional.empty(), Optional.empty(), Optional.empty(), Optional.empty(),
                Optional.empty(), Optional.empty());
        assertThat(none.isEmpty()).isTrue();
        assertThat(new DraftFields.Changes(Optional.empty(), Optional.of("A new description"), Optional.empty(),
                Optional.empty(), Optional.empty(), Optional.empty()).isEmpty()).isFalse();
        assertThat(new DraftFields.Changes(Optional.empty(), Optional.empty(), Optional.of(Category.ROADS),
                Optional.empty(), Optional.empty(), Optional.empty()).isEmpty()).isFalse();
        assertThat(new DraftFields.Changes(Optional.empty(), Optional.empty(), Optional.empty(), Optional.of("jal-board"),
                Optional.empty(), Optional.empty()).isEmpty()).isFalse();
        assertThat(new DraftFields.Changes(Optional.empty(), Optional.empty(), Optional.empty(), Optional.empty(),
                Optional.of(Fixtures.PLACE), Optional.empty()).isEmpty()).isFalse();
        assertThat(new DraftFields.Changes(Optional.empty(), Optional.empty(), Optional.empty(), Optional.empty(),
                Optional.empty(), Optional.of(Priority.LOW)).isEmpty()).isFalse();
    }

    @Test
    void enforcesUpperLengthLimits() {
        var f = Fixtures.fields();
        assertThatThrownBy(() -> new DraftFields("x".repeat(121), f.description(), f.category(), f.departmentId(),
                f.place(), f.priority())).hasMessageContaining("title");
        assertThatThrownBy(() -> new DraftFields(f.title(), "x".repeat(2001), f.category(), f.departmentId(),
                f.place(), f.priority())).hasMessageContaining("description");
    }

    @Test
    void rejectsValuesBelowTheirRanges() {
        assertThatThrownBy(() -> new Draft.Provenance("p", "m", "v", -0.1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new GeoPoint(-91, 0, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new GeoPoint(0, -181, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Draft(0, Fixtures.fields(), Optional.empty(), Optional.empty(),
                java.util.Set.of(), NOW)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ConsentNotice(ConsentPurpose.LOCATION, null)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> MediaUpload.validate(MediaKind.IMAGE, "image/jpeg", 0, Optional.empty(), "a".repeat(64)))
                .isInstanceOf(in.sakshambharat.domain.error.DomainException.class);
        assertThatThrownBy(() -> MediaUpload.validate(MediaKind.IMAGE, "image/jpeg", 10, Optional.empty(), null))
                .isInstanceOf(in.sakshambharat.domain.error.DomainException.class);
        assertThatThrownBy(() -> MediaUpload.partCount(10, 0)).isInstanceOf(IllegalArgumentException.class);
    }
}
