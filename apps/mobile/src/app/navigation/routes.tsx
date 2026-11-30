/**
 * Route wrappers: the only place that knows both the navigation graph and the
 * features. Each turns a feature screen's callbacks into typed navigation (ADR 0004).
 */
import { useNavigation } from '@react-navigation/native';

import { PlansScreen } from '@features/billing';
import { CaptureVideoScreen } from '@features/capture-video';
import { CaptureVoiceScreen } from '@features/capture-voice';
import { DraftReviewScreen, EditDraftScreen } from '@features/draft-review';
import { HomeScreen } from '@features/home';
import {
  ConsentScreen,
  LanguageScreen,
  OtpScreen,
  PermissionsScreen,
  PhoneScreen,
} from '@features/onboarding';
import { ConsentSettingsScreen, ProfileScreen } from '@features/profile';
import { SchemesScreen } from '@features/schemes';
import { AskUpdateScreen, ComplaintScreen, ReportsScreen } from '@features/tracking';

import pkg from '../../../package.json';
import { devToolsEnabled } from '../config';

import type { RootStackParamList } from './types';
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

type Props<R extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  R
>;
const useRoot = () => useNavigation<NativeStackNavigationProp<RootStackParamList>>();

// ---- Onboarding -----------------------------------------------------------------

export function LanguageRoute({ navigation }: Props<'Language'>) {
  return (
    <LanguageScreen
      onContinue={() => {
        navigation.navigate('Phone');
      }}
    />
  );
}

export function PhoneRoute({ navigation }: Props<'Phone'>) {
  return (
    <PhoneScreen
      onBack={() => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate('Language');
      }}
      onCodeSent={() => {
        navigation.navigate('Otp');
      }}
    />
  );
}

export function OtpRoute({ navigation }: Props<'Otp'>) {
  return (
    <OtpScreen
      onBack={() => {
        navigation.goBack();
      }}
    />
  );
}

// Consent and permissions advance through the app gate (RootNavigator), not navigate().
export function ConsentRoute() {
  return <ConsentScreen onDone={() => undefined} />;
}

export function PermissionsRoute() {
  return <PermissionsScreen onDone={() => undefined} />;
}

// ---- Tabs ------------------------------------------------------------------------

export function HomeRoute() {
  const nav = useRoot();
  return (
    <HomeScreen
      onRecordVideo={() => {
        nav.navigate('CaptureVideo', { purpose: 'report' });
      }}
      onSpeak={() => {
        nav.navigate('CaptureVoice', { purpose: 'report' });
      }}
      onUploadPicked={media => {
        const video = media.find(m => m.kind === 'video');
        if (video) nav.navigate('CaptureVideo', { purpose: 'report', imported: video });
        else nav.navigate('CaptureVoice', { purpose: 'report', images: media });
      }}
      onOpenReport={id => {
        nav.navigate('Complaint', { complaintId: id });
      }}
      onSeeAllReports={() => {
        nav.navigate('Tabs', { screen: 'Reports' });
      }}
    />
  );
}

export function ReportsRoute() {
  const nav = useRoot();
  return (
    <ReportsScreen
      onOpenReport={id => {
        nav.navigate('Complaint', { complaintId: id });
      }}
      onReport={() => {
        nav.navigate('CaptureVideo', { purpose: 'report' });
      }}
    />
  );
}

export function SchemesRoute() {
  return <SchemesScreen />;
}

export function ProfileRoute() {
  const nav = useRoot();
  return (
    <ProfileScreen
      appVersion={pkg.version}
      onOpenConsent={() => {
        nav.navigate('ConsentSettings');
      }}
      onOpenPlans={() => {
        nav.navigate('Plans');
      }}
      devTools={
        devToolsEnabled
          ? {
              onOpenGallery: () => {
                nav.navigate('Gallery');
              },
            }
          : undefined
      }
    />
  );
}

// ---- Report flow -----------------------------------------------------------------

export function CaptureVideoRoute({ navigation, route }: Props<'CaptureVideo'>) {
  return (
    <CaptureVideoScreen
      purpose={route.params?.purpose ?? 'report'}
      complaintId={route.params?.complaintId}
      imported={route.params?.imported}
      onClose={() => {
        navigation.goBack();
      }}
      onReportStarted={id => {
        navigation.replace('DraftReview', { complaintId: id });
      }}
      onOpenPlans={() => {
        navigation.navigate('Plans');
      }}
      onConfirmed={id => {
        navigation.replace('Complaint', { complaintId: id });
      }}
    />
  );
}

export function CaptureVoiceRoute({ navigation, route }: Props<'CaptureVoice'>) {
  const purpose = route.params?.purpose ?? 'report';
  return (
    <CaptureVoiceScreen
      purpose={purpose}
      complaintId={route.params?.complaintId}
      initialImages={route.params?.images}
      onOpenPlans={() => {
        navigation.navigate('Plans');
      }}
      onClose={() => {
        navigation.goBack();
      }}
      onDone={id => {
        // "Add details" returns to the draft, which is being re-written.
        if (purpose === 'addDetails') navigation.goBack();
        else navigation.replace('DraftReview', { complaintId: id });
      }}
    />
  );
}

export function DraftReviewRoute({ navigation, route }: Props<'DraftReview'>) {
  return (
    <DraftReviewScreen
      complaintId={route.params.complaintId}
      onClose={() => {
        navigation.popToTop();
      }}
      onEdit={id => {
        navigation.navigate('EditDraft', { complaintId: id });
      }}
      onAddVoiceDetails={id => {
        navigation.navigate('CaptureVoice', { purpose: 'addDetails', complaintId: id });
      }}
      onSubmitted={id => {
        navigation.replace('Complaint', { complaintId: id });
      }}
    />
  );
}

export function EditDraftRoute({ navigation, route }: Props<'EditDraft'>) {
  return (
    <EditDraftScreen
      complaintId={route.params.complaintId}
      onClose={() => {
        navigation.goBack();
      }}
      onSaved={() => {
        navigation.goBack();
      }}
    />
  );
}

export function ComplaintRoute({ navigation, route }: Props<'Complaint'>) {
  return (
    <ComplaintScreen
      complaintId={route.params.complaintId}
      onBack={() => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate('Tabs');
      }}
      onAskUpdate={id => {
        navigation.navigate('AskUpdate', { complaintId: id });
      }}
      onConfirmResolved={id => {
        navigation.navigate('CaptureVideo', {
          purpose: 'confirmResolution',
          complaintId: id,
        });
      }}
      onOpenDraft={id => {
        navigation.navigate('DraftReview', { complaintId: id });
      }}
    />
  );
}

export function AskUpdateRoute({ navigation, route }: Props<'AskUpdate'>) {
  return (
    <AskUpdateScreen
      complaintId={route.params.complaintId}
      onClose={() => {
        navigation.goBack();
      }}
      onSent={() => {
        navigation.goBack();
      }}
    />
  );
}

export function ConsentSettingsRoute({ navigation }: Props<'ConsentSettings'>) {
  return (
    <ConsentSettingsScreen
      onBack={() => {
        navigation.goBack();
      }}
    />
  );
}

export function PlansRoute({ navigation }: Props<'Plans'>) {
  return (
    <PlansScreen
      onBack={() => {
        navigation.goBack();
      }}
    />
  );
}
