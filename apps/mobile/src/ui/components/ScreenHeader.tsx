import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { IconButton } from './IconButton';
import { Text } from './Text';

import type { IconName } from './Icon';
import type { ReactNode } from 'react';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  /** Shows a leading back (or close) button. */
  onBack?: () => void;
  backLabel?: string;
  backIcon?: Extract<IconName, 'back' | 'close'>;
  /** Trailing slot, e.g. an IconButton or a Chip. */
  right?: ReactNode;
  /** `large` for top-level screens, `compact` for pushed screens. */
  size?: 'large' | 'compact';
  testID?: string;
}

/** Title row at the top of a screen, with optional back button and trailing action. */
export function ScreenHeader({
  title,
  subtitle,
  onBack,
  backLabel,
  backIcon = 'back',
  right,
  size = 'compact',
  testID,
}: ScreenHeaderProps) {
  const theme = useTheme();
  return (
    <View testID={testID} style={[styles.row, { gap: theme.spacing.md }]}>
      {onBack && backLabel ? (
        <IconButton icon={backIcon} accessibilityLabel={backLabel} onPress={onBack} />
      ) : null}
      <View style={[styles.text, { gap: theme.spacing.xxs }]}>
        <Text
          variant={size === 'large' ? 'display' : 'title1'}
          accessibilityRole="header"
          numberOfLines={2}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text variant="callout" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1 },
});
