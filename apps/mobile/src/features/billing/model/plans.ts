import type { CheckoutResult, Plan, PlansView } from '@saksham/contracts';

/**
 * Where a purchase stands. `pending` covers real providers: the citizen pays in the browser,
 * and the plan is checked again when they come back.
 */
export type PurchaseState =
  | { kind: 'idle' }
  | { kind: 'pending'; plan: Plan; paymentUrl: string }
  | { kind: 'done'; plan: Plan; validUntil: string | null };

export function afterCheckout(plan: Plan, result: CheckoutResult): PurchaseState {
  return result.status === 'approved'
    ? {
        kind: 'done',
        plan: result.subscription.plan,
        validUntil: result.subscription.validUntil,
      }
    : { kind: 'pending', plan, paymentUrl: result.paymentUrl };
}

/** A pending purchase is done once the fetched plans show the bought plan. */
export function settle(state: PurchaseState, view: PlansView | undefined): PurchaseState {
  if (state.kind !== 'pending' || view?.current.plan !== state.plan) return state;
  return { kind: 'done', plan: view.current.plan, validUntil: view.current.validUntil };
}

/** The quota error (HTTP 402) is the one that offers the Plans screen. */
export function isQuotaError(code: string | undefined): boolean {
  return code === 'QUOTA_EXCEEDED';
}
