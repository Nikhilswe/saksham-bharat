package in.sakshambharat.application.shared;

import java.time.Duration;

/**
 * Business and AI metrics, emitted by use cases without depending on a metrics library
 * (ADR 0025). Names use dots ({@code saksham.ai.call}); tags are alternating key/value pairs and
 * must have low cardinality (never IDs, phone numbers or free text).
 */
public interface Metrics {
    /** Increments a counter. */
    void count(String name, String... tags);

    /** Records how long something took. */
    void time(String name, Duration duration, String... tags);

    /** Records a value in a distribution (confidence, counts per item). */
    void observe(String name, double value, String... tags);

    /** For tests and tools that don't need metrics. */
    static Metrics noop() {
        return new Metrics() {
            @Override public void count(String name, String... tags) {}
            @Override public void time(String name, Duration duration, String... tags) {}
            @Override public void observe(String name, double value, String... tags) {}
        };
    }
}
