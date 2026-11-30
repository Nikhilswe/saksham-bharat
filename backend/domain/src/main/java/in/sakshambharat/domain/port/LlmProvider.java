package in.sakshambharat.domain.port;

import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.complaint.Priority;
import java.util.List;
import java.util.Optional;

/**
 * Writes the structured draft from a short text document (ADR 0018, 0026): what the citizen said,
 * what the vision models saw, and where. It never receives images or audio, which keeps token
 * cost low. Implementations must return validated structured output; the pipeline never trusts
 * raw model text.
 */
public interface LlmProvider {
    /** Something the vision model identified in the citizen's photos or video. */
    record Sighting(String label, Category category, double confidence) {}

    record DraftInput(
            String englishTranscript, List<Sighting> seen, Optional<String> ward, Optional<String> city,
            String promptVersion) {
        public DraftInput {
            seen = List.copyOf(seen);
        }
    }

    record DraftSuggestion(
            String title, String description, Category category, Priority priority, double confidence,
            String modelId) {}

    String name();

    DraftSuggestion draft(DraftInput input);

    /** Tie-breaker when routing rules don't decide (ADR 0018): picks one of {@code candidateIds}. */
    String chooseDepartment(DraftSuggestion draft, List<String> candidateIds, String promptVersion);
}
