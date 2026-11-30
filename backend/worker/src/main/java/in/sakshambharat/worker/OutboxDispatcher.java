package in.sakshambharat.worker;

import com.google.inject.Inject;
import com.google.inject.Singleton;
import in.sakshambharat.adapters.aws.SqsQueues;
import in.sakshambharat.adapters.postgres.PgOutbox;
import in.sakshambharat.domain.port.Transactions;
import in.sakshambharat.platform.concurrent.Executors;
import in.sakshambharat.platform.concurrent.ManagedService;
import in.sakshambharat.platform.config.AppConfig;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.ArrayList;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Publishes committed outbox events to their queues (ADR 0024). Delivery is at least once: if the
 * process dies after sending but before marking, the event is sent again, which is safe because
 * every consumer is idempotent. Several workers can run it at once ({@code skip locked}).
 */
@Singleton
public final class OutboxDispatcher implements ManagedService {
    private static final Logger log = LoggerFactory.getLogger(OutboxDispatcher.class);

    private final PgOutbox outbox;
    private final SqsQueues queues;
    private final Transactions tx;
    private final AppConfig config;
    private final Counter published;
    /** Last observed backlog; read by the gauges, refreshed on every tick (no DB call from a gauge). */
    private final AtomicLong backlog = new AtomicLong();
    private final AtomicLong oldestAgeSeconds = new AtomicLong();
    private ScheduledExecutorService scheduler;

    @Inject
    OutboxDispatcher(PgOutbox outbox, SqsQueues queues, Transactions tx, AppConfig config, MeterRegistry metrics) {
        this.outbox = outbox;
        this.queues = queues;
        this.tx = tx;
        this.config = config;
        this.published = metrics.counter("saksham.outbox.published");
        // Alarm on age: a growing backlog means drafting, filing or pushes are stuck.
        metrics.gauge("saksham.outbox.backlog", backlog);
        metrics.gauge("saksham.outbox.oldest_age_seconds", oldestAgeSeconds);
    }

    @Override
    public String name() {
        return "outbox-dispatcher";
    }

    @Override
    public void start() {
        scheduler = Executors.scheduled("outbox", 1);
        var every = config.outbox().every().toMillis();
        scheduler.scheduleWithFixedDelay(this::dispatchSafely, 0, every, TimeUnit.MILLISECONDS);
    }

    /** Sends one batch; returns how many events were published. */
    public int dispatch() {
        return tx.inTransaction(() -> {
            var sent = new ArrayList<Long>();
            for (var message : outbox.lockUnpublished(config.outbox().batchSize())) {
                queues.send(message.topic(), message.payload());
                sent.add(message.id());
            }
            outbox.markPublished(sent);
            return sent.size();
        });
    }

    private void dispatchSafely() {
        try {
            var n = dispatch();
            published.increment(n);
            var current = outbox.backlog();
            backlog.set(current.count());
            oldestAgeSeconds.set(current.oldestAgeSeconds());
            if (n > 0) log.debug("published {} events", n);
        } catch (RuntimeException e) {
            // Nothing was marked published; the same events go out on the next tick.
            log.warn("outbox dispatch failed; retrying next tick", e);
        }
    }

    @Override
    public void stop() {
        if (scheduler != null) Executors.shutdown(scheduler, config.shutdownGrace());
    }
}
