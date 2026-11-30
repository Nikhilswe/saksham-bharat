import { citizenActions, type CitizenAction, type Complaint } from '@saksham/contracts';

import type { ListComplaintsQuery, SlaState, TrackingStep } from '@domain';

export type ReportFilter = NonNullable<ListComplaintsQuery['filter']>;
export const REPORT_FILTERS: readonly ReportFilter[] = ['active', 'resolved', 'all'];
export const REPORTS_PAGE_SIZE = 10;

/** Chip tone for the SLA. */
export function slaTone(sla: SlaState): 'info' | 'warning' | 'danger' | null {
  switch (sla.kind) {
    case 'none':
      return null;
    case 'onTrack':
      return 'info';
    case 'dueSoon':
      return 'warning';
    case 'overdue':
      return 'danger';
  }
}

export type StepSubtitle = {
  key: 'done' | 'pending';
  date?: string;
  ref?: string;
} | null;

/**
 * Which subtitle a timeline step shows: the outcome once done (with its date or
 * portal reference), what's happening while current, nothing while upcoming.
 */
export function stepSubtitle(step: TrackingStep): StepSubtitle {
  if (step.state === 'done') {
    return step.key === 'filed'
      ? { key: 'done', ref: step.note ?? '' }
      : { key: 'done', date: step.at };
  }
  if (step.state === 'current' && step.key !== 'received') return { key: 'pending' };
  return null;
}

/** Actions shown on the tracking screen, in display order (primary first). */
export function trackingActions(status: Complaint['status']): CitizenAction[] {
  const allowed = citizenActions(status);
  const order: CitizenAction[] = ['confirmResolved', 'reopen', 'askUpdate', 'escalate'];
  return order.filter(a => allowed.includes(a));
}

/** Drafts aren't tracked yet; the screen points back to review. */
export function isDraft(status: Complaint['status']): boolean {
  return status === 'DRAFTING' || status === 'DRAFT_READY';
}
