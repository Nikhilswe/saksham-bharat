package in.sakshambharat.application.pipeline;

import in.sakshambharat.application.shared.Metrics;
import in.sakshambharat.application.shared.Settings;
import in.sakshambharat.domain.port.ImageModerator;
import in.sakshambharat.domain.port.IssueDetector;
import in.sakshambharat.domain.port.LlmProvider.Sighting;
import in.sakshambharat.domain.shared.Ids.ComplaintId;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.ExecutorService;

/**
 * Photos and video frames, with specialised vision models instead of the LLM (ADR 0026):
 * <ol>
 *   <li>moderation: unsafe content stops the complaint before anything else sees it;
 *   <li>identification: the detector's labels are mapped to complaint categories through the
 *       {@code ai.vision.labels} table, keeping those above the confidence threshold.
 * </ol>
 * Every image is checked concurrently.
 */
public final class VisionStage {
    private final ImageModerator moderator;
    private final IssueDetector detector;
    private final Settings.Vision settings;
    private final AiCalls ai;
    private final Metrics metrics;
    private final ExecutorService io;

    @Inject
    public VisionStage(ImageModerator moderator, IssueDetector detector, Settings.Vision settings, AiCalls ai,
            Metrics metrics, @Named("io") ExecutorService io) {
        this.moderator = moderator;
        this.detector = detector;
        this.settings = settings;
        this.ai = ai;
        this.metrics = metrics;
        this.io = io;
    }

    /** What made an image unsafe, if any image was. */
    public Optional<List<String>> unsafeContent(ComplaintId id, List<byte[]> images) {
        var verdicts = Async.all(io, images, image -> ai.run(
                new AiCalls.Call(id, "moderate", moderator.name(), Optional.empty(), Hashing.sha256(List.of(image))),
                () -> moderator.moderate(image),
                v -> v.safe() ? "safe" : "unsafe: " + String.join(", ", v.labels()), v -> moderator.name()));
        var unsafe = verdicts.stream().filter(v -> !v.safe()).flatMap(v -> v.labels().stream()).distinct().toList();
        if (verdicts.stream().allMatch(ImageModerator.Verdict::safe)) return Optional.empty();
        metrics.count("saksham.ai.moderation.blocked", "provider", moderator.name());
        return Optional.of(unsafe);
    }

    /** The civic issues seen across all images, most confident first, at most one per label. */
    public List<Sighting> identify(ComplaintId id, List<byte[]> images) {
        var perImage = Async.all(io, images, image -> ai.run(
                new AiCalls.Call(id, "identify", detector.name(), Optional.empty(), Hashing.sha256(List.of(image))),
                () -> detector.detect(image), labels -> labels.size() + " labels", labels -> detector.name()));
        var best = new LinkedHashMap<String, Sighting>();
        for (var labels : perImage) {
            for (var label : labels) {
                var key = label.name().toLowerCase(Locale.ROOT);
                var category = settings.labelCategories().get(key);
                if (category == null || label.confidence() < settings.minLabelConfidence()) continue;
                best.merge(key, new Sighting(label.name(), category, label.confidence()),
                        (a, b) -> a.confidence() >= b.confidence() ? a : b);
            }
        }
        var sightings = best.values().stream().sorted(Comparator.comparingDouble(Sighting::confidence).reversed())
                .limit(settings.maxSightings()).toList();
        metrics.observe("saksham.ai.vision.sightings", sightings.size(), "provider", detector.name());
        return sightings;
    }
}
