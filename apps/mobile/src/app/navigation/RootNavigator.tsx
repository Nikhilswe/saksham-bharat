import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { hasRequiredConsent } from '@saksham/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConsent, useSession } from '@lib/queries';
import { useSettings } from '@lib/settings';
import { ErrorState, LoadingState, Screen } from '@ui';
import { GalleryScreen } from '@ui/gallery';

import { devToolsEnabled } from '../config';

import * as R from './routes';
import { TabBar } from './TabBar';

import type { RootStackParamList, TabParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

export type GateStage =
  'loading' | 'error' | 'signedOut' | 'consent' | 'permissions' | 'ready';

/**
 * The app is gated (M3.5): sign in, then current consent for every required purpose,
 * then permission priming once. Withdrawing required consent later returns here.
 */
export function useGateStage(): { stage: GateStage; retry: () => void } {
  const session = useSession();
  const consent = useConsent();
  const primed = useSettings(s => s.permissionsPrimed);
  const retry = () => {
    void session.refetch();
    void consent.refetch();
  };
  if (session.isPending || (session.data && consent.isPending))
    return { stage: 'loading', retry };
  // A failed background refetch must not lock out a citizen whose data is cached
  // (e.g. a cold start offline); only a missing answer is an error.
  if (session.isError && session.data === undefined) return { stage: 'error', retry };
  if (!session.data) return { stage: 'signedOut', retry };
  if (!consent.data) return { stage: 'error', retry };
  if (!hasRequiredConsent(consent.data.records, consent.data.notices))
    return { stage: 'consent', retry };
  if (!primed) return { stage: 'permissions', retry };
  return { stage: 'ready', retry };
}

function Tabs() {
  return (
    <Tab.Navigator
      tabBar={props => <TabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Home" component={R.HomeRoute} />
      <Tab.Screen name="Reports" component={R.ReportsRoute} />
      <Tab.Screen name="Schemes" component={R.SchemesRoute} />
      <Tab.Screen name="Profile" component={R.ProfileRoute} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { t } = useTranslation(['common', 'errors']);
  const { stage, retry } = useGateStage();
  // Read once per sign-out, so choosing a language mid-flow doesn't reorder the stack.
  const [languageChosen] = useState(() => useSettings.getState().language !== null);

  if (stage === 'loading') {
    return (
      <Screen testID="app-loading">
        <LoadingState label={t('common:states.loading')} />
      </Screen>
    );
  }
  if (stage === 'error') {
    return (
      <Screen testID="app-error">
        <ErrorState
          title={t('errors:loadFailed')}
          message={t('errors:UNKNOWN')}
          retryLabel={t('common:actions.retry')}
          onRetry={retry}
        />
      </Screen>
    );
  }

  return (
    <Stack.Navigator
      screenOptions={{ headerShown: false, animation: 'slide_from_right' }}
    >
      {stage === 'signedOut' ? (
        // A citizen who already chose a language (e.g. after signing out) starts at the
        // number; the stack starts at the group's first screen.
        <Stack.Group>
          {languageChosen ? null : (
            <Stack.Screen name="Language" component={R.LanguageRoute} />
          )}
          <Stack.Screen name="Phone" component={R.PhoneRoute} />
          <Stack.Screen name="Otp" component={R.OtpRoute} />
          {languageChosen ? (
            <Stack.Screen name="Language" component={R.LanguageRoute} />
          ) : null}
        </Stack.Group>
      ) : stage === 'consent' ? (
        <Stack.Screen name="Consent" component={R.ConsentRoute} />
      ) : stage === 'permissions' ? (
        <Stack.Screen name="Permissions" component={R.PermissionsRoute} />
      ) : (
        <Stack.Group>
          <Stack.Screen name="Tabs" component={Tabs} />
          <Stack.Screen name="Complaint" component={R.ComplaintRoute} />
          <Stack.Screen name="DraftReview" component={R.DraftReviewRoute} />
          <Stack.Screen name="ConsentSettings" component={R.ConsentSettingsRoute} />
          <Stack.Screen name="Plans" component={R.PlansRoute} />
          <Stack.Group
            screenOptions={{
              presentation: 'fullScreenModal',
              animation: 'slide_from_bottom',
            }}
          >
            <Stack.Screen name="CaptureVideo" component={R.CaptureVideoRoute} />
            <Stack.Screen name="CaptureVoice" component={R.CaptureVoiceRoute} />
          </Stack.Group>
          <Stack.Group
            screenOptions={{ presentation: 'modal', animation: 'slide_from_bottom' }}
          >
            <Stack.Screen name="EditDraft" component={R.EditDraftRoute} />
            <Stack.Screen name="AskUpdate" component={R.AskUpdateRoute} />
          </Stack.Group>
          {devToolsEnabled ? (
            <Stack.Screen name="Gallery" component={GalleryScreen} />
          ) : null}
        </Stack.Group>
      )}
    </Stack.Navigator>
  );
}
