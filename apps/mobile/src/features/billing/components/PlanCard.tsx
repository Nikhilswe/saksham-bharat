import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { formatInr } from '@lib/format';
import { Button, Chip, GlassCard, Text, ToneBadge, useTheme, type IconName } from '@ui';

import type { OfferAction } from '@domain';
import type { PlanOffer } from '@saksham/contracts';

export interface PlanCardProps {
  offer: PlanOffer;
  action: OfferAction;
  onBuy: () => void;
  /** Another purchase is in flight. */
  disabled?: boolean;
  loading?: boolean;
}

const ICON: Record<PlanOffer['plan'], IconName> = {
  free: 'profile',
  plus: 'sparkle',
  society: 'home',
  business: 'grid',
};

/** One plan: name, who it's for, allowance, price, and Buy (or "Your plan"). */
export function PlanCard({
  offer,
  action,
  onBuy,
  disabled = false,
  loading = false,
}: PlanCardProps) {
  const { t, i18n } = useTranslation('billing');
  const theme = useTheme();
  const name = t(`plans.${offer.plan}.name`);
  const price =
    offer.priceInr === 0
      ? t('priceFree')
      : t('price', {
          price: formatInr(offer.priceInr, i18n.language),
          days: offer.periodDays,
        });
  return (
    <GlassCard
      testID={`plan-${offer.plan}`}
      elevation={action === 'current' ? 'raised' : 'low'}
      radius="xl"
      padding="lg"
    >
      <View style={{ gap: theme.spacing.md }}>
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <ToneBadge
            tone={action === 'current' ? 'accent' : 'neutral'}
            icon={ICON[offer.plan]}
          />
          <View style={[styles.grow, { gap: theme.spacing.xxs }]}>
            <Text variant="headline" accessibilityRole="header">
              {name}
            </Text>
            <Text variant="footnote" tone="secondary">
              {t(`plans.${offer.plan}.body`)}
            </Text>
          </View>
          {action === 'current' ? (
            <Chip tone="accent" icon="check" label={t('currentBadge')} />
          ) : null}
        </View>
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          <Text variant="body" style={styles.grow}>
            {t('perMonth', { count: offer.monthlyComplaints })}
          </Text>
          <Text variant="headline" testID={`plan-${offer.plan}-price`}>
            {price}
          </Text>
        </View>
        {action === 'buy' ? (
          <Button
            testID={`plan-${offer.plan}-buy`}
            label={t('buy', { plan: name })}
            size="sm"
            fullWidth
            disabled={disabled}
            loading={loading}
            onPress={onBuy}
          />
        ) : null}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
});
