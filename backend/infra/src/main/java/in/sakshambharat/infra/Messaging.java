package in.sakshambharat.infra;

import java.util.LinkedHashMap;
import java.util.Map;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.services.sqs.DeadLetterQueue;
import software.amazon.awscdk.services.sqs.Queue;
import software.amazon.awscdk.services.sqs.QueueEncryption;
import software.constructs.Construct;

/**
 * One SQS queue per worker topic, each with a dead-letter queue (ADR 0024). The worker's outbox
 * dispatcher publishes to them and its consumers read them.
 */
public final class Messaging extends Construct {
    /** Topic → queue, in a stable order. Names match the app's queue settings and env vars. */
    public final Map<String, Queue> queues = new LinkedHashMap<>();
    public final Map<String, Queue> deadLetters = new LinkedHashMap<>();

    public Messaging(Construct scope, String id, Deployment d) {
        super(scope, id);
        for (var topic : new String[] {"pipeline", "filing", "notifications"}) {
            var dlq = Queue.Builder.create(this, topic + "-dlq")
                    .encryption(QueueEncryption.SQS_MANAGED)
                    .enforceSsl(true)
                    .retentionPeriod(Duration.days(14))
                    .build();
            var queue = Queue.Builder.create(this, topic)
                    .encryption(QueueEncryption.SQS_MANAGED)
                    .enforceSsl(true)
                    .visibilityTimeout(Duration.seconds(d.queues().visibilityTimeoutSeconds()))
                    .retentionPeriod(Duration.days(4))
                    .deadLetterQueue(DeadLetterQueue.builder().queue(dlq).maxReceiveCount(d.queues().maxReceiveCount())
                            .build())
                    .build();
            queues.put(topic, queue);
            deadLetters.put(topic, dlq);
        }
    }
}
