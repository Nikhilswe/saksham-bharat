package in.sakshambharat.domain.complaint;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** One entry in the tracking timeline. */
public record TimelineEvent(UUID id, ComplaintStatus status, Instant at, Actor actor, Optional<String> note) {}
