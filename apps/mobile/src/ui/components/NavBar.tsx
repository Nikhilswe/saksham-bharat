import { Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

import { GlassCard } from './GlassCard';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface NavItem<K extends string = string> {
  key: K;
  label: string;
  icon: IconName;
}

export interface NavBarProps<K extends string> {
  items: NavItem<K>[];
  activeKey: K;
  onSelect: (key: K) => void;
  testID?: string;
}

/**
 * Floating, translucent, pill-shaped bottom navigation with an active-state pill.
 * Presentational: React Navigation's tab bar renders it (M4).
 */
export function NavBar<K extends string>({
  items,
  activeKey,
  onSelect,
  testID,
}: NavBarProps<K>) {
  const theme = useTheme();
  return (
    <GlassCard testID={testID} elevation="floating" radius="pill" padding="xs">
      <View
        accessibilityRole="tablist"
        style={[styles.row, { height: theme.layout.navBarHeight - theme.spacing.xs * 2 }]}
      >
        {items.map(item => {
          const active = item.key === activeKey;
          const color = active ? theme.colors.textPrimary : theme.colors.textSecondary;
          return (
            <Pressable
              key={item.key}
              testID={testID ? `${testID}-${item.key}` : undefined}
              onPress={() => {
                onSelect(item.key);
              }}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              style={[
                styles.item,
                {
                  borderRadius: theme.radius.pill,
                  minWidth: theme.layout.minTouchTarget + theme.spacing.xl,
                  gap: theme.spacing.xxs,
                },
                active && { backgroundColor: theme.colors.navActive },
              ]}
            >
              <Icon name={item.icon} color={color} size={22} />
              <Text variant="label" color={color} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-around' },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
