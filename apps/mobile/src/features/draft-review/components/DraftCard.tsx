import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { categoryMeta, needsReview } from '@domain';
import { Banner, Button, Chip, GlassCard, Icon, Text, ToneBadge, useTheme } from '@ui';

import type { ComplaintDraft } from '@saksham/contracts';

export interface DraftCardProps {
  draft: ComplaintDraft;
  onEdit: () => void;
  /** Edit is unavailable while offline or submitting. */
  editDisabled?: boolean;
}

/** "Drafted by Saksham": title, description and the field chips, with Edit. */
export function DraftCard({ draft, onEdit, editDisabled = false }: DraftCardProps) {
  const { t } = useTranslation(['draft', 'common']);
  const theme = useTheme();
  const meta = categoryMeta(draft.category);
  const chips: { key: string; label: string; icon?: 'pin' | 'flag' }[] = [
    { key: 'category', label: t(`common:category.${draft.category}`) },
    { key: 'department', label: draft.department.name },
    ...(draft.place.ward
      ? [{ key: 'ward', label: draft.place.ward, icon: 'pin' as const }]
      : []),
    {
      key: 'priority',
      label: `${t('review.priority')}: ${t(`common:priority.${draft.priority}`)}`,
      icon: 'flag',
    },
  ];

  return (
    <GlassCard testID="draft-card" elevation="raised" radius="xxl" padding="xl">
      <View style={{ gap: theme.spacing.lg }}>
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          <Icon name="sparkle" color={theme.colors.accentText} size={18} />
          <Text variant="label" tone="accent" style={styles.grow}>
            {t('review.draftedBy')}
          </Text>
          <Button
            testID="draft-edit"
            label={t('common:actions.edit')}
            accessibilityHint={t('review.editHint')}
            icon="edit"
            size="sm"
            variant="secondary"
            disabled={editDisabled}
            onPress={onEdit}
          />
        </View>
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <ToneBadge tone={meta.tone} icon={meta.glyph} size={48} />
          <Text
            testID="draft-title"
            variant="title2"
            style={styles.grow}
            accessibilityRole="header"
          >
            {draft.title}
          </Text>
        </View>
        <Text testID="draft-description" variant="body">
          {draft.description}
        </Text>
        <View style={[styles.chips, { gap: theme.spacing.sm }]}>
          {chips.map(c => (
            <Chip
              key={c.key}
              testID={`draft-chip-${c.key}`}
              label={c.label}
              icon={c.icon}
              tone={c.key === 'category' ? 'accent' : 'neutral'}
            />
          ))}
        </View>
        {needsReview(draft) ? (
          <Banner
            tone="warning"
            title={t('review.lowConfidenceTitle')}
            message={t('review.lowConfidenceMessage')}
          />
        ) : null}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
});
