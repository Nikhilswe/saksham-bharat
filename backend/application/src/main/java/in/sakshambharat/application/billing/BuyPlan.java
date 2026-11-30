package in.sakshambharat.application.billing;

import in.sakshambharat.application.shared.Auditor;
import in.sakshambharat.application.shared.Caller;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.port.BillingProvider;
import in.sakshambharat.domain.port.BillingRepository;
import in.sakshambharat.domain.port.Transactions;
import jakarta.inject.Inject;
import java.net.URI;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * Buys a plan (ADR 0020). With the mock provider the purchase is approved at once and the plan
 * starts immediately; a real provider returns a payment link, and its webhook later activates the
 * plan. The request is idempotent at the API (Idempotency-Key), so a retry never charges twice.
 */
public final class BuyPlan {
    /** The outcome the app shows. */
    public sealed interface Result {
        record Approved(Subscriptions.Subscription subscription) implements Result {}

        record Pending(URI paymentUrl) implements Result {}
    }

    private final BillingProvider provider;
    private final BillingRepository billing;
    private final Subscriptions subscriptions;
    private final Settings.Plans plans;
    private final Transactions tx;
    private final Auditor auditor;
    private final Metrics metrics;
    private final Clock clock;
    private final Supplier<UUID> ids;

    @Inject
    public BuyPlan(BillingProvider provider, BillingRepository billing, Subscriptions subscriptions,
            Settings.Plans plans, Transactions tx, Auditor auditor, Metrics metrics, Clock clock, Supplier<UUID> ids) {
        this.provider = provider;
        this.billing = billing;
        this.subscriptions = subscriptions;
        this.plans = plans;
        this.tx = tx;
        this.auditor = auditor;
        this.metrics = metrics;
        this.clock = clock;
        this.ids = ids;
    }

    public Result execute(Caller caller, Entitlement plan) {
        if (plan == Entitlement.FREE) {
            throw DomainException.validation(Map.of("plan", List.of("Choose a paid plan")));
        }
        var price = plans.priceInr(plan);
        var checkout = provider.checkout(caller.userId(), plan, price, "purchase-" + ids.get());
        return switch (checkout) {
            case BillingProvider.Checkout.Approved approved -> {
                var validUntil = clock.instant().plus(plans.period());
                tx.inTransaction(() -> {
                    billing.setEntitlement(caller.userId(), plan, validUntil);
                    return null;
                });
                auditor.byCaller(caller, "billing.purchased", "user", caller.userId(), Map.of(),
                        Map.of("plan", plan.wire(), "priceInr", price, "provider", provider.name(),
                                "paymentId", approved.paymentId()));
                metrics.count("saksham.billing.checkout", "plan", plan.wire(), "outcome", "approved");
                yield new Result.Approved(subscriptions.current(caller.userId()));
            }
            case BillingProvider.Checkout.Pending pending -> {
                metrics.count("saksham.billing.checkout", "plan", plan.wire(), "outcome", "pending");
                yield new Result.Pending(pending.paymentUrl());
            }
        };
    }
}
