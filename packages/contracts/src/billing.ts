import { z } from 'zod';

import { Timestamp } from './common';

/**
 * Plans and checkout (ADR 0020). Until a payment provider is approved, checkout uses a mock
 * that approves immediately; a real provider will return `pending` with a payment link instead,
 * so the app already handles both.
 */
export const Plan = z.enum(['free', 'plus', 'society', 'business']);
export type Plan = z.infer<typeof Plan>;

export const PlanOffer = z.object({
  plan: Plan,
  monthlyComplaints: z.number().int().positive(),
  /** Whole rupees per period; 0 for the free plan. */
  priceInr: z.number().int().nonnegative(),
  periodDays: z.number().int().positive(),
});
export type PlanOffer = z.infer<typeof PlanOffer>;

export const Subscription = z.object({
  plan: Plan,
  /** When a paid plan lapses back to free; null on the free plan. */
  validUntil: Timestamp.nullable(),
  monthlyComplaints: z.number().int().positive(),
  usedThisMonth: z.number().int().nonnegative(),
});
export type Subscription = z.infer<typeof Subscription>;

export const PlansView = z.object({ current: Subscription, offers: z.array(PlanOffer) });
export type PlansView = z.infer<typeof PlansView>;

export const CheckoutRequest = z.object({
  plan: Plan.exclude(['free']),
});
export type CheckoutRequest = z.infer<typeof CheckoutRequest>;

export const CheckoutResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('approved'), subscription: Subscription }),
  z.object({ status: z.literal('pending'), paymentUrl: z.url() }),
]);
export type CheckoutResult = z.infer<typeof CheckoutResult>;
