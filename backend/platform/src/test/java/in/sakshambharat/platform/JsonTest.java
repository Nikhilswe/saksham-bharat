package in.sakshambharat.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import com.fasterxml.jackson.databind.exc.UnrecognizedPropertyException;
import in.sakshambharat.domain.complaint.Category;
import in.sakshambharat.platform.json.Json;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class JsonTest {
    record Sample(Category category, Instant at, Optional<String> note) {}

    private final com.fasterxml.jackson.databind.ObjectMapper mapper = Json.newMapper();

    @Test
    void writesWireNamesIsoTimesAndOmitsEmptyOptionals() throws Exception {
        // zod .optional() rejects null, so an empty Optional must be absent, not null.
        var json = mapper.writeValueAsString(new Sample(Category.WATER_SUPPLY, Instant.parse("2026-11-28T09:30:00Z"), Optional.empty()));
        assertThat(json).isEqualTo("{\"category\":\"water_supply\",\"at\":\"2026-11-28T09:30:00Z\"}");
    }

    record Nullable(@com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.ALWAYS)
            String title) {}

    @Test
    void keepsExplicitlyNullableFields() throws Exception {
        assertThat(mapper.writeValueAsString(new Nullable(null))).isEqualTo("{\"title\":null}");
    }

    @Test
    void readsWireNamesBack() throws Exception {
        var s = mapper.readValue("{\"category\":\"parks_trees\",\"at\":\"2026-11-28T09:30:00Z\",\"note\":\"x\"}", Sample.class);
        assertThat(s.category()).isEqualTo(Category.PARKS_TREES);
        assertThat(s.note()).contains("x");
    }

    @Test
    void rejectsUnknownEnumValuesAndUnknownFields() {
        assertThatThrownBy(() -> mapper.readValue("{\"category\":\"teapot\",\"at\":\"2026-11-28T09:30:00Z\"}", Sample.class))
                .isInstanceOf(InvalidFormatException.class);
        assertThatThrownBy(() -> mapper.readValue("{\"category\":\"roads\",\"at\":\"2026-11-28T09:30:00Z\",\"x\":1}", Sample.class))
                .isInstanceOf(UnrecognizedPropertyException.class);
    }
}
