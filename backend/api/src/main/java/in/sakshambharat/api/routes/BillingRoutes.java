package in.sakshambharat.api.routes;

import static in.sakshambharat.api.dto.Requests.required;

import in.sakshambharat.api.dto.Requests;
import in.sakshambharat.api.dto.Responses;
import in.sakshambharat.api.http.Reply;
import in.sakshambharat.api.http.RouteGroup;
import in.sakshambharat.api.http.Router;
import in.sakshambharat.application.billing.BuyPlan;
import in.sakshambharat.application.billing.Subscriptions;
import jakarta.inject.Inject;

/** Plans and checkout (ADR 0020). Checkout is an authenticated write, so it needs an Idempotency-Key. */
public final class BillingRoutes implements RouteGroup {
    private final Subscriptions subscriptions;
    private final BuyPlan buyPlan;

    @Inject
    BillingRoutes(Subscriptions subscriptions, BuyPlan buyPlan) {
        this.subscriptions = subscriptions;
        this.buyPlan = buyPlan;
    }

    @Override
    public void register(Router r) {
        r.get("/v1/billing/plans", (ctx, caller) ->
                Reply.ok(Responses.PlansView.of(subscriptions.view(caller.userId()))));
        r.post("/v1/billing/checkout", (ctx, caller) -> {
            var body = r.body(ctx, Requests.Checkout.class);
            return Reply.ok(Responses.CheckoutResult.of(buyPlan.execute(caller, required(body.plan(), "plan"))));
        });
    }
}
