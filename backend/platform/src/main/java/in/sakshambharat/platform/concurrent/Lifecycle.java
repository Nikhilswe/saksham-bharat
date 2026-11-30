package in.sakshambharat.platform.concurrent;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Starts every bound {@link ManagedService} and stops them in reverse order on shutdown
 * (SIGTERM from ECS or Docker), so in-flight requests and messages finish cleanly.
 */
@Singleton
public final class Lifecycle {
    private static final Logger log = LoggerFactory.getLogger(Lifecycle.class);

    private final Set<ManagedService> services;
    private final Deque<ManagedService> started = new ArrayDeque<>();
    private final CountDownLatch stopped = new CountDownLatch(1);

    @Inject
    Lifecycle(Set<ManagedService> services) {
        this.services = services;
    }

    public synchronized void start() {
        for (var service : services) {
            log.info("starting {}", service.name());
            service.start();
            started.push(service);
        }
        Runtime.getRuntime().addShutdownHook(Thread.ofPlatform().name("shutdown").unstarted(this::stop));
        log.info("{} services started", started.size());
    }

    public synchronized void stop() {
        while (!started.isEmpty()) {
            var service = started.pop();
            try {
                log.info("stopping {}", service.name());
                service.stop();
            } catch (RuntimeException e) {
                log.error("error stopping {}", service.name(), e);
            }
        }
        stopped.countDown();
    }

    /** Blocks the main thread until shutdown. */
    public void awaitShutdown() throws InterruptedException {
        stopped.await();
    }
}
