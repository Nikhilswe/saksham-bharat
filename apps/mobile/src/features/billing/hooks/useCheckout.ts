import { useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { queryKeys, usePlans, useQueryClient, useWriteMutation } from '@lib/queries';
import { useServices } from '@lib/services';

import { afterCheckout, settle, type PurchaseState } from '../model/plans';

import type { CheckoutRequest, PlansView } from '@saksham/contracts';

/**
 * Buys a plan. Approved purchases update the cached plans at once; pending ones open the
 * payment page and re-check the plan whenever the app returns to the foreground.
 * Both the attempt and the purchase are audited under one correlation ID.
 */
export function useCheckout() {
  const { billing, audit } = useServices();
  const client = useQueryClient();
  const plans = usePlans();
  const [state, setState] = useState<PurchaseState>({ kind: 'idle' });

  const mutation = useWriteMutation(
    async (plan: CheckoutRequest['plan'], ctx) => {
      const before = plans.data?.current.plan ?? 'free';
      audit.record({
        type: 'billing.checkout_started',
        subject: { kind: 'subscription', id: plan },
        correlationId: ctx.correlationId,
        screen: 'Plans',
      });
      const result = await billing.checkout({ plan }, ctx);
      if (result.status === 'approved') {
        audit.record({
          type: 'billing.plan_purchased',
          subject: { kind: 'subscription', id: plan },
          correlationId: ctx.correlationId,
          changes: [{ field: 'plan', before, after: result.subscription.plan }],
          metadata: { validUntil: result.subscription.validUntil ?? '' },
          screen: 'Plans',
        });
        client.setQueryData<PlansView>(queryKeys.plans, old =>
          old ? { ...old, current: result.subscription } : old,
        );
      }
      void audit.flush();
      return { plan, result };
    },
    {
      retry: false,
      onSuccess: ({ plan, result }) => {
        setState(afterCheckout(plan, result));
        if (result.status === 'pending') void Linking.openURL(result.paymentUrl);
      },
    },
  );

  // Back from the payment page: fetch the plan again.
  const { refetch } = plans;
  const pending = state.kind === 'pending';
  useEffect(() => {
    if (!pending) return;
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active') void refetch();
    });
    return () => {
      sub.remove();
    };
  }, [pending, refetch]);

  const settled = settle(state, plans.data);
  return {
    plans,
    state: settled,
    buy: mutation.run,
    buying: mutation.isPending,
    error: mutation.error,
  };
}
