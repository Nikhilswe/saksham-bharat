package in.sakshambharat.domain.consent;

import in.sakshambharat.domain.shared.Ids.UserId;
import in.sakshambharat.domain.shared.WireEnum;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** A DPDP data-principal request: export or delete my data. */
public record DataRequest(UUID id, UserId user, Kind kind, Status status, Instant requestedAt, Optional<Instant> completedAt) {

    public enum Kind implements WireEnum {
        EXPORT, DELETE;
        @Override public String wire() { return name().toLowerCase(java.util.Locale.ROOT); }
    }

    public enum Status implements WireEnum {
        RECEIVED, IN_PROGRESS, COMPLETED;
        @Override public String wire() { return name().toLowerCase(java.util.Locale.ROOT); }
    }
}
