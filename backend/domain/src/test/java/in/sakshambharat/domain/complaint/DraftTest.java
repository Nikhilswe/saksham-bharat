package in.sakshambharat.domain.complaint;

import static in.sakshambharat.domain.Fixtures.NOW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.domain.Fixtures;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class DraftTest {

    private static DraftFields.Changes changes(Optional<String> title, Optional<Priority> priority) {
        return new DraftFields.Changes(title, Optional.empty(), Optional.empty(), Optional.empty(), Optional.empty(), priority);
    }

    @Test
    void editingCreatesANewVersionAndTracksEditedFields() {
        var v1 = Fixtures.draft();
        var v2 = v1.edit(changes(Optional.of("Streetlight dark for 3 days"), Optional.empty()), NOW);
        var v3 = v2.edit(changes(Optional.empty(), Optional.of(Priority.URGENT)), NOW);

        assertThat(v3.version()).isEqualTo(3);
        assertThat(v3.fields().title()).isEqualTo("Streetlight dark for 3 days");
        assertThat(v3.fields().priority()).isEqualTo(Priority.URGENT);
        assertThat(v3.editedFields()).containsExactlyInAnyOrder(DraftFields.Field.TITLE, DraftFields.Field.PRIORITY);
        assertThat(v3.generatedBy()).isEqualTo(v1.generatedBy());
    }

    @Test
    void anEditThatRestatesTheSameValueIsNotCountedAsEdited() {
        var v2 = Fixtures.draft().edit(changes(Optional.of(Fixtures.fields().title()), Optional.empty()), NOW);
        assertThat(v2.editedFields()).isEmpty();
    }

    @Test
    void regeneratingKeepsCountingVersionsAndResetsEdits() {
        var edited = Fixtures.draft().edit(changes(Optional.of("A brand new title"), Optional.empty()), NOW);
        var redrafted = edited.regenerated(Fixtures.fields(), null, new Draft.Provenance("mock", "m", "v", 0.5), NOW);
        assertThat(redrafted.version()).isEqualTo(3);
        assertThat(redrafted.editedFields()).isEmpty();
        assertThat(redrafted.transcript()).isEmpty();
    }

    @Test
    void validatesFieldsLikeTheContract() {
        var f = Fixtures.fields();
        assertThatThrownBy(() -> new DraftFields("abc", f.description(), f.category(), f.departmentId(), f.place(), f.priority()))
                .hasMessageContaining("title");
        assertThatThrownBy(() -> new DraftFields(f.title(), "too short", f.category(), f.departmentId(), f.place(), f.priority()))
                .hasMessageContaining("description");
        assertThatThrownBy(() -> new DraftFields(f.title(), f.description(), f.category(), " ", f.place(), f.priority()))
                .hasMessageContaining("departmentId");
        assertThat(new DraftFields("  Trimmed title  ", f.description(), f.category(), f.departmentId(), f.place(),
                f.priority()).title()).isEqualTo("Trimmed title");
    }

    @Test
    void reportsEveryChangedField() {
        var a = Fixtures.fields();
        var b = new DraftFields("Different title", "Different description here", Category.ROADS, "pwd-roads",
                new in.sakshambharat.domain.shared.Place(new in.sakshambharat.domain.shared.GeoPoint(1, 1, 1),
                        Optional.empty(), Optional.empty(), Optional.empty()), Priority.LOW);
        assertThat(a.diff(b)).containsExactlyInAnyOrder(DraftFields.Field.values());
        assertThat(changes(Optional.empty(), Optional.empty()).isEmpty()).isTrue();
    }

    @Test
    void rejectsOutOfRangeConfidence() {
        assertThatThrownBy(() -> new Draft.Provenance("p", "m", "v", 1.5)).isInstanceOf(IllegalArgumentException.class);
    }
}
