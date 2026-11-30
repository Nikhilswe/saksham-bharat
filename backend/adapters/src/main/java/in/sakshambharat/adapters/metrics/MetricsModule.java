package in.sakshambharat.adapters.metrics;

import com.google.inject.AbstractModule;
import com.google.inject.Provides;
import com.google.inject.Singleton;
import com.google.inject.multibindings.Multibinder;
import com.google.inject.multibindings.ProvidesIntoSet;
import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.platform.concurrent.ManagedService;
import in.sakshambharat.platform.config.AppConfig;
import io.micrometer.cloudwatch2.CloudWatchConfig;
import io.micrometer.cloudwatch2.CloudWatchMeterRegistry;
import io.micrometer.core.instrument.Clock;
import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.config.MeterFilter;
import io.micrometer.core.instrument.distribution.DistributionStatisticConfig;
import io.micrometer.core.instrument.binder.jvm.JvmGcMetrics;
import io.micrometer.core.instrument.binder.jvm.JvmMemoryMetrics;
import io.micrometer.core.instrument.binder.jvm.JvmThreadMetrics;
import io.micrometer.core.instrument.binder.system.ProcessorMetrics;
import io.micrometer.prometheusmetrics.PrometheusConfig;
import io.micrometer.prometheusmetrics.PrometheusMeterRegistry;
import java.time.Duration;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.cloudwatch.CloudWatchAsyncClient;

/**
 * Metrics wiring (ADR 0025): one {@link MeterRegistry} per process, tagged with environment and
 * service, plus JVM and CPU metrics. Prometheus in test, CloudWatch in beta/prod.
 */
public final class MetricsModule extends AbstractModule {
    private final AppConfig config;
    private final String service;

    /** {@code service}: api | worker, added as a tag to every metric. */
    public MetricsModule(AppConfig config, String service) {
        this.config = config;
        this.service = service;
    }

    @Override
    protected void configure() {
        Multibinder.newSetBinder(binder(), ManagedService.class);
    }

    @Provides @Singleton
    MeterRegistry registry() {
        var m = config.metrics();
        MeterRegistry registry = switch (m.registry()) {
            case "prometheus" -> new PrometheusMeterRegistry(PrometheusConfig.DEFAULT);
            case "cloudwatch" -> new CloudWatchMeterRegistry(cloudWatchConfig(m.namespace(), m.step()), Clock.SYSTEM,
                    CloudWatchAsyncClient.builder().region(Region.of(config.aws().region())).build());
            default -> throw new IllegalStateException("Unknown metrics registry " + m.registry());
        };
        registry.config().commonTags("env", config.env().name().toLowerCase(java.util.Locale.ROOT), "service", service);
        if (registry instanceof CloudWatchMeterRegistry) registry.config().meterFilter(CLOUDWATCH_PERCENTILES);
        new JvmMemoryMetrics().bindTo(registry);
        new JvmGcMetrics().bindTo(registry);
        new JvmThreadMetrics().bindTo(registry);
        new ProcessorMetrics().bindTo(registry);
        return registry;
    }

    /**
     * CloudWatch can't aggregate histogram buckets, so Saksham timers publish p95 and p99 instead
     * (as {@code <name>.percentile} with a {@code phi} dimension), which the SLO alarms use.
     */
    public static final MeterFilter CLOUDWATCH_PERCENTILES = new MeterFilter() {
        @Override
        public DistributionStatisticConfig configure(Meter.Id id, DistributionStatisticConfig config) {
            if (id.getType() != Meter.Type.TIMER || !id.getName().startsWith("saksham.")) return config;
            return DistributionStatisticConfig.builder().percentilesHistogram(false).percentiles(0.95, 0.99).build()
                    .merge(config);
        }
    };

    @Provides @Singleton
    Metrics metrics(MeterRegistry registry) {
        return new MicrometerMetrics(registry);
    }

    /** The scrape endpoint exists only with the Prometheus registry. */
    @ProvidesIntoSet @Singleton
    ManagedService prometheusEndpoint(MeterRegistry registry) {
        if (registry instanceof PrometheusMeterRegistry prometheus) {
            return new PrometheusEndpoint(prometheus, config.metrics().prometheusPort());
        }
        return new ManagedService() {
            @Override public String name() { return "metrics-push"; }
            @Override public void start() {}
            @Override public void stop() { registry.close(); } // flushes the last CloudWatch batch
        };
    }

    private static CloudWatchConfig cloudWatchConfig(String namespace, Duration step) {
        return new CloudWatchConfig() {
            @Override public String get(String key) { return null; }
            @Override public String namespace() { return namespace; }
            @Override public Duration step() { return step; }
        };
    }
}
