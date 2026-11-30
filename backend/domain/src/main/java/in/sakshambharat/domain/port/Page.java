package in.sakshambharat.domain.port;

import java.util.List;
import java.util.Optional;

/** Cursor pagination result. */
public record Page<T>(List<T> items, Optional<String> nextCursor) {
    public Page {
        items = List.copyOf(items);
    }
}
