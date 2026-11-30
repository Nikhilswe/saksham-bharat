package in.sakshambharat.domain.complaint;

import in.sakshambharat.domain.error.DomainException;
import in.sakshambharat.domain.error.ErrorCode;

/** Factory for the error raised when the state machine rejects a move. */
public final class IllegalTransitionException {
    private IllegalTransitionException() {}

    public static DomainException of(ComplaintStatus from, ComplaintStatus to) {
        return DomainException.of(ErrorCode.ILLEGAL_TRANSITION, "Illegal complaint transition " + from + " → " + to);
    }
}
