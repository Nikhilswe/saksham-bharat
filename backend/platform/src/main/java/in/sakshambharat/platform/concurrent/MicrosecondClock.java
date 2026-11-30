package in.sakshambharat.platform.concurrent;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

/**
 * UTC clock truncated to microseconds, the precision Postgres stores, so every instant the app
 * creates round-trips exactly (optimistic concurrency compares stored timestamps for equality).
 *
 * <p>Not {@code Clock.tick(…, 1µs)}: the JDK's tick clock computes {@code millis()} by dividing by
 * the tick in whole milliseconds, which is zero for sub-millisecond ticks and throws.
 */
public final class MicrosecondClock extends Clock {
    private final Clock base;

    public MicrosecondClock(Clock base) {
        this.base = base;
    }

    public static MicrosecondClock systemUtc() {
        return new MicrosecondClock(Clock.systemUTC());
    }

    @Override
    public Instant instant() {
        return base.instant().truncatedTo(ChronoUnit.MICROS);
    }

    @Override
    public long millis() {
        return base.millis();
    }

    @Override
    public ZoneId getZone() {
        return base.getZone();
    }

    @Override
    public Clock withZone(ZoneId zone) {
        return new MicrosecondClock(base.withZone(zone));
    }
}
