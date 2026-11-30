package in.sakshambharat.domain.complaint;

import java.util.List;

/** Actions the app may offer per status; mirrors {@code citizenActions()} in packages/contracts. */
public enum CitizenAction {
    EDIT, SUBMIT, ESCALATE, ASK_UPDATE, CONFIRM_RESOLVED, REOPEN;

    public static List<CitizenAction> allowedIn(ComplaintStatus status) {
        return switch (status) {
            case DRAFT_READY -> List.of(EDIT, SUBMIT);
            case FILED, ASSIGNED -> List.of(ASK_UPDATE, ESCALATE);
            case ESCALATED, SUBMITTED, FAILED_FILING -> List.of(ASK_UPDATE);
            case RESOLVED_PENDING_CONFIRMATION -> List.of(CONFIRM_RESOLVED, REOPEN);
            case DRAFTING, CLOSED, REJECTED -> List.of();
        };
    }
}
