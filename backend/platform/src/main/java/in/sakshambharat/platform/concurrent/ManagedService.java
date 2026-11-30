package in.sakshambharat.platform.concurrent;

/** A long-running component (HTTP server, queue consumer, scheduled job) started and stopped by {@link Lifecycle}. */
public interface ManagedService {
    String name();

    void start();

    /** Stops accepting new work and waits for in-flight work, up to the configured grace period. */
    void stop();
}
