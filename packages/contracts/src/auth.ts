import { isValidPhoneNumber, parsePhoneNumberWithError } from 'libphonenumber-js/min';
import { z } from 'zod';

import { LanguageCode, Timestamp, Uuid } from './common';

/** Indian mobile numbers are 10 digits starting 6–9; landlines (e.g. 011…) can't receive an OTP. */
const MOBILE_NATIONAL_NUMBER = /^[6-9]\d{9}$/;

/**
 * Passwordless phone-OTP sign-in (backend brief §2: Cognito). Indian mobile numbers
 * only for now; normalised to E.164 (`+91XXXXXXXXXX`). The backend applies the same rule.
 */
export const IndianMobile = z
  .string()
  .trim()
  // The default region only fills in a missing country code; `+1 …` would still be
  // valid, so the parsed number must also belong to India.
  .refine(
    v => {
      if (!isValidPhoneNumber(v, 'IN')) return false;
      const parsed = parsePhoneNumberWithError(v, 'IN');
      return (
        parsed.country === 'IN' && MOBILE_NATIONAL_NUMBER.test(parsed.nationalNumber)
      );
    },
    { message: 'Enter a valid Indian mobile number' },
  )
  .transform(v => parsePhoneNumberWithError(v, 'IN').number);
export type IndianMobile = z.output<typeof IndianMobile>;

export const RequestOtpRequest = z.object({ phone: IndianMobile });

export const RequestOtpResponse = z.object({
  /** Opaque challenge session to pass back with the code. */
  session: z.string().min(1),
  /** When a new code may be requested. */
  resendAfter: Timestamp,
  codeLength: z.number().int().min(4).max(8),
});
export type RequestOtpResponse = z.infer<typeof RequestOtpResponse>;

export const VerifyOtpRequest = z.object({
  phone: IndianMobile,
  session: z.string().min(1),
  code: z.string().regex(/^\d{4,8}$/, 'Enter the code from the SMS'),
});

export const AuthTokens = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  /** Access-token expiry. */
  expiresAt: Timestamp,
});
export type AuthTokens = z.infer<typeof AuthTokens>;

export const ROLES = ['citizen', 'society_admin', 'ops_agent', 'admin'] as const;
export const Role = z.enum(ROLES);

export const Profile = z.object({
  userId: Uuid,
  /** Masked for display, e.g. `+91 ••••• •3210`; the full number never leaves auth. */
  phoneMasked: z.string(),
  name: z.string().trim().max(80).nullable(),
  language: LanguageCode,
  city: z.string().max(80).nullable(),
  ward: z.string().max(80).nullable(),
  roles: z.array(Role).min(1),
});
export type Profile = z.infer<typeof Profile>;

export const UpdateProfileRequest = Profile.pick({
  name: true,
  language: true,
  city: true,
  ward: true,
}).partial();

/** Masks all but the last four digits of an Indian E.164 number: `+91 ••••• •3210`. */
export function maskPhone(e164: string): string {
  const last4 = e164.replace(/\D/g, '').slice(-4);
  return `+91 ••••• •${last4}`;
}
