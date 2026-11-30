import {
  isPaid,
  offerAction,
  PLAN_ORDER,
  remainingThisMonth,
  sortOffers,
  usageFraction,
} from './billing';

import type { PlanOffer, Subscription } from '@saksham/contracts';

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  plan: 'free',
  validUntil: null,
  monthlyComplaints: 5,
  usedThisMonth: 2,
  ...over,
});
const offer = (plan: PlanOffer['plan']): PlanOffer => ({
  plan,
  monthlyComplaints: 5,
  priceInr: plan === 'free' ? 0 : 49,
  periodDays: 30,
});

describe('billing helpers', () => {
  it('knows paid plans', () => {
    expect(isPaid('free')).toBe(false);
    expect(isPaid('plus')).toBe(true);
  });

  it('measures usage and what is left', () => {
    expect(usageFraction(sub())).toBeCloseTo(0.4);
    expect(usageFraction(sub({ usedThisMonth: 9 }))).toBe(1);
    expect(remainingThisMonth(sub())).toBe(3);
    expect(remainingThisMonth(sub({ usedThisMonth: 9 }))).toBe(0);
  });

  it('decides what each offer card offers', () => {
    expect(offerAction(offer('free'), sub())).toBe('current');
    expect(offerAction(offer('plus'), sub())).toBe('buy');
    expect(offerAction(offer('free'), sub({ plan: 'plus' }))).toBe('included');
  });

  it('sorts offers in plan order', () => {
    const sorted = sortOffers([
      offer('business'),
      offer('free'),
      offer('plus'),
      offer('society'),
    ]);
    expect(sorted.map(o => o.plan)).toEqual([...PLAN_ORDER]);
  });
});
