package in.sakshambharat.application.billing;

import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.port.BillingRepository;
import in.sakshambharat.domain.port.ComplaintRepository;
import in.sakshambharat.domain.shared.Ids.UserId;
import jakarta.inject.Inject;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/** A citizen's plan and usage, and the plans on offer (ADR 0020). */
public final class Subscriptions {
    /** What the citizen has now. */
    public record Subscription(Entitlement plan, Optional<Instant> validUntil, int monthlyComplaints,
            int usedThisMonth) {}

    public record Offer(Entitlement plan, int monthlyComplaints, long priceInr, int periodDays) {}

    public record View(Subscription current, List<Offer> offers) {}

    private final BillingRepository billing;
    private final ComplaintRepository complaints;
    private final Settings.Quotas quotas;
    private final Settings.Plans plans;
    private final Clock clock;

    @Inject
    public Subscriptions(BillingRepository billing, ComplaintRepository complaints, Settings.Quotas quotas,
            Settings.Plans plans, Clock clock) {
        this.billing = billing;
        this.complaints = complaints;
        this.quotas = quotas;
        this.plans = plans;
        this.clock = clock;
    }

    /** Quotas reset on the first of each calendar month (UTC). */
    public static Instant monthStart(Instant now) {
        return ZonedDateTime.ofInstant(now, ZoneOffset.UTC).withDayOfMonth(1).toLocalDate()
                .atStartOfDay(ZoneOffset.UTC).toInstant();
    }

    public Subscription current(UserId user) {
        var plan = billing.entitlementOf(user);
        var used = complaints.countCreatedSince(user, monthStart(clock.instant()));
        return new Subscription(plan, plan == Entitlement.FREE ? Optional.empty() : billing.validUntil(user),
                quotas.limitFor(plan), used);
    }

    public View view(UserId user) {
        var offers = Arrays.stream(Entitlement.values())
                .map(p -> new Offer(p, quotas.limitFor(p), plans.priceInr(p), (int) plans.period().toDays())).toList();
        return new View(current(user), offers);
    }
}
