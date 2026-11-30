package in.sakshambharat.adapters.metrics;

import in.sakshambharat.application.shared.Metrics;
import io.micrometer.core.instrument.DistributionSummary;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.time.Duration;

/**
 * The {@link Metrics} port on Micrometer. Timers publish histograms, so dashboards and alarms
 * can use percentiles (e.g. draft-ready p95 &lt; 60 s, backend brief §6).
 */
public final class MicrometerMetrics implements Metrics {
    private final MeterRegistry registry;

    public MicrometerMetrics(MeterRegistry registry) {
        this.registry = registry;
    }

    @Override
    public void count(String name, String... tags) {
        registry.counter(name, tags).increment();
    }

    @Override
    public void time(String name, Duration duration, String... tags) {
        Timer.builder(name).tags(tags).publishPercentileHistogram().register(registry).record(duration);
    }

    @Override
    public void observe(String name, double value, String... tags) {
        DistributionSummary.builder(name).tags(tags).publishPercentileHistogram().register(registry).record(value);
    }
}
