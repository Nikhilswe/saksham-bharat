package in.sakshambharat.platform.concurrent;

import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Thread pools used by the backend (ADR 0024):
 * <ul>
 *   <li>virtual threads for I/O-bound fan-out (provider calls, parallel pipeline stages);
 *   <li>a small scheduled pool of platform threads for periodic jobs.
 * </ul>
 * Back-pressure for queue consumers comes from a fixed number of consumer loops, not pool size.
 */
public final class Executors {
    private Executors() {}

    public static ExecutorService virtualThreads(String prefix) {
        return java.util.concurrent.Executors.newThreadPerTaskExecutor(Thread.ofVirtual().name(prefix + "-", 0).factory());
    }

    public static ScheduledExecutorService scheduled(String prefix, int threads) {
        return java.util.concurrent.Executors.newScheduledThreadPool(threads,
                Thread.ofPlatform().name(prefix + "-", 0).daemon(false).factory());
    }

    /** Orderly shutdown: stop taking work, wait up to {@code grace}, then interrupt. */
    public static void shutdown(ExecutorService executor, Duration grace) {
        executor.shutdown();
        try {
            if (!executor.awaitTermination(grace.toMillis(), TimeUnit.MILLISECONDS)) executor.shutdownNow();
        } catch (InterruptedException e) {
            executor.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }
}
