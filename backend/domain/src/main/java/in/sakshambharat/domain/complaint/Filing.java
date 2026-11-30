package in.sakshambharat.domain.complaint;

import java.time.Instant;

/** A complaint as registered on a government portal. */
public record Filing(String portal, String reference, Instant filedAt) {}
