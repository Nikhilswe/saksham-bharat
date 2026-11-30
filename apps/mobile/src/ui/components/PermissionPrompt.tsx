import { StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Button } from './Button';
import { Section } from './Section';
import { Text } from './Text';
import { ToneBadge } from './ToneBadge';

import type { IconName } from './Icon';

export interface PermissionPromptProps {
  icon: IconName;
  title: string;
  message: string;
  /** Blocked permissions can only be changed in Settings. */
  blocked: boolean;
  blockedTitle: string;
  blockedMessage: string;
  allowLabel: string;
  settingsLabel: string;
  onAllow: () => void;
  onOpenSettings: () => void;
  testID?: string;
}

/** Explains a permission before the OS prompt, or how to turn it back on (Settings). */
export function PermissionPrompt({
  icon,
  title,
  message,
  blocked,
  blockedTitle,
  blockedMessage,
  allowLabel,
  settingsLabel,
  onAllow,
  onOpenSettings,
  testID,
}: PermissionPromptProps) {
  const theme = useTheme();
  return (
    <Section testID={testID}>
      <View
        style={[
          styles.body,
          { gap: theme.spacing.md, paddingVertical: theme.spacing.md },
        ]}
      >
        <ToneBadge tone="accent" icon={blocked ? 'lock' : icon} size={64} />
        <Text variant="title2" align="center" accessibilityRole="header">
          {blocked ? blockedTitle : title}
        </Text>
        <Text variant="callout" tone="secondary" align="center">
          {blocked ? blockedMessage : message}
        </Text>
        <Button
          testID={testID ? `${testID}-action` : undefined}
          label={blocked ? settingsLabel : allowLabel}
          onPress={blocked ? onOpenSettings : onAllow}
          fullWidth
        />
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({ body: { alignItems: 'center' } });
