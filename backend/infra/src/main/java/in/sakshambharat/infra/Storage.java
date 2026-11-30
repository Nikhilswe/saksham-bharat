package in.sakshambharat.infra;

import java.util.List;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.LifecycleRule;
import software.amazon.awscdk.services.s3.ObjectLockRetention;
import software.amazon.awscdk.services.s3.ObjectOwnership;
import software.constructs.Construct;

/**
 * S3 buckets (ADR 0015, 0022):
 * <ul>
 *   <li>media: citizens' videos, voice notes, photos and DPDP exports, uploaded directly from the
 *       app through pre-signed multipart URLs;
 *   <li>audit: the hash-chained audit export, write-once under S3 Object Lock;
 *   <li>access logs: server access logs for both buckets and the load balancer.
 * </ul>
 * All are private, TLS-only and encrypted, and are retained if the stack is deleted.
 */
public final class Storage extends Construct {
    public final Bucket media;
    public final Bucket audit;
    public final Bucket accessLogs;

    public Storage(Construct scope, String id, Deployment d) {
        super(scope, id);
        accessLogs = Bucket.Builder.create(this, "AccessLogs")
                .encryption(BucketEncryption.S3_MANAGED) // the load balancer can only write to SSE-S3 buckets
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .objectOwnership(ObjectOwnership.BUCKET_OWNER_PREFERRED)
                .enforceSsl(true)
                .lifecycleRules(List.of(LifecycleRule.builder()
                        .expiration(Duration.days(d.storage().accessLogRetentionDays())).build()))
                .removalPolicy(RemovalPolicy.RETAIN)
                .build();

        media = Bucket.Builder.create(this, "Media")
                .encryption(BucketEncryption.S3_MANAGED)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .enforceSsl(true)
                .serverAccessLogsBucket(accessLogs)
                .serverAccessLogsPrefix("media/")
                // Unversioned on purpose: a DPDP erasure must actually remove the object.
                .versioned(false)
                .lifecycleRules(List.of(LifecycleRule.builder()
                        .abortIncompleteMultipartUploadAfter(Duration.days(1)).build()))
                .removalPolicy(RemovalPolicy.RETAIN)
                .build();

        var lock = d.storage().auditLockMode().equals("COMPLIANCE")
                ? ObjectLockRetention.compliance(Duration.days(d.storage().auditRetentionDays()))
                : ObjectLockRetention.governance(Duration.days(d.storage().auditRetentionDays()));
        audit = Bucket.Builder.create(this, "Audit")
                .encryption(BucketEncryption.S3_MANAGED)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .enforceSsl(true)
                .serverAccessLogsBucket(accessLogs)
                .serverAccessLogsPrefix("audit/")
                .versioned(true) // required by Object Lock
                .objectLockEnabled(true)
                .objectLockDefaultRetention(lock)
                .removalPolicy(RemovalPolicy.RETAIN)
                .build();
    }
}
