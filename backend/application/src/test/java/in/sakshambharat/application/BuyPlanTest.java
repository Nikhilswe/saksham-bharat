package in.sakshambharat.application;

import static in.sakshambharat.application.TestWorld.DELHI;
import static in.sakshambharat.application.TestWorld.NOW;
import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.application.billing.BuyPlan;
import in.sakshambharat.application.complaint.CreateComplaint;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.domain.media.MediaKind;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** Plans and checkout with the approve-at-once mock (ADR 0020). */
class BuyPlanTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    @Test
    void showsThePlanUsageAndOffers() {
        var caller = w.citizen();
        w.createComplaint.execute(caller, new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.VIDEO)), DELHI, NOW));

        var view = w.subscriptions.view(caller.userId());
        assertThat(view.current().plan()).isEqualTo(Entitlement.FREE);
        assertThat(view.current().validUntil()).isEmpty();
        assertThat(view.current().usedThisMonth()).isEqualTo(1);
        assertThat(view.current().monthlyComplaints()).isEqualTo(3);
        assertThat(view.offers()).extracting(o -> o.plan() + ":" + o.priceInr())
                .containsExactly("FREE:0", "PLUS:49", "SOCIETY:499", "BUSINESS:1999");
        assertThat(view.offers()).allSatisfy(o -> assertThat(o.periodDays()).isEqualTo(30));
    }

    @Test
    void buyingApprovesAtOnceAndRaisesTheLimit() {
        var caller = w.citizen();
        var result = w.buyPlan.execute(caller, Entitlement.PLUS);

        assertThat(result).isInstanceOfSatisfying(BuyPlan.Result.Approved.class, approved -> {
            assertThat(approved.subscription().plan()).isEqualTo(Entitlement.PLUS);
            assertThat(approved.subscription().validUntil()).contains(NOW.plus(Duration.ofDays(30)));
            assertThat(approved.subscription().monthlyComplaints()).isEqualTo(50);
        });
        assertThat(w.scripted.checkouts).containsExactly("plus:49");
        assertThat(w.audit.actions()).contains("billing.purchased");
        assertThat(w.metrics.countOf("saksham.billing.checkout{plan=plus,outcome=approved}")).isEqualTo(1);
    }

    @Test
    void aPurchaseLiftsAQuotaThatWasReached() {
        var caller = w.citizen();
        for (int i = 0; i < 3; i++) {
            w.createComplaint.execute(caller, new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.VIDEO)), DELHI, NOW));
        }
        Errors.assertCode(ErrorCode.QUOTA_EXCEEDED, () -> w.createComplaint.execute(caller,
                new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.VIDEO)), DELHI, NOW)));
        w.buyPlan.execute(caller, Entitlement.PLUS);
        w.createComplaint.execute(caller, new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.VIDEO)), DELHI, NOW));
    }

    @Test
    void aProviderThatNeedsPaymentLeavesThePlanUnchanged() {
        var caller = w.citizen();
        w.scripted.paymentUrl = Optional.of(URI.create("https://pay.example/session/1"));
        var result = w.buyPlan.execute(caller, Entitlement.SOCIETY);
        assertThat(result).isEqualTo(new BuyPlan.Result.Pending(URI.create("https://pay.example/session/1")));
        assertThat(w.billing.entitlementOf(caller.userId())).isEqualTo(Entitlement.FREE);
    }

    @Test
    void theFreePlanCannotBeBought() {
        Errors.assertCode(ErrorCode.VALIDATION_FAILED, () -> w.buyPlan.execute(w.citizen(), Entitlement.FREE));
        assertThat(w.scripted.checkouts).isEmpty();
    }
}
