import type { RootStackParamList } from './types';
import type { LinkingOptions } from '@react-navigation/native';

/**
 * Deep links (docs/native.md). Notifications and SMS open a complaint with
 * `saksham://complaint/<id>`. Links only resolve to screens the gate currently shows,
 * so a signed-out citizen lands in onboarding instead.
 */
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['saksham://'],
  // Dev seed links are handled by `dev/devLinks.ts`, not routed.
  filter: url => !url.startsWith('saksham://dev/seed'),
  config: {
    screens: {
      Language: 'onboarding/language',
      Phone: 'onboarding/phone',
      Otp: 'onboarding/otp',
      Consent: 'onboarding/consent',
      Permissions: 'onboarding/permissions',
      Tabs: {
        screens: {
          Home: 'home',
          Reports: 'reports',
          Schemes: 'schemes',
          Profile: 'profile',
        },
      },
      Complaint: 'complaint/:complaintId',
      AskUpdate: 'complaint/:complaintId/ask-update',
      DraftReview: 'draft/:complaintId',
      EditDraft: 'draft/:complaintId/edit',
      CaptureVideo: 'report/video',
      CaptureVoice: 'report/voice',
      ConsentSettings: 'settings/consent',
      Plans: 'plans',
      Gallery: 'dev/gallery',
    },
  },
};
