import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, RefreshControl } from 'react-native';

import { offerAction, sortOffers } from '@domain';
import { errorMessageKey } from '@lib/errors';
import { formatDate, formatInr } from '@lib/format';
import { useServices } from '@lib/services';
import {
  Banner,
  ErrorState,
  LoadingState,
  Screen,
  ScreenHeader,
  Section,
  useTheme,
} from '@ui';

import { PlanCard } from '../components/PlanCard';
import { UsageCard } from '../components/UsageCard';
import { useCheckout } from '../hooks/useCheckout';

import type { CheckoutRequest, PlanOffer } from '@saksham/contracts';

export interface PlansScreenProps {
  onBack: () => void;
}

/**
 * Plans and Buy: usage this month, the current plan and its expiry, and the offers. Buying
 * asks once, then confirms; with a real provider it waits for the payment page.
 */
export function PlansScreen({ onBack }: PlansScreenProps) {
  const { t, i18n } = useTranslation(['billing', 'common', 'errors']);
  const theme = useTheme();
  const { mock } = useServices();
  const { plans, state, buy, buying, error } = useCheckout();
  const [buyingPlan, setBuyingPlan] = useState<string | null>(null);

  const confirm = (offer: PlanOffer & { plan: CheckoutRequest['plan'] }) => {
    const name = t(`plans.${offer.plan}.name`);
    Alert.alert(
      t('confirm.title', { plan: name }),
      t('confirm.message', {
        price: formatInr(offer.priceInr, i18n.language),
        days: offer.periodDays,
        count: offer.monthlyComplaints,
      }),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('confirm.action'),
          onPress: () => {
            setBuyingPlan(offer.plan);
            buy(offer.plan);
          },
        },
      ],
    );
  };

  const header = (
    <ScreenHeader
      title={t('title')}
      subtitle={t('subtitle')}
      onBack={onBack}
      backLabel={t('common:actions.back')}
    />
  );

  if (plans.isPending) {
    return (
      <Screen header={header}>
        <LoadingState label={t('loading')} />
      </Screen>
    );
  }
  if (!plans.data) {
    return (
      <Screen header={header}>
        <ErrorState
          title={t('errors:loadFailed')}
          message={t(errorMessageKey(plans.error))}
          retryLabel={t('common:actions.retry')}
          onRetry={() => void plans.refetch()}
        />
      </Screen>
    );
  }

  const view = plans.data;
  return (
    <Screen
      testID="plans-screen"
      scroll
      header={header}
      refreshControl={
        <RefreshControl
          refreshing={plans.isRefetching}
          onRefresh={() => void plans.refetch()}
          tintColor={theme.colors.accentText}
        />
      }
    >
      {state.kind === 'done' ? (
        <Banner
          testID="plans-success"
          tone="success"
          title={t('success', {
            plan: t(`plans.${state.plan}.name`),
            date: state.validUntil ? formatDate(state.validUntil, i18n.language) : '',
          })}
        />
      ) : null}
      {state.kind === 'pending' ? (
        <Banner
          testID="plans-pending"
          tone="info"
          icon="clock"
          title={t('pending.title')}
          message={t('pending.message')}
          actionLabel={t('pending.refresh')}
          onAction={() => void plans.refetch()}
        />
      ) : null}
      {error ? <Banner tone="danger" title={t(errorMessageKey(error))} /> : null}
      <UsageCard subscription={view.current} />
      <Section variant="plain" title={t('offersTitle')}>
        {sortOffers(view.offers).map(offer => (
          <PlanCard
            key={offer.plan}
            offer={offer}
            action={offerAction(offer, view.current)}
            disabled={buying || state.kind === 'pending'}
            loading={buying && buyingPlan === offer.plan}
            onBuy={() => {
              if (offer.plan !== 'free') confirm({ ...offer, plan: offer.plan });
            }}
          />
        ))}
      </Section>
      {mock ? <Banner tone="accent" icon="info" title={t('testMode')} /> : null}
    </Screen>
  );
}
