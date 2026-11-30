import { AppError } from '@lib/errors';

import {
  formatPhoneInput,
  normalisePhoneInput,
  otpErrorKind,
  parsePhone,
  resendSeconds,
  selectMaskedPhone,
  stepNumber,
  useOnboarding,
} from './onboarding';

describe('onboarding model', () => {
  it('numbers the five steps', () => {
    expect(stepNumber('language')).toBe(1);
    expect(stepNumber('permissions')).toBe(5);
  });

  it.each([
    ['98765 43210', '9876543210'],
    ['+91 98765-43210', '9876543210'],
    ['098765 43210', '9876543210'],
    ['98765432109999', '9876543210'],
  ])('normalises %s', (raw, digits) => {
    expect(normalisePhoneInput(raw)).toBe(digits);
  });

  it('formats as the citizen types and validates with the contract', () => {
    expect(formatPhoneInput('98765')).toBe('98765');
    expect(formatPhoneInput('9876543210')).toBe('98765 43210');
    expect(parsePhone('9876543210')).toBe('+919876543210');
    expect(parsePhone('1234567890')).toBeNull();
  });

  it('classifies OTP errors', () => {
    expect(
      otpErrorKind(
        new AppError('VALIDATION_FAILED', { fieldErrors: { code: ['expired'] } }),
      ),
    ).toBe('expired');
    expect(
      otpErrorKind(
        new AppError('VALIDATION_FAILED', { fieldErrors: { code: ['mismatch'] } }),
      ),
    ).toBe('wrong');
    expect(otpErrorKind(new AppError('RATE_LIMITED'))).toBe('rateLimited');
    expect(otpErrorKind(new AppError('OFFLINE'))).toBe('offline');
    expect(otpErrorKind(new Error('x'))).toBe('other');
  });

  it('counts down to resend', () => {
    const now = new Date('2026-11-28T10:00:00.000Z');
    expect(resendSeconds('2026-11-28T10:00:29.500Z', now)).toBe(30);
    expect(resendSeconds('2026-11-28T09:00:00.000Z', now)).toBe(0);
    expect(resendSeconds(undefined, now)).toBe(0);
  });

  it('keeps the in-flight challenge and masks the number', () => {
    useOnboarding.getState().codeSent('+919876543210', {
      session: 's',
      resendAfter: '2026-11-28T10:00:30.000Z',
      codeLength: 6,
    });
    expect(selectMaskedPhone(useOnboarding.getState())).toBe('+91 ••••• •3210');
    useOnboarding.getState().reset();
    expect(selectMaskedPhone(useOnboarding.getState())).toBe('');
  });
});
