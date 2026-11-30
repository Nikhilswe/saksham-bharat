import {
  DarkTheme,
  DefaultTheme,
  createNavigationContainerRef,
  getActionFromState,
  getStateFromPath,
  NavigationContainer,
  type Theme as NavTheme,
} from '@react-navigation/native';
import { type QueryClient } from '@tanstack/react-query';
import {
  PersistQueryClientProvider,
  type Persister,
} from '@tanstack/react-query-persist-client';
import { useEffect, useMemo, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { AppState, Linking, Platform, Settings, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createI18n, deviceLanguage, languageInfo } from '@lib/i18n';
import { ServicesProvider } from '@lib/services';
import { useSettings } from '@lib/settings';
import { kvStore } from '@lib/storage';
import { ThemeProvider, useTheme } from '@ui';

import pkg from '../../package.json';

import { appConfig, devToolsEnabled } from './config';
import { applySeed, parseSeedUrl } from './dev/devLinks';
import { createContainer } from './di/container';
import { linking } from './navigation/linking';
import { RootNavigator } from './navigation/RootNavigator';
import {
  CACHE_MAX_AGE_MS,
  createQueryClient,
  createQueryPersister,
  shouldPersistQuery,
  wireOnlineManager,
} from './query';

import type { Services } from '@domain';
import type { i18n as I18n } from 'i18next';

export { isGalleryEnabled } from './config';

export interface AppProps {
  /** Tests inject fakes; the app builds the container from the flavor config. */
  services?: Services;
  queryClient?: QueryClient;
  /** Where the query cache persists; `null` keeps it in memory (tests). */
  persister?: Persister | null;
  i18n?: I18n;
}

/**
 * Composition root: DI container, server-state cache, i18n, theme and navigation.
 * Theme and language follow the settings store (Profile overrides) or the device.
 */
export default function App({
  services: injected,
  queryClient: injectedClient,
  persister: injectedPersister,
  i18n: injectedI18n,
}: AppProps = {}) {
  const [services] = useState(() => injected ?? createContainer(appConfig));
  const [queryClient] = useState(() => injectedClient ?? createQueryClient());
  const [persister] = useState(() =>
    injectedPersister === undefined ? createQueryPersister(kvStore()) : injectedPersister,
  );
  const [i18n] = useState(
    () => injectedI18n ?? createI18n(useSettings.getState().language ?? deviceLanguage()),
  );

  useEffect(() => wireOnlineManager(services.mock), [services]);

  // Audit events queue offline; send them whenever the app comes to the foreground.
  useEffect(() => {
    void services.audit.flush();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void services.audit.flush();
    });
    return () => {
      sub.remove();
    };
  }, [services]);

  // Dev builds only: `saksham://dev/seed?…` puts the mocks into a known state.
  useEffect(() => {
    if (!devToolsEnabled) return;
    const handle = (url: string | null | undefined) => {
      const request = url ? parseSeedUrl(url) : null;
      if (!request) return;
      applySeed(request, services, queryClient)
        .then(open => {
          // Let the gate re-render with the new session before routing.
          if (open) {
            setTimeout(() => {
              openPath(open);
            }, 400);
          }
        })
        .catch((error: unknown) => {
          services.analytics.track({
            name: 'dev_seed_failed',
            props: { error: String(error) },
          });
        });
    };
    void Linking.getInitialURL().then(handle);
    // iOS: `xcrun simctl launch … -SakshamDevSeed 'saksham://dev/seed?…'` (no URL prompt).
    if (Platform.OS === 'ios')
      handle(Settings.get('SakshamDevSeed') as string | undefined);
    const sub = Linking.addEventListener('url', ({ url }) => {
      handle(url);
    });
    return () => {
      sub.remove();
    };
  }, [queryClient, services]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <ServicesProvider services={services}>
            <PersistQueryClientProvider
              client={queryClient}
              persistOptions={{
                persister: persister ?? memoryPersister,
                maxAge: CACHE_MAX_AGE_MS,
                // A new app version starts with a fresh cache (shapes may have changed).
                buster: pkg.version,
                dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
              }}
              // Writes queued offline go out once the cache is back.
              onSuccess={() => void queryClient.resumePausedMutations()}
            >
              <I18nextProvider i18n={i18n}>
                <ThemedApp i18n={i18n} />
              </I18nextProvider>
            </PersistQueryClientProvider>
          </ServicesProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function ThemedApp({ i18n }: { i18n: I18n }) {
  const theme = useSettings(s => s.theme);
  const chosen = useSettings(s => s.language);
  const language = chosen ?? deviceLanguage();

  useEffect(() => {
    if (i18n.language !== language) void i18n.changeLanguage(language);
  }, [i18n, language]);

  const script = languageInfo(language).script === 'devanagari' ? 'devanagari' : 'latin';
  return (
    <ThemeProvider preference={theme} script={script}>
      <Navigation />
    </ThemeProvider>
  );
}

function Navigation() {
  const theme = useTheme();
  // Match the navigator's own colours to ours so no white flashes between screens.
  const navTheme = useMemo<NavTheme>(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: theme.colors.background,
        card: theme.colors.surface,
        text: theme.colors.textPrimary,
        border: theme.colors.hairline,
        primary: theme.colors.accentText,
      },
    };
  }, [theme]);
  return (
    <NavigationContainer ref={navigationRef} theme={navTheme} linking={linking}>
      <RootNavigator />
    </NavigationContainer>
  );
}

const navigationRef = createNavigationContainerRef();

/** No-op persister: the cache stays in memory (tests). */
const memoryPersister: Persister = {
  persistClient: () => undefined,
  restoreClient: () => undefined,
  removeClient: () => undefined,
};

/** Routes to a linking path in-process (dev seed), without a system URL prompt. */
function openPath(path: string) {
  const state = getStateFromPath(path, linking.config);
  const action = state ? getActionFromState(state, linking.config) : undefined;
  if (action && navigationRef.isReady()) navigationRef.dispatch(action);
}

const styles = StyleSheet.create({ root: { flex: 1 } });
