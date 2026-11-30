package in.sakshambharat.application;

import static in.sakshambharat.application.Errors.assertCode;
import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.application.billing.HandleBillingWebhook;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.ComplaintStatus;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.consent.ConsentPurpose;
import in.sakshambharat.domain.consent.ConsentRecord;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.port.BillingProvider;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import in.sakshambharat.domain.user.Role;
import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class NotifyAndBillingTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    @Test
    void notifiesEveryDeviceAndSurvivesDeadTokens() {
        var caller = w.citizen();
        var complaint = w.draftReady(caller);
        w.registerDevice.execute(caller, "ios", "token-a");
        w.registerDevice.execute(caller, "android", "dead-token");
        w.registerDevice.execute(caller, "android", "token-b");

        var sent = w.notify.execute(complaint.id(), caller.userId(), ComplaintStatus.DRAFT_READY);

        assertThat(sent).isEqualTo(2);
        assertThat(w.scripted.pushed).containsExactlyInAnyOrder("token-a:complaint.status.DRAFT_READY",
                "token-b:complaint.status.DRAFT_READY");
    }

    @Test
    void respectsANotificationsWithdrawal() {
        var caller = w.citizen();
        var complaint = w.draftReady(caller);
        w.registerDevice.execute(caller, "ios", "token-a");
        w.consentRepo.records.add(new ConsentRecord(UUID.randomUUID(), caller.userId(), ConsentPurpose.NOTIFICATIONS,
                Fakes.Notices.VERSION, false, TestWorld.NOW.plusSeconds(1)));
        assertThat(w.notify.execute(complaint.id(), caller.userId(), ComplaintStatus.DRAFT_READY)).isZero();
        assertThat(w.notify.execute(new ComplaintId(UUID.randomUUID()), w.citizen().userId(), ComplaintStatus.FILED)).isZero();
    }

    @Test
    void validatesDeviceRegistration() {
        var caller = w.citizen();
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.registerDevice.execute(caller, "windows", "t"));
        assertCode(ErrorCode.VALIDATION_FAILED, () -> w.registerDevice.execute(caller, "ios", " "));
        w.registerDevice.execute(caller, "ios", "same");
        w.registerDevice.execute(caller, "ios", "same");
        assertThat(w.devices.all).hasSize(1);
    }

    @Test
    void appliesEachBillingEventOnce() {
        var user = w.citizen().userId();
        w.scripted.billingEvent = Optional.of(new BillingProvider.SubscriptionEvent("evt_1", user.toString(),
                Entitlement.PLUS, TestWorld.NOW.plus(Duration.ofDays(30)), true));
        assertThat(w.billingWebhook.execute("{}", "good", "c")).isEqualTo(HandleBillingWebhook.Outcome.APPLIED);
        assertThat(w.billing.entitlementOf(user)).isEqualTo(Entitlement.PLUS);
        assertThat(w.billingWebhook.execute("{}", "good", "c")).isEqualTo(HandleBillingWebhook.Outcome.DUPLICATE);

        w.scripted.billingEvent = Optional.of(new BillingProvider.SubscriptionEvent("evt_2", user.toString(),
                Entitlement.PLUS, TestWorld.NOW, false));
        w.billingWebhook.execute("{}", "good", "c");
        assertThat(w.billing.entitlementOf(user)).isEqualTo(Entitlement.FREE); // cancelled → free

        w.scripted.billingEvent = Optional.empty();
        assertThat(w.billingWebhook.execute("{}", "good", "c")).isEqualTo(HandleBillingWebhook.Outcome.IGNORED);
        assertCode(ErrorCode.UNAUTHENTICATED, () -> w.billingWebhook.execute("{}", "forged", "c"));
    }

    @Test
    void settingsClampAndFailLoudlyWhenIncomplete() {
        assertThat(w.complaintSettings.pageSize(null)).isEqualTo(20);
        assertThat(w.complaintSettings.pageSize(500)).isEqualTo(50);
        assertThat(w.complaintSettings.pageSize(0)).isEqualTo(1);
        var partial = new Settings.Complaints(Map.of(Priority.LOW, Duration.ofDays(1)), Duration.ofDays(1), 10, 20);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> partial.slaFor(Priority.URGENT))
                .hasMessageContaining("No SLA configured");
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> new Settings.Quotas(Map.of()).limitFor(Entitlement.FREE))
                .hasMessageContaining("No quota configured");
    }

    @Test
    void rolesGateOpsActions() {
        var citizen = new Caller(w.citizen().userId(), Set.of(Role.CITIZEN), "c");
        assertCode(ErrorCode.FORBIDDEN, () -> citizen.require(Role.OPS_AGENT));
        new Caller(citizen.userId(), Set.of(Role.OPS_AGENT), "c").require(Role.OPS_AGENT);
        new Caller(citizen.userId(), Set.of(Role.ADMIN), "c").require(Role.OPS_AGENT);
    }
}
