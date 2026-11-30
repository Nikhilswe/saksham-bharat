package in.sakshambharat.application;

import static in.sakshambharat.application.Errors.assertCode;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.application.filing.FileComplaint;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.port.PortalAdapter.FilingOutcome;
import in.sakshambharat.domain.port.PortalAdapter.PortalState;
import in.sakshambharat.domain.port.PortalAdapter.PortalStatus;
import java.time.Duration;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class FilingAndTrackingTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    private in.sakshambharat.domain.complaint.Complaint submitted() {
        var caller = w.citizen();
        var ready = w.draftReady(caller);
        return w.actions.submit(caller, ready.id(), 1);
    }

    @Test
    void filingStartsTheSlaFromTheConfiguredPolicy() {
        var c = submitted();
        w.fileComplaint.execute(c.id(), "corr");
        var filed = w.complaints.byId.get(c.id());
        assertThat(filed.status()).isEqualTo(ComplaintStatus.FILED);
        assertThat(filed.filing().orElseThrow().reference()).isEqualTo("PG-0001");
        assertThat(filed.slaDueAt()).contains(TestWorld.NOW.plus(Duration.ofDays(3))); // HIGH → 3 days
        assertThat(filed.nextFollowUpAt()).contains(TestWorld.NOW.plus(Duration.ofDays(2)));
        w.fileComplaint.execute(c.id(), "corr"); // redelivery is a no-op
        assertThat(w.audit.actions()).containsOnlyOnce("complaint.filed");
    }

    @Test
    void queuesForOpsAndRecordsTheirFiling() {
        w.scripted.filingOutcome = new FilingOutcome.QueuedForOps();
        var c = submitted();
        w.fileComplaint.execute(c.id(), "corr");
        assertThat(w.complaints.byId.get(c.id()).status()).isEqualTo(ComplaintStatus.SUBMITTED);
        assertThat(w.audit.actions()).contains("filing.queued_for_ops");

        var filed = w.fileComplaint.recordByOps(c.id(), "cpgrams", "DARPG/E/2026/1", "ops-1", "corr");
        assertThat(filed.status()).isEqualTo(ComplaintStatus.FILED);
        assertThat(filed.timeline().getLast().note()).hasValueSatisfying(n -> assertThat(n).contains("DARPG/E/2026/1"));
    }

    @Test
    void retriesTransientFailuresAndMarksPermanentOnes() {
        var c = submitted();
        w.scripted.filingOutcome = new FilingOutcome.Failed("timeout", true);
        assertThatThrownBy(() -> w.fileComplaint.execute(c.id(), "c")).isInstanceOf(FileComplaint.RetryLater.class);

        w.scripted.filingOutcome = new FilingOutcome.Failed("portal rejected the form", false);
        w.fileComplaint.execute(c.id(), "c");
        assertThat(w.complaints.byId.get(c.id()).status()).isEqualTo(ComplaintStatus.FAILED_FILING);
        w.fileComplaint.execute(c.id(), "c"); // still failing: stays FAILED_FILING, no illegal transition
        assertThat(w.complaints.byId.get(c.id()).status()).isEqualTo(ComplaintStatus.FAILED_FILING);

        w.scripted.filingOutcome = new FilingOutcome.Filed("PG-9");
        w.fileComplaint.execute(c.id(), "c");
        assertThat(w.complaints.byId.get(c.id()).status()).isEqualTo(ComplaintStatus.FILED);
    }

    @Test
    void appliesPortalStatusChanges() {
        var filed = w.filed(w.citizen());
        w.scripted.portalStatus = new PortalStatus(PortalState.ASSIGNED, Optional.of("Assigned to field team"));
        w.clock.advance(Duration.ofDays(2));

        var report = w.tracker.execute(10, "c");

        assertThat(report.changed()).isEqualTo(1);
        var tracked = w.complaints.byId.get(filed.id());
        assertThat(tracked.status()).isEqualTo(ComplaintStatus.ASSIGNED);
        assertThat(tracked.nextFollowUpAt()).contains(w.clock.instant().plus(Duration.ofDays(2)));
    }

    @Test
    void followsUpWhileWaitingAndEscalatesPastTheSla() {
        var filed = w.filed(w.citizen());
        w.clock.advance(Duration.ofDays(2));
        var first = w.tracker.execute(10, "c");
        assertThat(first.checked()).isEqualTo(1);
        assertThat(w.scripted.followUps).singleElement().asString().startsWith("Reminder");

        w.clock.advance(Duration.ofDays(2)); // now past the 3-day SLA
        w.complaints.byId.computeIfPresent(filed.id(), (id, c) -> c.withNextFollowUp(Optional.of(w.clock.instant()),
                c.updatedAt()));
        var second = w.tracker.execute(10, "c");
        assertThat(second.escalated()).isEqualTo(1);
        assertThat(w.complaints.byId.get(filed.id()).status()).isEqualTo(ComplaintStatus.ESCALATED);
        assertThat(w.scripted.followUps.getLast()).startsWith("Escalation");
    }

    @Test
    void oneFailingComplaintDoesNotStopTheOthers() {
        w.filed(w.citizen());
        w.filed(w.citizen());
        w.scripted.portalFailure = new IllegalStateException("portal 503");
        w.clock.advance(Duration.ofDays(2));
        var report = w.tracker.execute(10, "c");
        assertThat(report.checked()).isEqualTo(2);
        assertThat(report.failed()).isEqualTo(2);
    }

    @Test
    void opsAgentsCanRecordStatusForManualPortals() {
        var filed = w.filed(w.citizen());
        w.tracker.recordByOps(filed.id(), PortalState.RESOLVED, Optional.of("Fixed"), "c");
        assertThat(w.complaints.byId.get(filed.id()).status()).isEqualTo(ComplaintStatus.RESOLVED_PENDING_CONFIRMATION);
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.tracker.recordByOps(filed.id(), PortalState.UNCHANGED,
                Optional.empty(), "c"));
    }
}
