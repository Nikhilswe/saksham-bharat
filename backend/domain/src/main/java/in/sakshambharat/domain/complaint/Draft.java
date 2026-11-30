package in.sakshambharat.domain.complaint;

import in.sakshambharat.domain.shared.LanguageCode;
import java.time.Instant;
import java.util.EnumSet;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * A versioned draft (backend brief §4). Every edit produces a new version; {@code editedFields}
 * accumulates what the citizen changed from the AI's suggestion.
 */
public record Draft(
        int version,
        DraftFields fields,
        Optional<Transcript> transcript,
        Optional<Provenance> generatedBy,
        Set<DraftFields.Field> editedFields,
        Instant updatedAt) {

    public Draft {
        if (version < 1) throw new IllegalArgumentException("version starts at 1");
        Objects.requireNonNull(fields);
        transcript = Objects.requireNonNullElse(transcript, Optional.empty());
        generatedBy = Objects.requireNonNullElse(generatedBy, Optional.empty());
        editedFields = editedFields.isEmpty() ? EnumSet.noneOf(DraftFields.Field.class) : EnumSet.copyOf(editedFields);
        Objects.requireNonNull(updatedAt);
    }

    /** What the citizen said, in their own script, with an English translation. */
    public record Transcript(LanguageCode language, String original, String english) {}

    /** Which model and prompt produced the draft (backend brief §5: every AI decision recorded). */
    public record Provenance(String provider, String modelId, String promptVersion, double confidence) {
        public Provenance {
            if (confidence < 0 || confidence > 1) throw new IllegalArgumentException("confidence must be 0–1");
        }
    }

    public static Draft generated(DraftFields fields, Transcript transcript, Provenance provenance, Instant at) {
        return new Draft(1, fields, Optional.ofNullable(transcript), Optional.of(provenance), Set.of(), at);
    }

    /** Applies a citizen edit, returning the next version. */
    public Draft edit(DraftFields.Changes changes, Instant at) {
        var next = fields.apply(changes);
        var edited = EnumSet.noneOf(DraftFields.Field.class);
        edited.addAll(editedFields);
        edited.addAll(next.diff(fields));
        return new Draft(version + 1, next, transcript, generatedBy, edited, at);
    }

    /** A re-draft from the pipeline (e.g. after "add details by voice") keeps the version counter going. */
    public Draft regenerated(DraftFields newFields, Transcript newTranscript, Provenance provenance, Instant at) {
        return new Draft(version + 1, newFields, Optional.ofNullable(newTranscript), Optional.of(provenance), Set.of(), at);
    }
}
