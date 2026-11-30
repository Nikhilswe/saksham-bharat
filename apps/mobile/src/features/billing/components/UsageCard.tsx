import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { remainingThisMonth, usageFraction } from '@domain';
import { formatDate } from '@lib/format';
import { Chip, ProgressBar, Section, Text, useTheme } from '@ui';

import type { Subscription } from '@saksham/contracts';

/** This month's usage ("2 of 5 reports used") and the current plan with its expiry. */
export function UsageCard({ subscription }: { subscription: Subscription }) {
  const { t, i18n } = useTranslation('billing');
  const theme = useTheme();
  const left = remainingThisMonth(subscription);
  const full = left === 0;
  return (
    <Section
      testID="plans-usage"
      title={t('usage.title')}
      icon="reports"
      elevation="raised"
    >
      <View style={[styles.row, { gap: theme.spacing.sm }]}>
        <Text variant="title2" style={styles.grow} testID="plans-usage-count">
          {t('usage.count', {
            used: subscription.usedThisMonth,
            limit: subscription.monthlyComplaints,
          })}
        </Text>
      </View>
      <ProgressBar
        value={usageFraction(subscription)}
        accessibilityLabel={t('usage.label')}
      />
      <Text
        variant="callout"
        color={full ? theme.colors.status.warning.fg : theme.colors.textSecondary}
      >
        {full ? t('usage.none') : t('usage.left', { count: left })}
      </Text>
      <View style={[styles.row, { gap: theme.spacing.sm }]}>
        <Chip
          testID="plans-current"
          tone="accent"
          icon="check"
          label={`${t('current.label')}: ${t(`plans.${subscription.plan}.name`)}`}
        />
        <Text variant="footnote" tone="secondary" style={styles.grow}>
          {subscription.validUntil
            ? t('current.validUntil', {
                date: formatDate(subscription.validUntil, i18n.language),
              })
            : t('current.free')}
        </Text>
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  grow: { flexShrink: 1 },
});
