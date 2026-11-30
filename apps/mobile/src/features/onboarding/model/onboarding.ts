import { IndianMobile, maskPhone, type RequestOtpResponse } from '@saksham/contracts';
import { create } from 'zustand';

import { toAppError } from '@lib/errors';

/** Onboarding steps, in order. The progress bar and back navigation follow this list. */
export const ONBOARDING_STEPS = [
  'language',
  'phone',
  'otp',
  'consent',
  'permissions',
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export function stepNumber(step: OnboardingStep): number {
  return ONBOARDING_STEPS.indexOf(step) + 1;
}

export const NATIONAL_DIGITS = 10;

/** Digits only, at most 10, without a leading 0 or +91 the citizen may have typed. */
export function normalisePhoneInput(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length > NATIONAL_DIGITS && digits.startsWith('91'))
    digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, NATIONAL_DIGITS);
}

/** "98765 43210" while typing. */
export function formatPhoneInput(digits: string): string {
  return digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
}

/** E.164 if the digits are a valid Indian mobile, using the contract's validator. */
export function parsePhone(digits: string): string | null {
  const result = IndianMobile.safeParse(`+91${digits}`);
  return result.success ? result.data : null;
}

export type OtpErrorKind = 'wrong' | 'expired' | 'rateLimited' | 'offline' | 'other';

export function otpErrorKind(error: unknown): OtpErrorKind {
  const e = toAppError(error);
  if (e.code === 'RATE_LIMITED') return 'rateLimited';
  if (e.code === 'OFFLINE') return 'offline';
  if (e.code === 'VALIDATION_FAILED') {
    return e.fieldErrors?.code?.includes('expired') ? 'expired' : 'wrong';
  }
  return 'other';
}

/** Seconds until a new code may be requested (0 = now). */
export function resendSeconds(resendAfter: string | undefined, now: Date): number {
  if (!resendAfter) return 0;
  return Math.max(0, Math.ceil((Date.parse(resendAfter) - now.getTime()) / 1000));
}

interface OnboardingState {
  /** E.164 number the code was sent to. */
  phone: string | null;
  challenge: RequestOtpResponse | null;
  codeSent: (phone: string, challenge: RequestOtpResponse) => void;
  reset: () => void;
}

/** In-flight sign-in (not persisted: an OTP session must not outlive the process). */
export const useOnboarding = create<OnboardingState>()(set => ({
  phone: null,
  challenge: null,
  codeSent: (phone, challenge) => {
    set({ phone, challenge });
  },
  reset: () => {
    set({ phone: null, challenge: null });
  },
}));

/** Dev tools only: start at the code step with a challenge the mock already issued. */
export function primeOtpForDev(phone: string, challenge: RequestOtpResponse): void {
  useOnboarding.getState().codeSent(phone, challenge);
}

export const selectMaskedPhone = (s: OnboardingState) =>
  s.phone ? maskPhone(s.phone) : '';
