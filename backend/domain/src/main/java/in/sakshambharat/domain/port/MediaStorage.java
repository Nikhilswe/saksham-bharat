package in.sakshambharat.domain.port;

import java.net.URI;
import java.time.Duration;
import java.util.List;

/** Object storage for citizen media (S3 in beta/prod, an S3-compatible emulator in test). */
public interface MediaStorage {
    record CompletedPart(int partNumber, String etag) {}

    /** Starts a multipart upload and returns its upload ID. */
    String startMultipart(String objectKey, String mimeType);

    URI presignPart(String objectKey, String uploadId, int partNumber, Duration ttl);

    void completeMultipart(String objectKey, String uploadId, List<CompletedPart> parts);

    byte[] read(String objectKey);

    void write(String objectKey, byte[] content, String mimeType);

    /** Deletes an object; deleting one that is already gone succeeds. */
    void delete(String objectKey);
}
