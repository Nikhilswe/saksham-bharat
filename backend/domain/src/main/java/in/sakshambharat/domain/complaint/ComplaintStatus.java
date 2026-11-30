package in.sakshambharat.domain.complaint;

import in.sakshambharat.domain.shared.WireEnum;
import java.util.EnumSet;
import java.util.Set;

/**
 * Complaint lifecycle (backend brief §3), identical to {@code COMPLAINT_TRANSITIONS} in
 * packages/contracts. The transition table is the single source of truth; illegal moves throw.
 */
public enum ComplaintStatus implements WireEnum {
    DRAFTING,
    DRAFT_READY,
    SUBMITTED,
    FILED,
    ASSIGNED,
    RESOLVED_PENDING_CONFIRMATION,
    CLOSED,
    FAILED_FILING,
    ESCALATED,
    REJECTED;

    /** Allowed next statuses. Declared as a method because enum constants can't forward-reference. */
    public Set<ComplaintStatus> next() {
        return switch (this) {
            case DRAFTING -> EnumSet.of(DRAFT_READY, REJECTED);
            case DRAFT_READY -> EnumSet.of(SUBMITTED, DRAFTING);
            case SUBMITTED -> EnumSet.of(FILED, FAILED_FILING, REJECTED);
            case FAILED_FILING -> EnumSet.of(FILED, REJECTED);
            case FILED -> EnumSet.of(ASSIGNED, ESCALATED, RESOLVED_PENDING_CONFIRMATION, REJECTED);
            case ASSIGNED -> EnumSet.of(RESOLVED_PENDING_CONFIRMATION, ESCALATED);
            case ESCALATED -> EnumSet.of(ASSIGNED, RESOLVED_PENDING_CONFIRMATION, REJECTED);
            case RESOLVED_PENDING_CONFIRMATION -> EnumSet.of(CLOSED, ESCALATED);
            case CLOSED, REJECTED -> EnumSet.noneOf(ComplaintStatus.class);
        };
    }

    public boolean canTransitionTo(ComplaintStatus to) {
        return next().contains(to);
    }

    public boolean isTerminal() {
        return next().isEmpty();
    }

    /** Statuses the tracker polls the portal for. */
    public boolean isTracked() {
        return this == FILED || this == ASSIGNED || this == ESCALATED;
    }

    /** 0–1 progress shown on the app's report card. */
    public double progress() {
        return switch (this) {
            case DRAFTING -> 0.1;
            case DRAFT_READY -> 0.2;
            case SUBMITTED, FAILED_FILING -> 0.35;
            case FILED -> 0.5;
            case ASSIGNED, ESCALATED -> 0.65;
            case RESOLVED_PENDING_CONFIRMATION -> 0.9;
            case CLOSED, REJECTED -> 1.0;
        };
    }

    @Override
    public String wire() {
        return name();
    }
}
