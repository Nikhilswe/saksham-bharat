import { consentState, CURRENT_NOTICES } from '@domain';

import {
  anyStale,
  choicesFromState,
  hasChanges,
  latestRequest,
  optionalSummary,
} from './profile';

import type { ConsentRecord, DataRequest } from '@saksham/contracts';

const records: ConsentRecord[] = CURRENT_NOTICES.map((n, i) => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  purpose: n.purpose,
  noticeVersion: n.version,
  granted: n.required || n.purpose === 'notifications',
  at: `2026-11-28T09:0${i}:00.000Z`,
}));

describe('profile model', () => {
  const state = consentState(records, CURRENT_NOTICES);

  it('summarises consent', () => {
    expect(choicesFromState(state)).toMatchObject({
      location: true,
      model_improvement: false,
    });
    expect(optionalSummary(state)).toEqual({ on: 1, total: 2 });
    expect(anyStale(state)).toBe(false);
    const stale = records.map(r => ({ ...r, noticeVersion: '2025-01-01' }));
    expect(anyStale(consentState(stale, CURRENT_NOTICES))).toBe(true);
  });

  it('detects changes', () => {
    expect(hasChanges(state, choicesFromState(state))).toBe(false);
    expect(
      hasChanges(state, { ...choicesFromState(state), model_improvement: true }),
    ).toBe(true);
  });

  it('picks the latest data request of a kind', () => {
    const r = (id: string, kind: DataRequest['kind'], at: string): DataRequest => ({
      id,
      kind,
      status: 'received',
      requestedAt: at,
      completedAt: null,
    });
    const list = [
      r('a', 'export', '2026-11-01T00:00:00Z'),
      r('b', 'export', '2026-11-20T00:00:00Z'),
      r('c', 'delete', '2026-11-05T00:00:00Z'),
    ];
    expect(latestRequest(list, 'export')?.id).toBe('b');
    expect(latestRequest(list, 'delete')?.id).toBe('c');
    expect(latestRequest(undefined, 'export')).toBeNull();
  });
});
