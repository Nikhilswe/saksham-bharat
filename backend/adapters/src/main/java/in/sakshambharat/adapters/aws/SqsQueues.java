package in.sakshambharat.adapters.aws;

import in.sakshambharat.domain.event.DomainEvent;
import in.sakshambharat.platform.config.AppConfig;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import software.amazon.awssdk.services.sqs.SqsClient;
import software.amazon.awssdk.services.sqs.model.MessageSystemAttributeName;

/** The three work queues (pipeline, filing, notifications), addressed by topic. */
public final class SqsQueues {
    /** A received message; {@code receiveCount} tells a consumer how many times it was tried. */
    public record Received(String body, String receiptHandle, int receiveCount) {}

    private final SqsClient sqs;
    private final Map<DomainEvent.Topic, String> urls;
    private final AppConfig.Queues config;

    public SqsQueues(SqsClient sqs, AppConfig.Queues config) {
        this.sqs = sqs;
        this.config = config;
        this.urls = Map.of(
                DomainEvent.Topic.PIPELINE, config.pipeline(),
                DomainEvent.Topic.FILING, config.filing(),
                DomainEvent.Topic.NOTIFICATIONS, config.notifications());
    }

    public void send(DomainEvent.Topic topic, String body) {
        sqs.sendMessage(b -> b.queueUrl(urls.get(topic)).messageBody(body));
    }

    /** Long-polls for up to {@code max} messages (blocks up to the configured wait time). */
    public List<Received> receive(DomainEvent.Topic topic, int max) {
        return sqs.receiveMessage(b -> b.queueUrl(urls.get(topic)).maxNumberOfMessages(Math.min(10, max))
                        .waitTimeSeconds((int) config.waitTime().toSeconds())
                        .visibilityTimeout((int) config.visibilityTimeout().toSeconds())
                        .messageSystemAttributeNames(MessageSystemAttributeName.APPROXIMATE_RECEIVE_COUNT))
                .messages().stream()
                .map(m -> new Received(m.body(), m.receiptHandle(), Integer.parseInt(m.attributes()
                        .getOrDefault(MessageSystemAttributeName.APPROXIMATE_RECEIVE_COUNT, "1"))))
                .toList();
    }

    public void delete(DomainEvent.Topic topic, String receiptHandle) {
        sqs.deleteMessage(b -> b.queueUrl(urls.get(topic)).receiptHandle(receiptHandle));
    }

    /** Makes a failed message visible again after {@code delay}, for backoff between retries. */
    public void retryAfter(DomainEvent.Topic topic, String receiptHandle, Duration delay) {
        sqs.changeMessageVisibility(b -> b.queueUrl(urls.get(topic)).receiptHandle(receiptHandle)
                .visibilityTimeout((int) Math.min(43_200, delay.toSeconds())));
    }

    public String urlOf(DomainEvent.Topic topic) {
        return urls.get(topic);
    }
}
