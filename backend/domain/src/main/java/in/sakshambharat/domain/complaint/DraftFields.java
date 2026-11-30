package in.sakshambharat.domain.complaint;

import in.sakshambharat.domain.shared.Place;
import java.util.EnumSet;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * The fields a citizen can edit on a draft (contracts: {@code EditableDraftFields}).
 * Validation lives here, so every entry point (API, pipeline) enforces the same rules.
 */
public record DraftFields(
        String title, String description, Category category, String departmentId, Place place, Priority priority) {

    public enum Field { TITLE, DESCRIPTION, CATEGORY, DEPARTMENT_ID, PLACE, PRIORITY }

    public DraftFields {
        title = Objects.requireNonNull(title).strip();
        description = Objects.requireNonNull(description).strip();
        Objects.requireNonNull(category);
        Objects.requireNonNull(departmentId);
        Objects.requireNonNull(place);
        Objects.requireNonNull(priority);
        validateText(title, description);
        if (departmentId.isBlank()) throw new IllegalArgumentException("departmentId is required");
    }

    /** Title and description rules (contracts: {@code EditableDraftFields}); also used to check AI output early. */
    public static void validateText(String title, String description) {
        var t = title == null ? "" : title.strip();
        var d = description == null ? "" : description.strip();
        if (t.length() < 5 || t.length() > 120) throw new IllegalArgumentException("title: 5–120 characters");
        if (d.length() < 10 || d.length() > 2000) throw new IllegalArgumentException("description: 10–2000 characters");
    }

    /** A partial edit: only present values change. */
    public record Changes(
            Optional<String> title, Optional<String> description, Optional<Category> category,
            Optional<String> departmentId, Optional<Place> place, Optional<Priority> priority) {

        public boolean isEmpty() {
            return title.isEmpty() && description.isEmpty() && category.isEmpty()
                    && departmentId.isEmpty() && place.isEmpty() && priority.isEmpty();
        }
    }

    public DraftFields apply(Changes c) {
        return new DraftFields(
                c.title().orElse(title), c.description().orElse(description), c.category().orElse(category),
                c.departmentId().orElse(departmentId), c.place().orElse(place), c.priority().orElse(priority));
    }

    /** Fields whose value differs from {@code other}; used for edit tracking and audit diffs. */
    public Set<Field> diff(DraftFields other) {
        var changed = EnumSet.noneOf(Field.class);
        if (!title.equals(other.title)) changed.add(Field.TITLE);
        if (!description.equals(other.description)) changed.add(Field.DESCRIPTION);
        if (category != other.category) changed.add(Field.CATEGORY);
        if (!departmentId.equals(other.departmentId)) changed.add(Field.DEPARTMENT_ID);
        if (!place.equals(other.place)) changed.add(Field.PLACE);
        if (priority != other.priority) changed.add(Field.PRIORITY);
        return changed;
    }
}
