package in.sakshambharat.adapters.aws;

import in.sakshambharat.platform.config.AppConfig;
import java.net.URI;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.CORSRule;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.sqs.SqsClient;
import software.amazon.awssdk.services.sqs.model.QueueAttributeName;

/**
 * Test environment only ({@code queues.provisionLocalResources}): creates the bucket and
 * queues (each with a DLQ) on the emulators at startup. In AWS, CDK creates them (B8).
 * Idempotent, so every container start can run it.
 */
public final class LocalResourceProvisioner {
    private static final Logger log = LoggerFactory.getLogger(LocalResourceProvisioner.class);
    private static final int MAX_RECEIVES_BEFORE_DLQ = 5;

    private final S3Client s3;
    private final SqsClient sqs;
    private final AppConfig config;

    @com.google.inject.Inject
    public LocalResourceProvisioner(S3Client s3, SqsClient sqs, AppConfig config) {
        this.s3 = s3;
        this.sqs = sqs;
        this.config = config;
    }

    /** No-op unless {@code queues.provisionLocalResources} is on (test environment). */
    public void provisionIfConfigured() {
        if (config.queues().provisionLocalResources()) provision();
    }

    public void provision() {
        ensureBucket(config.media().bucket());
        config.auditExport().bucket().ifPresent(this::ensureBucket);
        for (var url : new String[] {config.queues().pipeline(), config.queues().filing(), config.queues().notifications()}) {
            ensureQueueWithDlq(queueName(url));
        }
        log.info("local AWS resources ready");
    }

    private void ensureBucket(String bucket) {
        try {
            s3.headBucket(b -> b.bucket(bucket));
        } catch (NoSuchBucketException e) {
            s3.createBucket(b -> b.bucket(bucket));
            log.info("created bucket {}", bucket);
        }
        // The phone uploads parts directly and needs each part's ETag back.
        s3.putBucketCors(b -> b.bucket(bucket).corsConfiguration(c -> c.corsRules(CORSRule.builder()
                .allowedMethods("PUT", "GET", "HEAD").allowedOrigins("*").allowedHeaders("*").exposeHeaders("ETag")
                .build())));
    }

    private void ensureQueueWithDlq(String name) {
        var dlqUrl = sqs.createQueue(b -> b.queueName(name + "-dlq")).queueUrl();
        var dlqArn = sqs.getQueueAttributes(b -> b.queueUrl(dlqUrl).attributeNames(QueueAttributeName.QUEUE_ARN))
                .attributes().get(QueueAttributeName.QUEUE_ARN);
        var redrive = "{\"deadLetterTargetArn\":\"" + dlqArn + "\",\"maxReceiveCount\":\"" + MAX_RECEIVES_BEFORE_DLQ + "\"}";
        sqs.createQueue(b -> b.queueName(name).attributes(Map.of(QueueAttributeName.REDRIVE_POLICY, redrive)));
    }

    private static String queueName(String url) {
        var path = URI.create(url).getPath();
        return path.substring(path.lastIndexOf('/') + 1);
    }
}
