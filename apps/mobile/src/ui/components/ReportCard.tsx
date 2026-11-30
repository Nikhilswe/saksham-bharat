import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Chip } from './Chip';
import { GlassCard } from './GlassCard';
import { ProgressBar } from './ProgressBar';
import { Skeleton } from './Skeleton';
import { Text } from './Text';
import { ToneBadge } from './ToneBadge';

import type { StatusTone, TileTone } from '../theme/tokens/colors';
import type { IconName } from './Icon';

export interface ReportCardProps {
  title: string;
  /** Reference and place, e.g. "SB-2026-04811 · Ward 14". */
  meta: string;
  statusLabel: string;
  statusTone: StatusTone;
  /** Secondary line under the progress bar, e.g. "Updated 2 hours ago". */
  detail?: string;
  icon: IconName;
  tone: TileTone;
  /** 0–1. */
  progress: number;
  progressLabel: string;
  onPress: () => void;
  accessibilityHint?: string;
  testID?: string;
}

/** A complaint in a list: category badge, title, status chip and progress. One tap target. */
export function ReportCard({
  title,
  meta,
  statusLabel,
  statusTone,
  detail,
  icon,
  tone,
  progress,
  progressLabel,
  onPress,
  accessibilityHint,
  testID,
}: ReportCardProps) {
  const theme = useTheme();
  return (
    <GlassCard
      testID={testID}
      onPress={onPress}
      elevation="raised"
      radius="xl"
      padding="lg"
      accessibilityLabel={[title, statusLabel, meta, detail].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
    >
      <View style={{ gap: theme.spacing.md }}>
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <ToneBadge tone={tone} icon={icon} />
          <View style={[styles.grow, { gap: theme.spacing.xxs }]}>
            <Text variant="headline" numberOfLines={2}>
              {title}
            </Text>
            <Text variant="footnote" tone="secondary" numberOfLines={1}>
              {meta}
            </Text>
          </View>
        </View>
        <ProgressBar
          value={progress}
          accessibilityLabel={progressLabel}
          tone={statusTone === 'success' ? 'success' : 'accent'}
        />
        <View style={[styles.footer, { gap: theme.spacing.sm }]}>
          <Chip label={statusLabel} tone={statusTone} />
          {detail ? (
            <Text
              variant="caption"
              tone="secondary"
              numberOfLines={1}
              style={styles.shrink}
            >
              {detail}
            </Text>
          ) : null}
        </View>
      </View>
    </GlassCard>
  );
}

/** Placeholder with the same footprint, for loading lists. */
export function ReportCardSkeleton() {
  const theme = useTheme();
  return (
    <GlassCard elevation="low" radius="xl" padding="lg">
      <View style={{ gap: theme.spacing.md }}>
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <Skeleton width={44} height={44} radius="md" />
          <View style={[styles.grow, { gap: theme.spacing.sm }]}>
            <Skeleton height={16} width="80%" radius="sm" />
            <Skeleton height={12} width="50%" radius="sm" />
          </View>
        </View>
        <Skeleton height={6} radius="pill" />
        <Skeleton height={24} width={110} radius="pill" />
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
});
