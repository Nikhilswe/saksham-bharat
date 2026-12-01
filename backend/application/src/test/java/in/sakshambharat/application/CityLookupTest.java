package in.sakshambharat.application;

import static in.sakshambharat.application.TestWorld.NOW;
import static org.assertj.core.api.Assertions.assertThat;

import in.sakshambharat.application.complaint.CreateComplaint;
import in.sakshambharat.domain.media.MediaKind;
import in.sakshambharat.domain.shared.GeoPoint;
import in.sakshambharat.domain.shared.Place;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** The app sends only a GPS point; the backend finds the city so rules can route the report. */
class CityLookupTest {
    private final TestWorld w = new TestWorld();

    @AfterEach
    void close() {
        w.close();
    }

    private static Place gpsOnly(double lat, double lng) {
        return new Place(new GeoPoint(lat, lng, 15), Optional.empty(), Optional.empty(), Optional.empty());
    }

    @Test
    void aReportInsideDelhiIsPlacedThereAndRoutedByRule() {
        var caller = w.citizen();
        var created = w.createComplaint.execute(caller,
                new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.VIDEO)), gpsOnly(28.6315, 77.2167), NOW));
        assertThat(created.capturedAt().city()).contains("delhi");

        w.pipeline.execute(created.id(), Optional.empty(), "c");
        // The scripted draft is a streetlight: Delhi's rule sends it to the electrical department.
        assertThat(w.complaints.byId.get(created.id()).requireDraft().fields().departmentId()).isEqualTo("mcd-electrical");
        assertThat(w.metrics.countOf("saksham.ai.routing{source=rule}")).isEqualTo(1);
    }

    @Test
    void aReportOutsideKnownCitiesKeepsNoCity() {
        var caller = w.citizen();
        var created = w.createComplaint.execute(caller,
                new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.VIDEO)), gpsOnly(20.29, 85.82), NOW));
        assertThat(created.capturedAt().city()).isEmpty();
    }

    @Test
    void aCityTheAppSentIsKept() {
        var caller = w.citizen();
        var place = new Place(new GeoPoint(28.6315, 77.2167, 15), Optional.empty(), Optional.of("new delhi"),
                Optional.empty());
        var created = w.createComplaint.execute(caller,
                new CreateComplaint.Input(List.of(w.uploaded(caller, MediaKind.VIDEO)), place, NOW));
        assertThat(created.capturedAt().city()).contains("new delhi");
    }
}
