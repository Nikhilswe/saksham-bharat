import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface Option<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
}

export interface OptionGroupProps<V extends string> {
  /** Group label, read before the options. */
  label: string;
  options: Option<V>[];
  value: V | null;
  onChange: (value: V) => void;
  /** `chips` wraps inline (priority, theme); `list` stacks rows (category, department). */
  layout?: 'chips' | 'list';
  testID?: string;
}

/** Single-select picker built from radio semantics. Every option stays visible, so no hidden menu. */
export function OptionGroup<V extends string>({
  label,
  options,
  value,
  onChange,
  layout = 'chips',
  testID,
}: OptionGroupProps<V>) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="footnote" tone="secondary">
        {label}
      </Text>
      <View
        testID={testID}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[
          layout === 'chips' ? styles.wrap : styles.stack,
          { gap: theme.spacing.sm },
        ]}
      >
        {options.map(option => {
          const selected = option.value === value;
          const fg = selected ? colors.textPrimary : colors.textSecondary;
          return (
            <Pressable
              key={option.value}
              testID={testID ? `${testID}-${option.value}` : undefined}
              onPress={() => {
                onChange(option.value);
              }}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected }}
              style={[
                styles.option,
                {
                  minHeight: theme.layout.minTouchTarget,
                  paddingHorizontal: theme.spacing.lg,
                  gap: theme.spacing.sm,
                  borderRadius: layout === 'chips' ? theme.radius.pill : theme.radius.md,
                  backgroundColor: selected ? colors.navActive : colors.surface,
                  borderColor: selected ? colors.navActive : colors.hairline,
                },
              ]}
            >
              {option.icon && <Icon name={option.icon} color={fg} size={18} />}
              <Text variant="callout" color={fg} style={layout === 'list' && styles.grow}>
                {option.label}
              </Text>
              {layout === 'list' && selected && (
                <Icon name="check" color={fg} size={18} />
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  stack: { flexDirection: 'column' },
  option: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  grow: { flex: 1 },
});
