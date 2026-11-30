package in.sakshambharat.domain.shared;

import java.util.Objects;
import java.util.Optional;

/** Where a complaint is. {@code ward} and {@code city} come from reverse geocoding. */
public record Place(GeoPoint point, Optional<String> ward, Optional<String> city, Optional<String> address) {
    public Place {
        Objects.requireNonNull(point);
        ward = Objects.requireNonNullElse(ward, Optional.empty());
        city = Objects.requireNonNullElse(city, Optional.empty());
        address = Objects.requireNonNullElse(address, Optional.empty());
    }
}
