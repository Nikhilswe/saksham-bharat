package in.sakshambharat.application.shared;

import in.sakshambharat.domain.billing.Entitlement;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Priority;
import java.time.Duration;
import java.util.Map;

/**
 * Business settings the use cases need, bound from app config by the composition root.
 * Use cases never read config or hard-code these values.
 */
public final class Settings {
    private Settings() {}

    public record Complaints(Map<Priority, Duration> sla, Duration followUpEvery, int pageSize, int maxPageSize) {
        public Complaints {
            sla = Map.copyOf(sla);
        }

        public Duration slaFor(Priority priority) {
            var duration = sla.get(priority);
            if (duration == null) throw new IllegalStateException("No SLA configured for " + priority);
            return duration;
        }

        /** Clamps a client-requested page size to the configured bounds. */
        public int pageSize(Integer requested) {
            return requested == null ? pageSize : Math.max(1, Math.min(requested, maxPageSize));
        }
    }

    /** Upload sizing, and how long raw media is kept (ADR 0022). */
    public record Media(long partSizeBytes, Duration uploadUrlTtl, Duration retentionAfterClose,
            Duration abandonedAfter) {}

    /** Price per period by plan, in whole rupees (the free plan costs 0). */
    public record Plans(Map<Entitlement, Long> priceInr, Duration period) {
        public Plans {
            priceInr = Map.copyOf(priceInr);
        }

        public long priceInr(Entitlement plan) {
            if (plan == Entitlement.FREE) return 0;
            var price = priceInr.get(plan);
            if (price == null) throw new IllegalStateException("No price configured for " + plan);
            return price;
        }
    }

    /**
     * Cities Saksham routes by rules, with approximate bounds, so a report sent with only a GPS
     * point (the app doesn't reverse-geocode) still gets its city and rules-first routing.
     */
    public record Cities(java.util.List<City> cities) {
        public record City(String name, double south, double north, double west, double east) {
            boolean contains(in.sakshambharat.domain.shared.GeoPoint p) {
                return p.lat() >= south && p.lat() <= north && p.lng() >= west && p.lng() <= east;
            }
        }

        public Cities {
            cities = java.util.List.copyOf(cities);
        }

        public java.util.Optional<String> locate(in.sakshambharat.domain.shared.GeoPoint point) {
            return cities.stream().filter(c -> c.contains(point)).map(City::name).findFirst();
        }
    }

    public record Quotas(Map<Entitlement, Integer> monthlyComplaints) {
        public Quotas {
            monthlyComplaints = Map.copyOf(monthlyComplaints);
        }

        public int limitFor(Entitlement plan) {
            var limit = monthlyComplaints.get(plan);
            if (limit == null) throw new IllegalStateException("No quota configured for " + plan);
            return limit;
        }
    }

    public record Ai(String promptVersion, double lowConfidenceThreshold, int keyframes) {}

    /**
     * Image identification (ADR 0026): detector label (any case) → complaint category, the
     * minimum confidence to keep a label, and how many sightings the draft may use.
     */
    public record Vision(Map<String, Category> labelCategories, double minLabelConfidence, int maxSightings) {
        public Vision {
            var normalised = new java.util.HashMap<String, Category>();
            labelCategories.forEach((label, category) -> normalised.put(label.toLowerCase(java.util.Locale.ROOT), category));
            labelCategories = Map.copyOf(normalised);
        }
    }
}
