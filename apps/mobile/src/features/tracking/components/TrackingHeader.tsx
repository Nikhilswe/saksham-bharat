import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { categoryMeta, slaState, statusTone } from '@domain';
import { useSlaLabel } from '@lib/complaintCopy';
import { Chip, GlassCard, Text, ToneBadge, useTheme } from '@ui';

import { slaTone } from '../model/tracking';

import type { Complaint } from '@saksham/contracts';

export interface TrackingHeaderProps {
  complaint: Complaint;
  now: Date;
}

/** Header card: reference, title, ward and department, status and SLA chips. */
export function TrackingHeader({ complaint, now }: TrackingHeaderProps) {
  const { t } = useTranslation(['tracking', 'common']);
  const theme = useTheme();
  const slaText = useSlaLabel();
  const draft = complaint.draft;
  const meta = categoryMeta(draft?.category ?? null);
  const sla = slaState(complaint.slaDueAt, complaint.status, now);
  const slaLabel = slaText(sla);
  const tone = slaTone(sla);

  return (
    <GlassCard testID="tracking-header" elevation="raised" radius="xxl" padding="xl">
      <View style={{ gap: theme.spacing.md }}>
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <ToneBadge tone={meta.tone} icon={meta.glyph} size={52} />
          <View style={[styles.grow, { gap: theme.spacing.xxs }]}>
            <Text variant="caption" tone="secondary" testID="tracking-ref">
              {t('complaint.reference', { ref: complaint.publicRef })}
            </Text>
            <Text variant="title2" accessibilityRole="header">
              {draft?.title ?? t(`common:status.${complaint.status}`)}
            </Text>
          </View>
        </View>
        {draft ? (
          <Text variant="callout" tone="secondary">
            {t('complaint.place', {
              ward: draft.place.ward ?? draft.place.city ?? '',
              department: draft.department.name,
            })}
          </Text>
        ) : null}
        <View style={[styles.chips, { gap: theme.spacing.sm }]}>
          <Chip
            testID="tracking-status"
            label={t(`common:status.${complaint.status}`)}
            tone={statusTone(complaint.status)}
          />
          {slaLabel && tone ? (
            <Chip testID="tracking-sla" label={slaLabel} tone={tone} icon="clock" />
          ) : null}
        </View>
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
});
