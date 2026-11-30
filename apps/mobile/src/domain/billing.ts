import type { WriteContext } from './ports';
import type {
  CheckoutRequest,
  CheckoutResult,
  Plan,
  PlanOffer,
  PlansView,
  Subscription,
} from '@saksham/contracts';

/**
 * Plans and checkout (contracts `billing.ts`, ADR 0020). Until a payment provider is
 * approved the backend approves at once; a real provider returns `pending` with a payment
 * link. The app handles both, so the provider swap needs no UI change.
 */
export interface BillingService {
  /** `GET /v1/billing/plans` */
  getPlans(): Promise<PlansView>;
  /** `POST /v1/billing/checkout` (paid plans only, with an Idempotency-Key). */
  checkout(req: CheckoutRequest, ctx: WriteContext): Promise<CheckoutResult>;
}

export const PLAN_ORDER: readonly Plan[] = ['free', 'plus', 'society', 'business'];

export function isPaid(plan: Plan): plan is CheckoutRequest['plan'] {
  return plan !== 'free';
}

/** 0–1 of this month's allowance. */
export function usageFraction(sub: Subscription): number {
  return Math.min(1, sub.usedThisMonth / sub.monthlyComplaints);
}

export function remainingThisMonth(sub: Subscription): number {
  return Math.max(0, sub.monthlyComplaints - sub.usedThisMonth);
}

export type OfferAction = 'current' | 'buy' | 'included';

/** What each offer card offers: the current plan, a purchase, or nothing (free). */
export function offerAction(offer: PlanOffer, current: Subscription): OfferAction {
  if (offer.plan === current.plan) return 'current';
  return isPaid(offer.plan) ? 'buy' : 'included';
}

/** Offers in display order. */
export function sortOffers(offers: readonly PlanOffer[]): PlanOffer[] {
  return [...offers].sort(
    (a, b) => PLAN_ORDER.indexOf(a.plan) - PLAN_ORDER.indexOf(b.plan),
  );
}
