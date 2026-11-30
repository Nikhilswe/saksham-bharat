import { CONSENT_PURPOSES, REQUIRED_PURPOSES } from '@saksham/contracts';

import type {
  ConsentNotice,
  ConsentPurpose,
  ConsentRecord,
  RecordConsentRequest,
} from '@saksham/contracts';

/**
 * The consent notices this build ships text for (DPDP Act 2023). Changing a notice's
 * text means a new version here and in the i18n bundles; citizens then consent again.
 */
export const CONSENT_NOTICE_VERSION = '2026-11-28';

export const CURRENT_NOTICES: readonly ConsentNotice[] = CONSENT_PURPOSES.map(
  purpose => ({
    purpose,
    version: CONSENT_NOTICE_VERSION,
    required: REQUIRED_PURPOSES.includes(purpose),
  }),
);

export interface PurposeState {
  notice: ConsentNotice;
  /** Latest decision for the current notice version; false if none or stale. */
  granted: boolean;
  /** A decision exists for the current notice version. */
  decided: boolean;
  /** A decision exists, but for an older notice version. */
  stale: boolean;
}

/** Latest decision per purpose, checked against the current notice versions. */
export function consentState(
  records: readonly ConsentRecord[],
  notices: readonly ConsentNotice[],
): Record<ConsentPurpose, PurposeState> {
  const latest = new Map<ConsentPurpose, ConsentRecord>();
  for (const r of [...records].sort((a, b) => a.at.localeCompare(b.at)))
    latest.set(r.purpose, r);
  const out = {} as Record<ConsentPurpose, PurposeState>;
  for (const notice of notices) {
    const r = latest.get(notice.purpose);
    const current = r?.noticeVersion === notice.version;
    out[notice.purpose] = {
      notice,
      granted: current && r.granted,
      decided: current,
      stale: r !== undefined && !current,
    };
  }
  return out;
}

export type ConsentChoices = Partial<Record<ConsentPurpose, boolean>>;

/** True when every required purpose is switched on. */
export function requiredGranted(
  choices: ConsentChoices,
  notices: readonly ConsentNotice[],
): boolean {
  return notices.filter(n => n.required).every(n => choices[n.purpose] === true);
}

/**
 * Decisions to record: every purpose whose choice differs from the current state,
 * plus any purpose without a decision for the current notice version.
 */
export function consentDecisions(
  state: Record<ConsentPurpose, PurposeState>,
  choices: ConsentChoices,
): RecordConsentRequest['decisions'] {
  return Object.values(state)
    .filter(s => !s.decided || (choices[s.notice.purpose] ?? false) !== s.granted)
    .map(s => ({
      purpose: s.notice.purpose,
      noticeVersion: s.notice.version,
      granted: choices[s.notice.purpose] ?? false,
    }));
}

/** Purposes that would be withdrawn by applying `choices` (to warn before saving). */
export function withdrawals(
  state: Record<ConsentPurpose, PurposeState>,
  choices: ConsentChoices,
): ConsentPurpose[] {
  return Object.values(state)
    .filter(s => s.granted && choices[s.notice.purpose] === false)
    .map(s => s.notice.purpose);
}
