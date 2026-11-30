import { isTerminal } from '@saksham/contracts';

import type {
  Category,
  Complaint,
  ComplaintStatus,
  ComplaintSummary,
  Priority,
} from '@saksham/contracts';

/**
 * Complaint value objects and UI-facing derivations. Pure, so features render them
 * and tests cover them without React Native.
 */

/** Tile tones and glyphs; the UI resolves them to colours and icons (design-system.md). */
export type CategoryTone = 'sage' | 'sky' | 'lavender' | 'peach';
export type CategoryGlyph =
  | 'streetlight'
  | 'water'
  | 'drain'
  | 'trash'
  | 'road'
  | 'tree'
  | 'bolt'
  | 'toilet'
  | 'paw'
  | 'barrier'
  | 'noise'
  | 'more';

export const CATEGORY_META: Record<
  Category,
  { tone: CategoryTone; glyph: CategoryGlyph }
> = {
  streetlight: { tone: 'peach', glyph: 'streetlight' },
  water_supply: { tone: 'sky', glyph: 'water' },
  sewage_drainage: { tone: 'sky', glyph: 'drain' },
  garbage: { tone: 'sage', glyph: 'trash' },
  roads: { tone: 'lavender', glyph: 'road' },
  parks_trees: { tone: 'sage', glyph: 'tree' },
  electricity: { tone: 'peach', glyph: 'bolt' },
  public_toilets: { tone: 'sky', glyph: 'toilet' },
  stray_animals: { tone: 'peach', glyph: 'paw' },
  encroachment: { tone: 'lavender', glyph: 'barrier' },
  noise: { tone: 'lavender', glyph: 'noise' },
  other: { tone: 'sage', glyph: 'more' },
};

export function categoryMeta(category: Category | null) {
  return CATEGORY_META[category ?? 'other'];
}

/** Chip tone per status; mirrors the design system's status tones. */
export type StatusToneName = 'info' | 'progress' | 'success' | 'warning' | 'danger';

export function statusTone(status: ComplaintStatus): StatusToneName {
  switch (status) {
    case 'DRAFTING':
    case 'DRAFT_READY':
    case 'SUBMITTED':
      return 'info';
    case 'FILED':
    case 'ASSIGNED':
      return 'progress';
    case 'RESOLVED_PENDING_CONFIRMATION':
    case 'CLOSED':
      return 'success';
    case 'ESCALATED':
      return 'warning';
    case 'FAILED_FILING':
    case 'REJECTED':
      return 'danger';
  }
}

const PROGRESS: Record<ComplaintStatus, number> = {
  DRAFTING: 0.05,
  DRAFT_READY: 0.1,
  SUBMITTED: 0.25,
  FAILED_FILING: 0.3,
  FILED: 0.45,
  ESCALATED: 0.6,
  ASSIGNED: 0.65,
  RESOLVED_PENDING_CONFIRMATION: 0.9,
  CLOSED: 1,
  REJECTED: 1,
};

/** 0–1 for the progress bar. */
export function progressForStatus(status: ComplaintStatus): number {
  return PROGRESS[status];
}

export function isActive(status: ComplaintStatus): boolean {
  return !isTerminal(status);
}

export type SlaState =
  | { kind: 'none' }
  | { kind: 'onTrack'; days: number }
  | { kind: 'dueSoon'; days: number }
  | { kind: 'overdue'; days: number };

const DAY_MS = 24 * 60 * 60 * 1000;
/** Due within this many days reads as "due soon". */
export const SLA_DUE_SOON_DAYS = 2;

/** SLA chip state. Finished complaints have no SLA to show. */
export function slaState(
  slaDueAt: string | null,
  status: ComplaintStatus,
  now: Date,
): SlaState {
  if (!slaDueAt || isTerminal(status) || status === 'RESOLVED_PENDING_CONFIRMATION')
    return { kind: 'none' };
  const diff = Date.parse(slaDueAt) - now.getTime();
  if (diff < 0) return { kind: 'overdue', days: Math.max(1, Math.ceil(-diff / DAY_MS)) };
  const days = Math.ceil(diff / DAY_MS);
  return days <= SLA_DUE_SOON_DAYS
    ? { kind: 'dueSoon', days }
    : { kind: 'onTrack', days };
}

export type TrackingStepKey = 'received' | 'filed' | 'assigned' | 'resolved';
export type TrackingStepState = 'done' | 'current' | 'upcoming';
export type TrackingAlert =
  'escalated' | 'failedFiling' | 'rejected' | 'awaitingConfirmation';

export interface TrackingStep {
  key: TrackingStepKey;
  state: TrackingStepState;
  /** When the step was reached. */
  at?: string;
  /** Portal reference, assignee etc. */
  note?: string;
}

export interface TrackingView {
  steps: TrackingStep[];
  alert?: TrackingAlert;
}

const STEP_STATUS: Record<TrackingStepKey, ComplaintStatus[]> = {
  received: ['SUBMITTED'],
  filed: ['FILED'],
  assigned: ['ASSIGNED'],
  resolved: ['RESOLVED_PENDING_CONFIRMATION', 'CLOSED'],
};
const STEP_ORDER: TrackingStepKey[] = ['received', 'filed', 'assigned', 'resolved'];

/**
 * The four citizen-facing steps (Received → Filed on portal → Assigned → Resolved),
 * derived from the timeline, plus an alert for off-path states.
 */
export function trackingView(
  complaint: Pick<Complaint, 'status' | 'timeline' | 'filing'>,
): TrackingView {
  const reachedAt = new Map<TrackingStepKey, { at: string; note?: string }>();
  for (const event of [...complaint.timeline].sort((a, b) => a.at.localeCompare(b.at))) {
    const key = STEP_ORDER.find(k => STEP_STATUS[k].includes(event.status));
    if (key && !reachedAt.has(key))
      reachedAt.set(key, { at: event.at, note: event.note });
  }
  if (complaint.filing && reachedAt.has('filed')) {
    const filed = reachedAt.get('filed');
    reachedAt.set('filed', {
      at: filed?.at ?? complaint.filing.filedAt,
      note: complaint.filing.reference,
    });
  }

  const closed = complaint.status === 'CLOSED';
  // The furthest step reached; later steps can't be done before earlier ones.
  let lastDone = -1;
  STEP_ORDER.forEach((key, i) => {
    if (reachedAt.has(key)) lastDone = i;
  });
  // "Resolved" stays current until the citizen confirms.
  if (!closed && lastDone === STEP_ORDER.indexOf('resolved')) lastDone -= 1;

  const steps = STEP_ORDER.map((key, i): TrackingStep => {
    const reached = reachedAt.get(key);
    const state: TrackingStepState =
      i <= lastDone
        ? 'done'
        : i === lastDone + 1 && !isTerminal(complaint.status)
          ? 'current'
          : 'upcoming';
    return { key, state, at: reached?.at, note: reached?.note };
  });

  const alert: TrackingAlert | undefined =
    complaint.status === 'ESCALATED'
      ? 'escalated'
      : complaint.status === 'FAILED_FILING'
        ? 'failedFiling'
        : complaint.status === 'REJECTED'
          ? 'rejected'
          : complaint.status === 'RESOLVED_PENDING_CONFIRMATION'
            ? 'awaitingConfirmation'
            : undefined;
  return alert ? { steps, alert } : { steps };
}

/** List row for a complaint (what `GET /complaints` returns per item). */
export function toSummary(c: Complaint): ComplaintSummary {
  return {
    id: c.id,
    publicRef: c.publicRef,
    status: c.status,
    slaDueAt: c.slaDueAt,
    updatedAt: c.updatedAt,
    title: c.draft?.title ?? null,
    category: c.draft?.category ?? null,
    ward: c.draft?.place.ward ?? null,
    progress: progressForStatus(c.status),
  };
}

export const PRIORITY_ORDER: readonly Priority[] = ['low', 'medium', 'high', 'urgent'];

/** Below this confidence the draft card asks the citizen to check the details. */
export const LOW_CONFIDENCE = 0.6;

export function needsReview(draft: Complaint['draft']): boolean {
  return (draft?.generatedBy?.confidence ?? 1) < LOW_CONFIDENCE;
}
