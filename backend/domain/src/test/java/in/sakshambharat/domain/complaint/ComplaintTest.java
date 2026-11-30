package in.sakshambharat.domain.complaint;

import static in.sakshambharat.domain.Fixtures.NOW;
import static in.sakshambharat.domain.Fixtures.OWNER;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.domain.Fixtures;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.shared.Ids.UserId;
import java.time.Duration;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

class ComplaintTest {

    @Test
    void followsTheHappyPathFromTheBrief() {
        var path = List.of(ComplaintStatus.DRAFT_READY, ComplaintStatus.SUBMITTED, ComplaintStatus.FILED,
                ComplaintStatus.ASSIGNED, ComplaintStatus.RESOLVED_PENDING_CONFIRMATION, ComplaintStatus.CLOSED);
        var complaint = Fixtures.newComplaint();
        for (var to : path) complaint = complaint.transition(to, Actor.SAKSHAM, Optional.empty(), NOW);

        assertThat(complaint.status()).isEqualTo(ComplaintStatus.CLOSED);
        assertThat(complaint.timeline()).extracting(TimelineEvent::status)
                .startsWith(ComplaintStatus.DRAFTING).endsWith(ComplaintStatus.CLOSED).hasSize(7);
    }

    @ParameterizedTest
    @CsvSource({"DRAFTING,SUBMITTED", "DRAFT_READY,FILED", "CLOSED,ESCALATED", "REJECTED,DRAFTING", "SUBMITTED,DRAFT_READY"})
    void rejectsIllegalTransitions(ComplaintStatus from, ComplaintStatus to) {
        assertThat(from.canTransitionTo(to)).isFalse();
    }

    @Test
    void illegalTransitionThrowsWithTheContractErrorCode() {
        var complaint = Fixtures.newComplaint();
        assertThatThrownBy(() -> complaint.transition(ComplaintStatus.FILED, Actor.CITIZEN, Optional.empty(), NOW))
                .isInstanceOfSatisfying(DomainException.class,
                        e -> assertThat(e.code()).isEqualTo(ErrorCode.ILLEGAL_TRANSITION));
    }

    @ParameterizedTest
    @EnumSource(ComplaintStatus.class)
    void onlyTerminalStatusesHaveNoExits(ComplaintStatus status) {
        assertThat(status.isTerminal()).isEqualTo(EnumSet.of(ComplaintStatus.CLOSED, ComplaintStatus.REJECTED).contains(status));
        assertThat(status.progress()).isBetween(0.0, 1.0);
    }

    @ParameterizedTest
    @EnumSource(ComplaintStatus.class)
    void citizenActionsOnlyLeadToLegalTransitions(ComplaintStatus status) {
        for (var action : CitizenAction.allowedIn(status)) {
            var target = switch (action) {
                case SUBMIT -> Optional.of(ComplaintStatus.SUBMITTED);
                case ESCALATE, REOPEN -> Optional.of(ComplaintStatus.ESCALATED);
                case CONFIRM_RESOLVED -> Optional.of(ComplaintStatus.CLOSED);
                case EDIT, ASK_UPDATE -> Optional.<ComplaintStatus>empty();
            };
            target.ifPresent(t -> assertThat(status.canTransitionTo(t)).as(status + " → " + action).isTrue());
        }
    }

    @Test
    void filingStartsTheSlaClockAndRecordsTheReference() {
        var submitted = Fixtures.draftReady().transition(ComplaintStatus.SUBMITTED, Actor.CITIZEN, Optional.empty(), NOW);
        var due = NOW.plus(Duration.ofDays(3));
        var filed = submitted.filed(new Filing("cpgrams", "DARPG/E/2026/0001", NOW), due, NOW.plus(Duration.ofDays(1)));

        assertThat(filed.status()).isEqualTo(ComplaintStatus.FILED);
        assertThat(filed.slaDueAt()).contains(due);
        assertThat(filed.timeline().getLast().note()).contains("Reference DARPG/E/2026/0001");
        assertThat(filed.isSlaBreached(due.plusSeconds(1))).isTrue();
        assertThat(filed.isSlaBreached(due.minusSeconds(1))).isFalse();
    }

    @Test
    void hidesOtherCitizensComplaintsAsNotFound() {
        var complaint = Fixtures.newComplaint();
        complaint.requireOwnedBy(OWNER);
        assertThatThrownBy(() -> complaint.requireOwnedBy(new UserId(UUID.randomUUID())))
                .isInstanceOfSatisfying(DomainException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.NOT_FOUND));
    }

    @Test
    void requiresADraftBeforeDraftOperations() {
        assertThatThrownBy(() -> Fixtures.newComplaint().requireDraft())
                .isInstanceOfSatisfying(DomainException.class, e -> assertThat(e.code()).isEqualTo(ErrorCode.CONFLICT));
        assertThat(Fixtures.draftReady().requireDraft().version()).isEqualTo(1);
    }

    @Test
    void validatesItsInvariants() {
        var c = Fixtures.newComplaint();
        assertThatThrownBy(() -> new Complaint(c.id(), "X-1", c.owner(), c.status(), c.draft(), c.mediaIds(),
                c.capturedAt(), c.capturedTime(), c.filing(), c.slaDueAt(), c.nextFollowUpAt(), c.timeline(),
                c.createdAt(), c.updatedAt())).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Complaint(c.id(), c.publicRef(), c.owner(), c.status(), c.draft(), List.of(),
                c.capturedAt(), c.capturedTime(), c.filing(), c.slaDueAt(), c.nextFollowUpAt(), c.timeline(),
                c.createdAt(), c.updatedAt())).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void schedulesFollowUps() {
        var c = Fixtures.newComplaint().withNextFollowUp(Optional.of(NOW.plusSeconds(60)), NOW);
        assertThat(c.nextFollowUpAt()).contains(NOW.plusSeconds(60));
    }
}
