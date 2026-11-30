import enBilling from './locales/en/billing.json';
import enCapture from './locales/en/capture.json';
import enCommon from './locales/en/common.json';
import enDraft from './locales/en/draft.json';
import enErrors from './locales/en/errors.json';
import enHome from './locales/en/home.json';
import enOnboarding from './locales/en/onboarding.json';
import enProfile from './locales/en/profile.json';
import enSchemes from './locales/en/schemes.json';
import enTracking from './locales/en/tracking.json';
import hiBilling from './locales/hi/billing.json';
import hiCapture from './locales/hi/capture.json';
import hiCommon from './locales/hi/common.json';
import hiDraft from './locales/hi/draft.json';
import hiErrors from './locales/hi/errors.json';
import hiHome from './locales/hi/home.json';
import hiOnboarding from './locales/hi/onboarding.json';
import hiProfile from './locales/hi/profile.json';
import hiSchemes from './locales/hi/schemes.json';
import hiTracking from './locales/hi/tracking.json';

/**
 * Translation bundles, one namespace per feature plus `common` and `errors` (ADR 0007).
 * English is the source locale: its shape types every `t()` key (see `i18next.d.ts`).
 */
export const en = {
  billing: enBilling,
  capture: enCapture,
  common: enCommon,
  draft: enDraft,
  errors: enErrors,
  home: enHome,
  onboarding: enOnboarding,
  profile: enProfile,
  schemes: enSchemes,
  tracking: enTracking,
};

export type Resources = typeof en;
export type Namespace = keyof Resources;

/** Hindi must have exactly English's keys (checked by `lib.test.ts`). */
export const hi: Record<Namespace, unknown> = {
  billing: hiBilling,
  capture: hiCapture,
  common: hiCommon,
  draft: hiDraft,
  errors: hiErrors,
  home: hiHome,
  onboarding: hiOnboarding,
  profile: hiProfile,
  schemes: hiSchemes,
  tracking: hiTracking,
};

export const NAMESPACES = Object.keys(en) as Namespace[];
