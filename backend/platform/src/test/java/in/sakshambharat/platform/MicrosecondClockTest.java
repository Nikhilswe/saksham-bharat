package in.sakshambharat.platform;

import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.platform.concurrent.MicrosecondClock;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class MicrosecondClockTest {
    private static final Instant NANOS = Instant.parse("2026-11-28T09:30:00.123456789Z");

    @Test
    void truncatesToMicrosecondsLikePostgres() {
        var clock = new MicrosecondClock(Clock.fixed(NANOS, ZoneOffset.UTC));
        assertThat(clock.instant()).isEqualTo(Instant.parse("2026-11-28T09:30:00.123456Z"));
    }

    @Test
    void millisWorks() {
        // Regression: Clock.tick(…, 1µs) threw ArithmeticException from millis().
        var clock = new MicrosecondClock(Clock.fixed(NANOS, ZoneOffset.UTC));
        assertThat(clock.millis()).isEqualTo(NANOS.toEpochMilli());
        assertThat(MicrosecondClock.systemUtc().millis()).isPositive();
    }

    @Test
    void keepsTheZone() {
        var clock = MicrosecondClock.systemUtc().withZone(ZoneId.of("Asia/Kolkata"));
        assertThat(clock.getZone()).isEqualTo(ZoneId.of("Asia/Kolkata"));
        assertThat(clock.instant().getNano() % 1_000).isZero();
    }
}
