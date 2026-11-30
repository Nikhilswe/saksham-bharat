package in.sakshambharat.adapters.aws;

import in.sakshambharat.domain.port.MediaStorage;
import in.sakshambharat.platform.resilience.Resilience;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.CompletedMultipartUpload;
import software.amazon.awssdk.services.s3.model.ServerSideEncryption;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

/**
 * Media in S3 (SSE-KMS in AWS; ADR 0011, 0022). The phone uploads parts with pre-signed URLs,
 * so bytes never pass through our servers.
 */
public final class S3MediaStorage implements MediaStorage {
    private final S3Client s3;
    private final S3Presigner presigner;
    private final String bucket;
    private final boolean encrypt;
    private final Resilience resilience;

    public S3MediaStorage(S3Client s3, S3Presigner presigner, String bucket, boolean encrypt, Resilience resilience) {
        this.s3 = s3;
        this.presigner = presigner;
        this.bucket = bucket;
        this.encrypt = encrypt;
        this.resilience = resilience;
    }

    @Override
    public String startMultipart(String objectKey, String mimeType) {
        return resilience.call("s3", () -> s3.createMultipartUpload(b -> {
            b.bucket(bucket).key(objectKey).contentType(mimeType);
            if (encrypt) b.serverSideEncryption(ServerSideEncryption.AWS_KMS);
        }).uploadId());
    }

    /** Pre-signing is a local signature computation; no network call. */
    @Override
    public URI presignPart(String objectKey, String uploadId, int partNumber, Duration ttl) {
        return URI.create(presigner.presignUploadPart(r -> r.signatureDuration(ttl)
                .uploadPartRequest(p -> p.bucket(bucket).key(objectKey).uploadId(uploadId).partNumber(partNumber)))
                .url().toString());
    }

    @Override
    public void completeMultipart(String objectKey, String uploadId, List<MediaStorage.CompletedPart> parts) {
        // Fully qualified: inside this class, CompletedPart means the port's own record.
        var completed = parts.stream()
                .map(p -> software.amazon.awssdk.services.s3.model.CompletedPart.builder()
                        .partNumber(p.partNumber()).eTag(p.etag()).build())
                .toList();
        resilience.run("s3", () -> s3.completeMultipartUpload(b -> b.bucket(bucket).key(objectKey).uploadId(uploadId)
                .multipartUpload(CompletedMultipartUpload.builder().parts(completed).build())));
    }

    @Override
    public byte[] read(String objectKey) {
        return resilience.call("s3", () -> s3.getObjectAsBytes(b -> b.bucket(bucket).key(objectKey)).asByteArray());
    }

    @Override
    public void write(String objectKey, byte[] content, String mimeType) {
        resilience.run("s3", () -> s3.putObject(b -> {
            b.bucket(bucket).key(objectKey).contentType(mimeType);
            if (encrypt) b.serverSideEncryption(ServerSideEncryption.AWS_KMS);
        }, RequestBody.fromBytes(content)));
    }

    @Override
    public void delete(String objectKey) {
        // S3 treats deleting a missing key as success, so retries are safe.
        resilience.run("s3", () -> s3.deleteObject(b -> b.bucket(bucket).key(objectKey)));
    }
}
