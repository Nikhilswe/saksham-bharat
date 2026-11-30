package in.sakshambharat.domain.port;

import java.util.List;

/**
 * Identifies what a photo or video frame shows (a pothole, garbage, a broken streetlight) with a
 * specialised vision model, so images never go to the LLM (ADR 0026). Returns the provider's own
 * labels; the pipeline maps them to complaint categories from configuration.
 */
public interface IssueDetector {
    /** {@code confidence} in [0, 1]. */
    record Label(String name, double confidence) {}

    String name();

    List<Label> detect(byte[] image);
}
