package in.sakshambharat.domain.port;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import in.sakshambharat.domain.audit.AuditEntry;
import in.sakshambharat.domain.complaint.Category;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** Values that cross port boundaries are immutable copies, so no caller can change them later. */
class PortValuesTest {
    @Test
    void moderationVerdictsAndDraftInputsCopyTheirLists() {
        var labels = new ArrayList<>(List.of("Violence"));
        var verdict = new ImageModerator.Verdict(false, labels);
        labels.add("Later");
        assertThat(verdict.labels()).containsExactly("Violence");
        assertThatThrownBy(() -> verdict.labels().add("x")).isInstanceOf(UnsupportedOperationException.class);

        var seen = new ArrayList<>(List.of(new LlmProvider.Sighting("Pothole", Category.ROADS, 0.9)));
        var input = new LlmProvider.DraftInput("", seen, Optional.empty(), Optional.empty(), "draft.v2");
        seen.clear();
        assertThat(input.seen()).hasSize(1);
    }

    @Test
    void auditEntriesKeepDeviceContextApartFromChanges() {
        var context = new HashMap<String, Object>(Map.of("platform", "ios"));
        var entry = new AuditEntry(Instant.EPOCH, Optional.of("u1"), "citizen", "app.draft.viewed", "complaint", "c1",
                Map.of(), Map.of("title", "new"), "corr-1", context);
        context.put("screen", "Later");
        assertThat(entry.context()).containsOnlyKeys("platform");
        assertThat(entry.after()).containsEntry("title", "new");

        var backendEntry = new AuditEntry(Instant.EPOCH, Optional.empty(), "system", "draft.generated", "complaint",
                "c1", Map.of(), Map.of(), "corr-2");
        assertThat(backendEntry.context()).isEmpty();
    }
}
