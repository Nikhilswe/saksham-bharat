import { COMPLAINT_STATUSES, CATEGORIES } from '@saksham/contracts';

import {
  categoryMeta,
  isActive,
  needsReview,
  progressForStatus,
  slaState,
  statusTone,
  toSummary,
  trackingView,
} from './complaint';

import type { Complaint, ComplaintStatus, TimelineEvent } from '@saksham/contracts';

const now = new Date('2026-11-28T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const ev = (status: ComplaintStatus, day: number, note?: string): TimelineEvent => ({
  id: `00000000-0000-4000-8000-00000000000${day}`,
  status,
  at: new Date(now.getTime() + day * DAY).toISOString(),
  actor: 'saksham',
  note,
});

describe('categories and statuses', () => {
  it('maps every category to a tone and glyph', () => {
    for (const c of CATEGORIES) expect(categoryMeta(c)).toBeDefined();
    expect(categoryMeta(null)).toEqual(categoryMeta('other'));
  });

  it('gives every status a tone and a progress in 0–1', () => {
    for (const s of COMPLAINT_STATUSES) {
      expect(['info', 'progress', 'success', 'warning', 'danger']).toContain(
        statusTone(s),
      );
      expect(progressForStatus(s)).toBeGreaterThanOrEqual(0);
      expect(progressForStatus(s)).toBeLessThanOrEqual(1);
    }
    expect(statusTone('ESCALATED')).toBe('warning');
    expect(statusTone('REJECTED')).toBe('danger');
    expect(isActive('CLOSED')).toBe(false);
    expect(isActive('FILED')).toBe(true);
  });
});

describe('slaState', () => {
  it.each([
    [5, 'FILED', { kind: 'onTrack', days: 5 }],
    [1.5, 'ASSIGNED', { kind: 'dueSoon', days: 2 }],
    [-0.2, 'ESCALATED', { kind: 'overdue', days: 1 }],
    [-3, 'ESCALATED', { kind: 'overdue', days: 3 }],
    [3, 'CLOSED', { kind: 'none' }],
    [3, 'RESOLVED_PENDING_CONFIRMATION', { kind: 'none' }],
  ] as const)('%s days, %s → %o', (days, status, expected) => {
    const due = new Date(now.getTime() + days * DAY).toISOString();
    expect(slaState(due, status, now)).toEqual(expected);
  });

  it('is none without a due date', () => {
    expect(slaState(null, 'FILED', now)).toEqual({ kind: 'none' });
  });
});

describe('trackingView', () => {
  const states = (c: Parameters<typeof trackingView>[0]) =>
    trackingView(c).steps.map(s => s.state);

  it('marks Received done and Filed current after submit', () => {
    expect(
      states({ status: 'SUBMITTED', timeline: [ev('SUBMITTED', 0)], filing: null }),
    ).toEqual(['done', 'current', 'upcoming', 'upcoming']);
  });

  it('shows the portal reference on the Filed step', () => {
    const view = trackingView({
      status: 'ASSIGNED',
      timeline: [ev('SUBMITTED', 0), ev('FILED', 1), ev('ASSIGNED', 2)],
      filing: { portal: 'ndmc', reference: 'NDMC/1', filedAt: ev('FILED', 1).at },
    });
    expect(view.steps.map(s => s.state)).toEqual(['done', 'done', 'done', 'current']);
    expect(view.steps[1]?.note).toBe('NDMC/1');
    expect(view.alert).toBeUndefined();
  });

  it('keeps Resolved current until the citizen confirms', () => {
    const timeline = [
      ev('SUBMITTED', 0),
      ev('FILED', 1),
      ev('ASSIGNED', 2),
      ev('RESOLVED_PENDING_CONFIRMATION', 3),
    ];
    const view = trackingView({
      status: 'RESOLVED_PENDING_CONFIRMATION',
      timeline,
      filing: null,
    });
    expect(view.steps.map(s => s.state)).toEqual(['done', 'done', 'done', 'current']);
    expect(view.alert).toBe('awaitingConfirmation');
    expect(
      states({
        status: 'CLOSED',
        timeline: [...timeline, ev('CLOSED', 4)],
        filing: null,
      }),
    ).toEqual(['done', 'done', 'done', 'done']);
  });

  it.each([
    ['ESCALATED', 'escalated'],
    ['FAILED_FILING', 'failedFiling'],
    ['REJECTED', 'rejected'],
  ] as const)('flags %s', (status, alert) => {
    expect(
      trackingView({ status, timeline: [ev('SUBMITTED', 0)], filing: null }).alert,
    ).toBe(alert);
  });

  it('has no current step once rejected', () => {
    expect(
      states({ status: 'REJECTED', timeline: [ev('SUBMITTED', 0)], filing: null }),
    ).toEqual(['done', 'upcoming', 'upcoming', 'upcoming']);
  });
});

describe('toSummary and needsReview', () => {
  const complaint: Complaint = {
    id: '00000000-0000-4000-8000-000000000001',
    publicRef: 'SB-2026-04821',
    status: 'FILED',
    draft: null,
    mediaIds: ['00000000-0000-4000-8000-000000000002'],
    filing: null,
    slaDueAt: null,
    nextFollowUpAt: null,
    timeline: [],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  it('summarises a complaint without a draft', () => {
    expect(toSummary(complaint)).toMatchObject({
      title: null,
      category: null,
      ward: null,
      progress: 0.45,
    });
  });

  it('flags low-confidence drafts', () => {
    expect(needsReview(null)).toBe(false);
    const draft = {
      title: 'Title here',
      description: 'A long enough description',
      category: 'roads' as const,
      departmentId: 'pwd',
      department: { id: 'pwd', name: 'PWD' },
      place: { point: { lat: 1, lng: 1, accuracyM: 1 } },
      priority: 'low' as const,
      version: 1,
      editedFields: [],
      updatedAt: now.toISOString(),
      generatedBy: { provider: 'm', modelId: 'm', promptVersion: 'v', confidence: 0.4 },
    };
    expect(needsReview(draft)).toBe(true);
    expect(toSummary({ ...complaint, draft })).toMatchObject({
      title: 'Title here',
      category: 'roads',
    });
  });
});
