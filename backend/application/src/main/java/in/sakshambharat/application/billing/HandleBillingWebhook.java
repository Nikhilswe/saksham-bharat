package in.sakshambharat.application.billing;

import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.port.BillingProvider;
import in.sakshambharat.domain.port.BillingRepository;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.domain.shared.Ids.UserId;
import jakarta.inject.Inject;
import java.util.Map;

/**
 * Applies a payment-provider webhook (ADR 0020): verify the signature, process each event once,
 * and update the entitlement that feature gates read.
 */
public final class HandleBillingWebhook {
    public enum Outcome { APPLIED, DUPLICATE, IGNORED }

    private final BillingProvider provider;
    private final BillingRepository billing;
    private final Transactions tx;
    private final Auditor auditor;

    @Inject
    public HandleBillingWebhook(BillingProvider provider, BillingRepository billing, Transactions tx, Auditor auditor) {
        this.provider = provider;
        this.billing = billing;
        this.tx = tx;
        this.auditor = auditor;
    }

    public Outcome execute(String body, String signature, String correlationId) {
        var event = provider.parseWebhook(body, signature);
        if (event.isEmpty()) return Outcome.IGNORED;
        var e = event.get();
        return tx.inTransaction(() -> {
            if (!billing.markEventProcessed(e.eventId())) return Outcome.DUPLICATE;
            var user = UserId.of(e.userId());
            var plan = e.active() ? e.plan() : Entitlement.FREE;
            billing.setEntitlement(user, plan, e.validUntil());
            auditor.bySystem("billing.entitlement_changed", "user", user,
                    Map.of("plan", plan.wire(), "event", e.eventId()), correlationId);
            return Outcome.APPLIED;
        });
    }
}
