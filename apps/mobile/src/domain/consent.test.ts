import { hasRequiredConsent } from '@saksham/contracts';

import {
  consentDecisions,
  consentState,
  CURRENT_NOTICES,
  requiredGranted,
  withdrawals,
} from './consent';

import type { ConsentRecord } from '@saksham/contracts';

const at = (m: number) => `2026-11-28T09:${m.toString().padStart(2, '0')}:00.000Z`;
const rec = (
  purpose: ConsentRecord['purpose'],
  granted: boolean,
  minute: number,
  version = CURRENT_NOTICES[0]?.version ?? '',
): ConsentRecord => ({
  id: `00000000-0000-4000-8000-0000000000${minute.toString().padStart(2, '0')}`,
  purpose,
  noticeVersion: version,
  granted,
  at: at(minute),
});

describe('consent', () => {
  it('marks required purposes from the contract', () => {
    expect(CURRENT_NOTICES.filter(n => n.required).map(n => n.purpose)).toEqual([
      'media_processing',
      'location',
      'portal_sharing',
    ]);
  });

  it('takes the latest decision per purpose and flags stale versions', () => {
    const state = consentState(
      [
        rec('location', true, 1),
        rec('location', false, 2),
        rec('notifications', true, 3, '2025-01-01'),
      ],
      CURRENT_NOTICES,
    );
    expect(state.location).toMatchObject({ granted: false, decided: true, stale: false });
    expect(state.notifications).toMatchObject({
      granted: false,
      decided: false,
      stale: true,
    });
    expect(state.media_processing).toMatchObject({
      granted: false,
      decided: false,
      stale: false,
    });
  });

  it('records every undecided purpose on first run, granted or not', () => {
    const state = consentState([], CURRENT_NOTICES);
    const choices = {
      media_processing: true,
      location: true,
      portal_sharing: true,
      notifications: true,
    };
    expect(requiredGranted(choices, CURRENT_NOTICES)).toBe(true);
    const decisions = consentDecisions(state, choices);
    expect(decisions).toHaveLength(5);
    expect(decisions.find(d => d.purpose === 'model_improvement')?.granted).toBe(false);

    const records = decisions.map((d, i) => ({
      ...rec(d.purpose, d.granted, i),
      noticeVersion: d.noticeVersion,
    }));
    expect(hasRequiredConsent(records, CURRENT_NOTICES)).toBe(true);
  });

  it('only records changes later, and reports withdrawals', () => {
    const records = CURRENT_NOTICES.map((n, i) => rec(n.purpose, n.required, i));
    const state = consentState(records, CURRENT_NOTICES);
    const choices = {
      ...Object.fromEntries(CURRENT_NOTICES.map(n => [n.purpose, n.required])),
      location: false,
      notifications: true,
    };
    expect(consentDecisions(state, choices).map(d => d.purpose)).toEqual([
      'location',
      'notifications',
    ]);
    expect(withdrawals(state, choices)).toEqual(['location']);
    expect(requiredGranted(choices, CURRENT_NOTICES)).toBe(false);
  });
});
