import { z } from 'zod';

/**
 * Complaint lifecycle (backend brief §3). The transition table is the single source of
 * truth: the backend enforces it in the domain, and the app uses it to decide which
 * actions to offer. Illegal transitions throw.
 *
 *   DRAFTING → DRAFT_READY → SUBMITTED → FILED → ASSIGNED
 *            → RESOLVED_PENDING_CONFIRMATION → CLOSED
 *   plus FAILED_FILING, ESCALATED and REJECTED.
 */
export const COMPLAINT_STATUSES = [
  'DRAFTING',
  'DRAFT_READY',
  'SUBMITTED',
  'FILED',
  'ASSIGNED',
  'RESOLVED_PENDING_CONFIRMATION',
  'CLOSED',
  'FAILED_FILING',
  'ESCALATED',
  'REJECTED',
] as const;
export const ComplaintStatus = z.enum(COMPLAINT_STATUSES);
export type ComplaintStatus = z.infer<typeof ComplaintStatus>;

export const COMPLAINT_TRANSITIONS: Readonly<
  Record<ComplaintStatus, readonly ComplaintStatus[]>
> = {
  // The pipeline produced (or failed to produce) a draft.
  DRAFTING: ['DRAFT_READY', 'REJECTED'],
  // The citizen submits; re-drafting (e.g. "add details by voice") goes back to DRAFTING.
  DRAFT_READY: ['SUBMITTED', 'DRAFTING'],
  SUBMITTED: ['FILED', 'FAILED_FILING', 'REJECTED'],
  // Filing failed; ops or a retry files it, or it is rejected.
  FAILED_FILING: ['FILED', 'REJECTED'],
  FILED: ['ASSIGNED', 'ESCALATED', 'RESOLVED_PENDING_CONFIRMATION', 'REJECTED'],
  ASSIGNED: ['RESOLVED_PENDING_CONFIRMATION', 'ESCALATED'],
  ESCALATED: ['ASSIGNED', 'RESOLVED_PENDING_CONFIRMATION', 'REJECTED'],
  // The citizen confirms with a quick video, or says it isn't fixed (back to escalation).
  RESOLVED_PENDING_CONFIRMATION: ['CLOSED', 'ESCALATED'],
  CLOSED: [],
  REJECTED: [],
};

export const TERMINAL_STATUSES: readonly ComplaintStatus[] = ['CLOSED', 'REJECTED'];

export function canTransition(from: ComplaintStatus, to: ComplaintStatus): boolean {
  return COMPLAINT_TRANSITIONS[from].includes(to);
}

export class IllegalTransitionError extends Error {
  readonly code = 'ILLEGAL_TRANSITION';
  constructor(
    readonly from: ComplaintStatus,
    readonly to: ComplaintStatus,
  ) {
    super(`Illegal complaint transition ${from} → ${to}`);
    this.name = 'IllegalTransitionError';
  }
}

/** Returns `to` if the move is legal, otherwise throws `IllegalTransitionError`. */
export function assertTransition(
  from: ComplaintStatus,
  to: ComplaintStatus,
): ComplaintStatus {
  if (!canTransition(from, to)) throw new IllegalTransitionError(from, to);
  return to;
}

export function isTerminal(status: ComplaintStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/** What the citizen may do in each status. The app shows only these actions. */
export const CITIZEN_ACTIONS = [
  'edit',
  'submit',
  'escalate',
  'askUpdate',
  'confirmResolved',
  'reopen',
] as const;
export type CitizenAction = (typeof CITIZEN_ACTIONS)[number];

export function citizenActions(status: ComplaintStatus): readonly CitizenAction[] {
  switch (status) {
    case 'DRAFT_READY':
      return ['edit', 'submit'];
    case 'FILED':
    case 'ASSIGNED':
      return ['askUpdate', 'escalate'];
    case 'ESCALATED':
    case 'SUBMITTED':
    case 'FAILED_FILING':
      return ['askUpdate'];
    case 'RESOLVED_PENDING_CONFIRMATION':
      return ['confirmResolved', 'reopen'];
    case 'DRAFTING':
    case 'CLOSED':
    case 'REJECTED':
      return [];
  }
}
