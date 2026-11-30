import { z } from 'zod';

import { Timestamp, Uuid } from './common';

/**
 * DPDP Act 2023 consent (backend brief §5). Consent is per purpose and versioned:
 * changing a notice's text bumps its version, and the citizen must consent again.
 * Capture is blocked until every required purpose has current consent.
 */
export const CONSENT_PURPOSES = [
  /** Process recorded video, audio and photos to draft a complaint. Required. */
  'media_processing',
  /** Use location to find the ward and the right department. Required. */
  'location',
  /** Share the complaint, with faces and number plates blurred, with government portals. Required. */
  'portal_sharing',
  /** Send status updates and follow-ups by push or SMS. Optional. */
  'notifications',
  /** Use de-identified reports to improve Saksham's models. Optional. */
  'model_improvement',
] as const;
export const ConsentPurpose = z.enum(CONSENT_PURPOSES);
export type ConsentPurpose = z.infer<typeof ConsentPurpose>;

export const REQUIRED_PURPOSES: readonly ConsentPurpose[] = [
  'media_processing',
  'location',
  'portal_sharing',
];

/** The notice shown for a purpose. Text lives in the app's i18n bundles, keyed by version. */
export const ConsentNotice = z.object({
  purpose: ConsentPurpose,
  version: z.string().regex(/^\d{4}-\d{2}-\d{2}(\.\d+)?$/), // e.g. 2026-11-28 or 2026-11-28.1
  required: z.boolean(),
});
export type ConsentNotice = z.infer<typeof ConsentNotice>;

export const ConsentRecord = z.object({
  id: Uuid,
  purpose: ConsentPurpose,
  noticeVersion: ConsentNotice.shape.version,
  granted: z.boolean(),
  at: Timestamp,
});
export type ConsentRecord = z.infer<typeof ConsentRecord>;

export const RecordConsentRequest = z.object({
  decisions: z
    .array(
      z.object({
        purpose: ConsentPurpose,
        noticeVersion: ConsentNotice.shape.version,
        granted: z.boolean(),
      }),
    )
    .min(1),
});
export type RecordConsentRequest = z.infer<typeof RecordConsentRequest>;

/**
 * True when every required purpose has a granted record for the current notice
 * version. The latest record per purpose wins (withdrawal after grant revokes).
 */
export function hasRequiredConsent(
  records: readonly ConsentRecord[],
  notices: readonly ConsentNotice[],
): boolean {
  const latest = new Map<ConsentPurpose, ConsentRecord>();
  for (const r of [...records].sort((a, b) => a.at.localeCompare(b.at))) {
    latest.set(r.purpose, r);
  }
  return notices
    .filter(n => n.required)
    .every(n => {
      const r = latest.get(n.purpose);
      return r?.granted === true && r.noticeVersion === n.version;
    });
}

/** DPDP data-principal rights (backend brief §5). */
export const DataRequestKind = z.enum(['export', 'delete']);
export const DataRequest = z.object({
  id: Uuid,
  kind: DataRequestKind,
  status: z.enum(['received', 'in_progress', 'completed']),
  requestedAt: Timestamp,
  completedAt: Timestamp.nullable(),
});
export type DataRequest = z.infer<typeof DataRequest>;
