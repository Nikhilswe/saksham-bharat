import { CURRENT_NOTICES, newWriteContext, startReport, type Services } from '@domain';
import { primeOtpForDev } from '@features/onboarding';
import { isUiLanguage } from '@lib/i18n';
import { useSettings, type ThemeMode } from '@lib/settings';

import type { QueryClient } from '@tanstack/react-query';

/**
 * Dev-build-only deep link that puts the mocks into a known state, so every screen can
 * be reached from the command line (screenshots, manual QA) without tapping:
 *
 *   saksham://dev/seed?stage=ready&theme=dark&lang=hi&open=reports
 *   saksham://dev/seed?stage=ready&draft=1          → a fresh draft, opened in review
 *
 * Stages: signedOut | otp | consent | permissions | ready. Never wired in staging/prod.
 */
export type SeedStage = 'signedOut' | 'otp' | 'consent' | 'permissions' | 'ready';

export interface SeedRequest {
  stage: SeedStage;
  theme?: ThemeMode;
  lang?: 'en' | 'hi';
  /** Path to open afterwards, e.g. `reports` or `complaint/<id>`. */
  open?: string;
  draft: boolean;
}

const STAGES: readonly SeedStage[] = [
  'signedOut',
  'otp',
  'consent',
  'permissions',
  'ready',
];
const THEMES: readonly ThemeMode[] = ['system', 'light', 'dark'];
export const DEV_PHONE = '9876543210';

/** Parses `saksham://dev/seed?…`; null for any other URL. */
export function parseSeedUrl(url: string): SeedRequest | null {
  const match = /^saksham:\/\/dev\/seed\??(.*)$/.exec(url);
  if (!match) return null;
  const params = new Map<string, string>();
  for (const pair of (match[1] ?? '').split('&')) {
    const [k, v] = pair.split('=');
    if (k) params.set(decodeURIComponent(k), decodeURIComponent(v ?? ''));
  }
  const stage = params.get('stage') as SeedStage | undefined;
  const theme = params.get('theme') as ThemeMode | undefined;
  const lang = params.get('lang');
  return {
    stage: stage && STAGES.includes(stage) ? stage : 'ready',
    theme: theme && THEMES.includes(theme) ? theme : undefined,
    lang: isUiLanguage(lang) ? lang : undefined,
    open: params.get('open') ?? undefined,
    draft: params.get('draft') === '1',
  };
}

async function signIn(services: Services) {
  const otp = await services.auth.requestOtp(DEV_PHONE, newWriteContext(services.ids));
  const code = services.auth.devCode?.(otp.session) ?? '';
  await services.auth.verifyOtp(
    { phone: DEV_PHONE, session: otp.session, code },
    newWriteContext(services.ids),
  );
}

/**
 * Applies a seed and returns the path to open next (if any). The app gate re-reads
 * session and consent after the query cache is reset.
 */
export async function applySeed(
  request: SeedRequest,
  services: Services,
  client: QueryClient,
): Promise<string | undefined> {
  const settings = useSettings.getState();
  if (request.theme) settings.setTheme(request.theme);
  if (request.lang) settings.setLanguage(request.lang);
  services.mock?.reset();
  settings.setPermissionsPrimed(request.stage === 'ready');

  if (request.stage === 'otp') {
    const otp = await services.auth.requestOtp(DEV_PHONE, newWriteContext(services.ids));
    primeOtpForDev(`+91${DEV_PHONE}`, otp);
  } else if (request.stage !== 'signedOut') {
    await signIn(services);
  }
  if (request.stage === 'permissions' || request.stage === 'ready') {
    await services.consent.record(
      {
        decisions: CURRENT_NOTICES.map(n => ({
          purpose: n.purpose,
          noticeVersion: n.version,
          granted: n.required || n.purpose === 'notifications',
        })),
      },
      newWriteContext(services.ids),
    );
  }

  let open = request.open;
  if (request.draft && request.stage === 'ready') {
    const place = await services.location.getCurrentPlace({ timeoutMs: 5000 });
    const complaint = await startReport(
      {
        uploader: services.media,
        files: services.mediaFiles,
        ids: services.ids,
        complaints: services.complaints,
        audit: services.audit,
      },
      {
        media: [
          {
            mediaId: services.ids.uuid(),
            kind: 'audio',
            uri: 'file:///dev/sample-report.m4a',
            mimeType: 'audio/mp4',
            sizeBytes: 240_000,
            durationMs: 14_000,
          },
        ],
        place,
        capturedAt: services.clock.now().toISOString(),
        spokenLanguageHint: 'hi',
      },
    );
    if (request.open === 'edit') {
      // The form needs the finished draft; wait for the (mock) pipeline.
      for (let i = 0; i < 40; i++) {
        if ((await services.complaints.get(complaint.id)).status === 'DRAFT_READY') break;
        await new Promise<void>(resolve => {
          setTimeout(resolve, 250);
        });
      }
    }
    // `open=edit` jumps straight into the edit form for the new draft.
    open =
      request.open === 'edit' ? `draft/${complaint.id}/edit` : `draft/${complaint.id}`;
  }
  await client.resetQueries();
  if (request.stage === 'otp') return 'onboarding/otp';
  return open;
}
