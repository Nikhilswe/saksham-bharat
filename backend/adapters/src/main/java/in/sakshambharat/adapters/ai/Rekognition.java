package in.sakshambharat.adapters.ai;

import in.sakshambharat.domain.port.ImageModerator;
import in.sakshambharat.domain.port.IssueDetector;
import in.sakshambharat.platform.resilience.Resilience;
import java.util.List;
import software.amazon.awssdk.core.SdkBytes;
import software.amazon.awssdk.services.rekognition.RekognitionClient;
import software.amazon.awssdk.services.rekognition.model.Image;

/**
 * Amazon Rekognition in ap-south-1 (ADR 0011, 0026): unsafe-content moderation and label
 * detection for citizen photos and video frames. Images are sent as bytes and are not stored by
 * Rekognition. Rekognition scores are percentages; the ports use fractions.
 */
public final class Rekognition implements ImageModerator, IssueDetector {
    private static final String NAME = "rekognition";

    private final RekognitionClient client;
    private final float moderationMinPercent;
    private final float labelMinPercent;
    private final int maxLabels;
    private final Resilience resilience;

    public Rekognition(RekognitionClient client, double moderationMinConfidence, double labelMinConfidence,
            int maxLabels, Resilience resilience) {
        this.client = client;
        this.moderationMinPercent = (float) (moderationMinConfidence * 100);
        this.labelMinPercent = (float) (labelMinConfidence * 100);
        this.maxLabels = maxLabels;
        this.resilience = resilience;
    }

    @Override
    public String name() {
        return NAME;
    }

    @Override
    public Verdict moderate(byte[] image) {
        var response = resilience.call(NAME, () -> client.detectModerationLabels(b -> b.image(image(image))
                .minConfidence(moderationMinPercent)));
        var labels = response.moderationLabels().stream().map(l -> l.name()).distinct().toList();
        return new Verdict(labels.isEmpty(), labels);
    }

    @Override
    public List<Label> detect(byte[] image) {
        var response = resilience.call(NAME, () -> client.detectLabels(b -> b.image(image(image))
                .maxLabels(maxLabels).minConfidence(labelMinPercent)));
        return response.labels().stream().map(l -> new Label(l.name(), l.confidence() / 100.0)).toList();
    }

    private static Image image(byte[] bytes) {
        return Image.builder().bytes(SdkBytes.fromByteArray(bytes)).build();
    }
}
