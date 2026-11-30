package in.sakshambharat.domain.port;

import java.util.List;

/**
 * Screens citizen photos and video frames for unsafe content (nudity, violence, …) before any
 * other stage sees them. A specialised moderation model, not the LLM (ADR 0026).
 */
public interface ImageModerator {
    /** {@code labels}: what was found, empty when the image is safe. */
    record Verdict(boolean safe, List<String> labels) {
        public Verdict {
            labels = List.copyOf(labels);
        }
    }

    String name();

    Verdict moderate(byte[] image);
}
