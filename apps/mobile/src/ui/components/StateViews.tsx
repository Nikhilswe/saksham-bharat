import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

interface StateViewProps {
  icon: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone: 'neutral' | 'danger';
  testID?: string;
}

function StateView({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  tone,
  testID,
}: StateViewProps) {
  const theme = useTheme();
  const badge = tone === 'danger' ? theme.colors.status.danger : theme.colors.tile.sky;
  return (
    <View
      testID={testID}
      accessibilityLiveRegion={tone === 'danger' ? 'polite' : 'none'}
      style={[styles.root, { gap: theme.spacing.md, padding: theme.spacing.xxl }]}
    >
      <View
        style={[
          styles.badge,
          { backgroundColor: badge.bg, borderRadius: theme.radius.xl },
        ]}
      >
        <Icon name={icon} color={badge.fg} size={28} />
      </View>
      <Text variant="title2" align="center" accessibilityRole="header">
        {title}
      </Text>
      {message ? (
        <Text variant="callout" tone="secondary" align="center">
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant={tone === 'danger' ? 'primary' : 'secondary'}
          size="sm"
          icon={tone === 'danger' ? 'refresh' : undefined}
        />
      ) : null}
    </View>
  );
}

export interface EmptyStateProps {
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
}

export function EmptyState({ icon = 'inbox', ...props }: EmptyStateProps) {
  return <StateView icon={icon} tone="neutral" {...props} />;
}

export interface ErrorStateProps {
  title: string;
  message?: string;
  retryLabel: string;
  onRetry: () => void;
  testID?: string;
}

export function ErrorState({ retryLabel, onRetry, ...props }: ErrorStateProps) {
  return (
    <StateView
      icon="alert"
      tone="danger"
      actionLabel={retryLabel}
      onAction={onRetry}
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center' },
  badge: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
});
