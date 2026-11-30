package in.sakshambharat.domain.shared;

import java.util.Objects;
import java.util.UUID;

/** Typed identifiers, so a complaint ID can never be passed where a user ID is expected. */
public final class Ids {
    private Ids() {}

    public record UserId(UUID value) {
        public UserId { Objects.requireNonNull(value); }
        public static UserId of(String s) { return new UserId(UUID.fromString(s)); }
        @Override public String toString() { return value.toString(); }
    }

    public record ComplaintId(UUID value) {
        public ComplaintId { Objects.requireNonNull(value); }
        public static ComplaintId of(String s) { return new ComplaintId(UUID.fromString(s)); }
        @Override public String toString() { return value.toString(); }
    }

    public record MediaId(UUID value) {
        public MediaId { Objects.requireNonNull(value); }
        public static MediaId of(String s) { return new MediaId(UUID.fromString(s)); }
        @Override public String toString() { return value.toString(); }
    }
}
