package in.sakshambharat.domain.error;

import in.sakshambharat.domain.shared.WireEnum;

/** Machine-readable error codes; identical to {@code ErrorCode} in packages/contracts. */
public enum ErrorCode implements WireEnum {
    VALIDATION_FAILED,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    ILLEGAL_TRANSITION,
    CONSENT_REQUIRED,
    RATE_LIMITED,
    QUOTA_EXCEEDED,
    UPSTREAM_UNAVAILABLE,
    INTERNAL;

    @Override
    public String wire() {
        return name();
    }
}
