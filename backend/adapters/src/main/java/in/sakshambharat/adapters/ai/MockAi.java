package in.sakshambharat.adapters.ai;

import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Priority;
import in.sakshambharat.domain.port.ImageModerator;
import in.sakshambharat.domain.port.IssueDetector;
import in.sakshambharat.domain.port.LlmProvider;
import in.sakshambharat.domain.port.SpeechProvider;
import in.sakshambharat.domain.port.TranslationProvider;
import in.sakshambharat.domain.shared.LanguageCode;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Deterministic AI providers for the test environment and CI: no network, no cost, stable
 * output, so the full citizen flow can be exercised end to end (ADR 0017, 0018).
 */
public final class MockAi {
    private MockAi() {}

    /** Hindi sample about a broken streetlight; the hint, if any, picks the language. */
    public static final class Speech implements SpeechProvider {
        @Override
        public String name() {
            return "mock-speech";
        }

        @Override
        public Transcription transcribe(byte[] wav, Optional<LanguageCode> hint) {
            var language = hint.orElse(LanguageCode.HI);
            var text = language == LanguageCode.EN ? "The streetlight near our lane has not worked for three days."
                    : "हमारी गली के पास की स्ट्रीटलाइट तीन दिन से खराब है।";
            return new Transcription(language, text, java.util.OptionalDouble.of(0.92), "mock-stt-1");
        }
    }

    public static final class Translation implements TranslationProvider {
        @Override
        public String name() {
            return "mock-translation";
        }

        @Override
        public String toEnglish(String text, LanguageCode from) {
            return "The streetlight near our lane has not worked for three days.";
        }
    }

    /**
     * Picks a category from keywords in the transcript; enough to make routing meaningful in tests.
     * Matches whole words in a fixed priority order, so "streetlight" never matches "tree" and the
     * result is deterministic.
     */
    public static final class Llm implements LlmProvider {
        private static final List<Map.Entry<String, Category>> KEYWORDS = List.of(
                Map.entry("streetlight", Category.STREETLIGHT), Map.entry("light", Category.STREETLIGHT),
                Map.entry("water", Category.WATER_SUPPLY), Map.entry("garbage", Category.GARBAGE),
                Map.entry("pothole", Category.ROADS), Map.entry("road", Category.ROADS),
                Map.entry("drain", Category.SEWAGE_DRAINAGE), Map.entry("tree", Category.PARKS_TREES),
                Map.entry("noise", Category.NOISE));

        @Override
        public String name() {
            return "mock-llm";
        }

        @Override
        public DraftSuggestion draft(DraftInput input) {
            var words = java.util.Set.of(input.englishTranscript().toLowerCase(Locale.ROOT).split("[^\\p{L}]+"));
            // With nothing said, use the most confident thing the vision model saw.
            var category = KEYWORDS.stream().filter(k -> words.contains(k.getKey())).map(Map.Entry::getValue)
                    .findFirst()
                    .or(() -> input.seen().stream().findFirst().map(Sighting::category))
                    .orElse(Category.OTHER);
        var title = switch (category) {
                case STREETLIGHT -> "Streetlight not working";
                case WATER_SUPPLY -> "Water supply problem";
                case GARBAGE -> "Garbage not collected";
                case ROADS -> "Damaged road surface";
                default -> "Civic issue reported";
            };
            var description = input.englishTranscript().isBlank()
                    ? "Reported with photos" + input.ward().map(w -> " in " + w).orElse("") + "."
                    : input.englishTranscript();
            return new DraftSuggestion(title, description, category, Priority.MEDIUM, 0.85, "mock-llm-1");
        }

        @Override
        public String chooseDepartment(DraftSuggestion draft, List<String> candidateIds, String promptVersion) {
            return candidateIds.getFirst();
        }
    }

    /** Everything is safe, except an image whose bytes start with "UNSAFE" (for tests). */
    public static final class Moderator implements ImageModerator {
        private static final byte[] UNSAFE = "UNSAFE".getBytes(java.nio.charset.StandardCharsets.US_ASCII);

        @Override
        public String name() {
            return "mock-moderation";
        }

        @Override
        public Verdict moderate(byte[] image) {
            var unsafe = image.length >= UNSAFE.length
                    && java.util.Arrays.equals(image, 0, UNSAFE.length, UNSAFE, 0, UNSAFE.length);
            return new Verdict(!unsafe, unsafe ? List.of("Test Unsafe Content") : List.of());
        }
    }

    /** Sees a broken streetlight in every image, matching the mock transcript. */
    public static final class Detector implements IssueDetector {
        @Override
        public String name() {
            return "mock-vision";
        }

        @Override
        public List<Label> detect(byte[] image) {
            return List.of(new Label("Street Light", 0.9));
        }
    }
}
