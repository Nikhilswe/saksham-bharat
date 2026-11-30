import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavBar, useTheme, type NavItem } from '@ui';

import type { TabParamList } from './types';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

type TabKey = keyof TabParamList;

/** React Navigation's tab bar, drawn by the design system's floating `NavBar`. */
export function TabBar({ state, navigation }: BottomTabBarProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const items: NavItem<TabKey>[] = [
    { key: 'Home', label: t('nav.home'), icon: 'home' },
    { key: 'Reports', label: t('nav.reports'), icon: 'reports' },
    { key: 'Schemes', label: t('nav.schemes'), icon: 'schemes' },
    { key: 'Profile', label: t('nav.profile'), icon: 'profile' },
  ];
  const active = state.routes[state.index]?.name as TabKey;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.float,
        {
          left: theme.layout.gutter,
          right: theme.layout.gutter,
          bottom: Math.max(insets.bottom, theme.spacing.lg),
        },
      ]}
    >
      <NavBar
        testID="tab-bar"
        items={items}
        activeKey={active}
        onSelect={key => {
          const route = state.routes.find(r => r.name === key);
          if (!route) return;
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (key !== active && !event.defaultPrevented) navigation.navigate(key);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ float: { position: 'absolute' } });
