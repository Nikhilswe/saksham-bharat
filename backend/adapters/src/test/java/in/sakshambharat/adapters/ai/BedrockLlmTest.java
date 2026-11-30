package in.sakshambharat.adapters.ai;

import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.domain.port.LlmProvider;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** The LLM's whole input is one short text document (ADR 0026). */
class BedrockLlmTest {
    @Test
    void theDocumentCarriesTranscriptSightingsAndPlace() {
        var input = new LlmProvider.DraftInput("The light is broken",
                List.of(new LlmProvider.Sighting("Street Light", Category.STREETLIGHT, 0.934)), Optional.of("Ward 12"),
                Optional.of("delhi"), "draft.v2");
        assertThat(BedrockLlm.document(input)).contains("The light is broken")
                .contains("- Street Light (category streetlight, 93% confident)")
                .contains("ward Ward 12, city delhi");
    }

    @Test
    void saysSoWhenNothingWasSaidOrSeen() {
        var input = new LlmProvider.DraftInput("", List.of(), Optional.empty(), Optional.empty(), "draft.v2");
        assertThat(BedrockLlm.document(input)).contains("(nothing said)").contains("(no photos, or nothing recognised)")
                .contains("ward unknown, city unknown");
    }
}
