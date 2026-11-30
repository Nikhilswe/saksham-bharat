package in.sakshambharat.worker;

import in.sakshambharat.adapters.aws.SqsQueues;
import in.sakshambharat.adapters.messaging.EventCodec;
import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.platform.concurrent.ManagedService;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;

/**
 * Consumes one queue with a fixed number of concurrent loops (the configured concurrency), each on
 * its own virtual thread. A fixed loop count bounds in-flight work, giving natural back-pressure.
 * <ul>
 *   <li>success → the message is deleted;
 *   <li>failure → it becomes visible again after an exponential backoff;
 *   <li>after the queue's max receive count, SQS moves it to the dead-letter queue for ops.
 * </ul>
 */
public final class QueueConsumer implements ManagedService {
    private static final Logger log = LoggerFactory.getLogger(QueueConsumer.class);
    private static final Duration MAX_BACKOFF = Duration.ofMinutes(15);

    private final DomainEvent.Topic topic;
    private final SqsQueues queues;
    private final EventCodec codec;
    private final Consumer<DomainEvent> handler;
    private final int concurrency;
    private final Duration grace;
    private final MeterRegistry metrics;
    private final List<Thread> loops = new ArrayList<>();
    private volatile boolean running;

    public QueueConsumer(DomainEvent.Topic topic, SqsQueues queues, EventCodec codec, Consumer<DomainEvent> handler,
            int concurrency, Duration grace, MeterRegistry metrics) {
        this.metrics = metrics;
        this.topic = topic;
        this.queues = queues;
        this.codec = codec;
        this.handler = handler;
        this.concurrency = concurrency;
        this.grace = grace;
    }

    @Override
    public String name() {
        return "consumer-" + topic.name().toLowerCase(java.util.Locale.ROOT);
    }

    @Override
    public void start() {
        running = true;
        for (int i = 0; i < concurrency; i++) {
            loops.add(Thread.ofVirtual().name(name() + "-" + i).start(this::loop));
        }
    }

    private void loop() {
        while (running) {
            try {
                for (var message : queues.receive(topic, 1)) handle(message);
            } catch (RuntimeException e) {
                log.warn("{}: receive failed, pausing", name(), e);
                sleep(Duration.ofSeconds(2));
            }
        }
    }

    void handle(SqsQueues.Received message) {
        MDC.put("correlationId", UUID.randomUUID().toString());
        var started = System.nanoTime();
        var outcome = "success";
        try {
            handler.accept(codec.decode(message.body()));
            queues.delete(topic, message.receiptHandle());
        } catch (IllegalArgumentException malformed) {
            // A message we can't parse will never succeed: remove it and alert via logs.
            outcome = "malformed";
            log.error("{}: dropping malformed message", name(), malformed);
            queues.delete(topic, message.receiptHandle());
        } catch (RuntimeException e) {
            outcome = "retry";
            var backoff = backoff(message.receiveCount());
            log.warn("{}: attempt {} failed; retrying in {}", name(), message.receiveCount(), backoff, e);
            queues.retryAfter(topic, message.receiptHandle(), backoff);
        } finally {
            Timer.builder("saksham.queue.message").tags("queue", topic.name().toLowerCase(java.util.Locale.ROOT),
                    "outcome", outcome).publishPercentileHistogram().register(metrics)
                    .record(System.nanoTime() - started, TimeUnit.NANOSECONDS);
            MDC.remove("correlationId");
        }
    }

    /** 10 s, 20 s, 40 s, … capped at 15 minutes. */
    static Duration backoff(int receiveCount) {
        var seconds = 10L << Math.min(Math.max(0, receiveCount - 1), 10);
        return Duration.ofSeconds(Math.min(seconds, MAX_BACKOFF.toSeconds()));
    }

    @Override
    public void stop() {
        running = false; // loops finish their current message, then exit after the long poll
        for (var t : loops) {
            try {
                t.join(grace.toMillis());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    private static void sleep(Duration d) {
        try {
            Thread.sleep(d);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
