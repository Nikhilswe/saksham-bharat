import type { LocalMedia } from '@domain';
import type { NavigatorScreenParams } from '@react-navigation/native';

/**
 * Typed routes (ADR 0004). Features never import these: each screen takes plain
 * callbacks, and the route wrappers in `routes.tsx` turn them into navigation.
 */
// React Navigation needs type aliases here: interfaces lack the index signature of ParamListBase.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type TabParamList = {
  Home: undefined;
  Reports: undefined;
  Schemes: undefined;
  Profile: undefined;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type RootStackParamList = {
  // Onboarding (signed out, then consent and permission priming)
  Language: undefined;
  Phone: undefined;
  Otp: undefined;
  Consent: undefined;
  Permissions: undefined;
  // Signed in
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  // Optional so `saksham://report/video` works; no params means a new report.
  CaptureVideo:
    | {
        purpose: 'report' | 'confirmResolution';
        complaintId?: string;
        imported?: LocalMedia;
      }
    | undefined;
  CaptureVoice:
    | { purpose: 'report' | 'addDetails'; complaintId?: string; images?: LocalMedia[] }
    | undefined;
  DraftReview: { complaintId: string };
  EditDraft: { complaintId: string };
  Complaint: { complaintId: string };
  AskUpdate: { complaintId: string };
  ConsentSettings: undefined;
  Plans: undefined;
  Gallery: undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- React Navigation's typing hook.
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- declaration merging.
    interface RootParamList extends RootStackParamList {}
  }
}
