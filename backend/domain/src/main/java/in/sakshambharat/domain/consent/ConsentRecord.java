package in.sakshambharat.domain.consent;

import in.sakshambharat.domain.shared.Ids.UserId;
import java.time.Instant;
import java.util.UUID;

/** One consent decision. Records are append-only; the latest per purpose wins. */
public record ConsentRecord(UUID id, UserId user, ConsentPurpose purpose, String noticeVersion, boolean granted, Instant at) {}
