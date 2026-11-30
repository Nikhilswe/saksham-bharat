package in.sakshambharat.platform.resilience;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;
import in.sakshambharat.platform.config.AppConfig;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import io.github.resilience4j.core.IntervalFunction;
import io.github.resilience4j.retry.RetryConfig;
import io.github.resilience4j.retry.RetryRegistry;
import java.util.function.Supplier;

/**
 * Wraps external calls in retry (exponential backoff with jitter) and a circuit breaker, one per
 * dependency name (backend brief §3). Timeouts are set on each client (HTTP/SDK), so a hung
 * call fails instead of holding a thread. Settings come from {@code saksham.resilience}.
 *
 * <p>Domain errors (e.g. validation, 4xx-style failures) are not retried and don't trip the breaker.
 */
@Singleton
public final class Resilience {
    private final RetryRegistry retries;
    private final CircuitBreakerRegistry breakers;

    @Inject
    public Resilience(AppConfig config) {
        var r = config.resilience();
        this.retries = RetryRegistry.of(RetryConfig.custom()
                .maxAttempts(r.maxAttempts())
                .intervalFunction(IntervalFunction.ofExponentialRandomBackoff(r.initialBackoff(), 2.0, 0.5))
                .ignoreExceptions(DomainException.class)
                .build());
        this.breakers = CircuitBreakerRegistry.of(CircuitBreakerConfig.custom()
                .failureRateThreshold(r.failureRatePercent())
                .slidingWindowSize(r.slidingWindowSize())
                .waitDurationInOpenState(r.openFor())
                .ignoreExceptions(DomainException.class)
                .build());
    }

    public <T> T call(String dependency, Supplier<T> call) {
        var breaker = breakers.circuitBreaker(dependency);
        var retry = retries.retry(dependency);
        try {
            return retry.executeSupplier(breaker.decorateSupplier(call));
        } catch (CallNotPermittedException e) {
            throw DomainException.of(ErrorCode.UPSTREAM_UNAVAILABLE, dependency + " is temporarily unavailable");
        }
    }

    public void run(String dependency, Runnable call) {
        call(dependency, () -> {
            call.run();
            return null;
        });
    }

    /** True while the dependency's circuit is open; lets callers pick a fallback without trying. */
    public boolean isOpen(String dependency) {
        return breakers.circuitBreaker(dependency).getState() == io.github.resilience4j.circuitbreaker.CircuitBreaker.State.OPEN;
    }
}
