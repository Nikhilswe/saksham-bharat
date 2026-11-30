import {
  CheckoutRequest,
  type CheckoutResult,
  type Plan,
  type PlanOffer,
  type PlansView,
  type Subscription,
} from '@saksham/contracts';
import { z } from 'zod';

import {
  isPaid,
  type BillingService,
  type Clock,
  type IdGenerator,
  type KeyValueStore,
  type WriteContext,
} from '@domain';
import { AppError } from '@lib/errors';

import type { MockBackend } from './backend';
import type { IdempotencyCache, MockRuntime } from './runtime';

/**
 * Placeholder plan offers (config, not prices anyone agreed): the real values come from the
 * backend's `GET /v1/billing/plans`, so nothing in the app hard-codes them.
 */
export const MOCK_PLAN_OFFERS: readonly PlanOffer[] = [
  { plan: 'free', monthlyComplaints: 5, priceInr: 0, periodDays: 30 },
  { plan: 'plus', monthlyComplaints: 30, priceInr: 49, periodDays: 30 },
  { plan: 'society', monthlyComplaints: 200, priceInr: 499, periodDays: 30 },
  { plan: 'business', monthlyComplaints: 1000, priceInr: 1999, periodDays: 30 },
];

const KEY = 'mock.billing.v1';
const DAY = 24 * 60 * 60 * 1000;
const Stored = z.object({
  plan: z.enum(['free', 'plus', 'society', 'business']),
  validUntil: z.string().nullable(),
  pendingPlan: z.enum(['plus', 'society', 'business']).nullable(),
});
type Stored = z.infer<typeof Stored>;
const FREE: Stored = { plan: 'free', validUntil: null, pendingPlan: null };

/**
 * Mock checkout. `approve` (default) behaves like the deferred-payment backend today;
 * `pending` behaves like a real provider: a payment link now, the plan on the next fetch.
 */
export class MockBillingService implements BillingService {
  mode: 'approve' | 'pending' = 'approve';

  constructor(
    private readonly rt: MockRuntime,
    private readonly db: MockBackend,
    private readonly store: KeyValueStore,
    private readonly idem: IdempotencyCache,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  private read(): Stored {
    const raw = this.store.getString(KEY);
    if (!raw) return FREE;
    try {
      const parsed = Stored.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : FREE;
    } catch {
      return FREE;
    }
  }

  private write(s: Stored): void {
    this.store.setString(KEY, JSON.stringify(s));
  }

  private offer(plan: Plan): PlanOffer {
    const found = MOCK_PLAN_OFFERS.find(o => o.plan === plan);
    if (!found) throw new AppError('NOT_FOUND', { message: `Unknown plan ${plan}` });
    return found;
  }

  /** Complaints created this calendar month (what the monthly allowance counts). */
  usedThisMonth(): number {
    const now = this.clock.now();
    return [...this.db.complaints.values()].filter(c => {
      const d = new Date(c.createdAt);
      return (
        d.getUTCFullYear() === now.getUTCFullYear() &&
        d.getUTCMonth() === now.getUTCMonth()
      );
    }).length;
  }

  /** The current subscription; a lapsed paid plan falls back to free. */
  current(): Subscription {
    let s = this.read();
    if (s.pendingPlan) {
      // A real provider confirms by webhook; here the next fetch settles it.
      s = this.activate(s.pendingPlan);
    }
    if (s.validUntil && Date.parse(s.validUntil) <= this.clock.now().getTime()) {
      s = FREE;
      this.write(s);
    }
    return {
      plan: s.plan,
      validUntil: s.validUntil,
      monthlyComplaints: this.offer(s.plan).monthlyComplaints,
      usedThisMonth: this.usedThisMonth(),
    };
  }

  /** Thrown by the complaints mock when the allowance is used up (HTTP 402). */
  assertQuota(): void {
    const sub = this.current();
    if (sub.usedThisMonth >= sub.monthlyComplaints) {
      throw new AppError('QUOTA_EXCEEDED', {
        message: `${sub.plan} allows ${sub.monthlyComplaints} a month`,
      });
    }
  }

  private activate(plan: Exclude<Plan, 'free'>): Stored {
    const s: Stored = {
      plan,
      validUntil: new Date(
        this.clock.now().getTime() + this.offer(plan).periodDays * DAY,
      ).toISOString(),
      pendingPlan: null,
    };
    this.write(s);
    return s;
  }

  getPlans(): Promise<PlansView> {
    return this.rt.call('billing.plans', () => ({
      current: this.current(),
      offers: [...MOCK_PLAN_OFFERS],
    }));
  }

  checkout(req: CheckoutRequest, ctx: WriteContext): Promise<CheckoutResult> {
    return this.idem.run(`billing.checkout:${ctx.idempotencyKey}`, () =>
      this.rt.call('billing.checkout', (): CheckoutResult => {
        const { plan } = CheckoutRequest.parse(req);
        if (!isPaid(plan))
          throw new AppError('VALIDATION_FAILED', {
            fieldErrors: { plan: ['Paid plans only'] },
          });
        if (this.mode === 'pending') {
          this.write({ ...this.read(), pendingPlan: plan });
          return {
            status: 'pending',
            paymentUrl: `https://pay.mock.invalid/checkout/${this.ids.uuid()}`,
          };
        }
        this.activate(plan);
        return { status: 'approved', subscription: this.current() };
      }),
    );
  }

  reset(): void {
    this.store.remove(KEY);
    this.mode = 'approve';
  }
}
