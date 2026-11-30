import { afterCheckout, isQuotaError, settle } from './plans';

import type { PlansView, Subscription } from '@saksham/contracts';

const plus: Subscription = {
  plan: 'plus',
  validUntil: '2026-12-28T00:00:00.000Z',
  monthlyComplaints: 30,
  usedThisMonth: 4,
};
const view = (current: Subscription): PlansView => ({ current, offers: [] });

describe('purchase state', () => {
  it('is done at once when the checkout is approved', () => {
    expect(afterCheckout('plus', { status: 'approved', subscription: plus })).toEqual({
      kind: 'done',
      plan: 'plus',
      validUntil: plus.validUntil,
    });
  });

  it('waits for payment, then settles when the plan shows up', () => {
    const pending = afterCheckout('plus', {
      status: 'pending',
      paymentUrl: 'https://pay.example/1',
    });
    expect(pending).toEqual({
      kind: 'pending',
      plan: 'plus',
      paymentUrl: 'https://pay.example/1',
    });
    expect(settle(pending, undefined)).toBe(pending);
    expect(settle(pending, view({ ...plus, plan: 'free', validUntil: null }))).toBe(
      pending,
    );
    expect(settle(pending, view(plus))).toEqual({
      kind: 'done',
      plan: 'plus',
      validUntil: plus.validUntil,
    });
    const idle = { kind: 'idle' as const };
    expect(settle(idle, view(plus))).toBe(idle);
  });

  it('recognises the quota error', () => {
    expect(isQuotaError('QUOTA_EXCEEDED')).toBe(true);
    expect(isQuotaError('OFFLINE')).toBe(false);
    expect(isQuotaError(undefined)).toBe(false);
  });
});
