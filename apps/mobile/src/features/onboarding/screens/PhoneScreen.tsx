import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { errorMessageKey } from '@lib/errors';
import { Banner, Button, Section, TextField } from '@ui';

import { OnboardingFrame } from '../components/OnboardingFrame';
import { useRequestOtp } from '../hooks/useSignIn';
import {
  formatPhoneInput,
  NATIONAL_DIGITS,
  normalisePhoneInput,
  parsePhone,
} from '../model/onboarding';

export interface PhoneScreenProps {
  onBack: () => void;
  onCodeSent: () => void;
}

/** Step 2: Indian mobile number, validated with the contract's `IndianMobile`. */
export function PhoneScreen({ onBack, onCodeSent }: PhoneScreenProps) {
  const { t } = useTranslation(['onboarding', 'common', 'errors']);
  const [digits, setDigits] = useState('');
  const [touched, setTouched] = useState(false);
  const request = useRequestOtp();
  const e164 = parsePhone(digits);
  const showInvalid = touched && digits.length > 0 && !e164;

  const submit = () => {
    setTouched(true);
    if (!e164 || request.isPending) return;
    request.run(e164, { onSuccess: onCodeSent });
  };

  return (
    <OnboardingFrame
      testID="onboarding-phone"
      step="phone"
      title={t('phone.title')}
      subtitle={t('phone.subtitle')}
      onBack={onBack}
      keyboardAware
      footer={
        <Button
          testID="phone-send"
          label={t('phone.send')}
          onPress={submit}
          loading={request.isPending}
          disabled={digits.length < NATIONAL_DIGITS}
          size="lg"
          fullWidth
        />
      }
    >
      <Section>
        <TextField
          testID="phone-input"
          label={t('phone.label')}
          prefix={t('phone.prefix')}
          placeholder={t('phone.placeholder')}
          value={formatPhoneInput(digits)}
          onChangeText={raw => {
            setDigits(normalisePhoneInput(raw));
            if (request.isError) request.reset();
          }}
          onBlur={() => {
            setTouched(true);
          }}
          onSubmitEditing={submit}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel-national"
          returnKeyType="done"
          autoFocus
          helper={t('phone.helper')}
          error={showInvalid ? t('phone.invalid') : undefined}
        />
      </Section>
      {request.isError ? (
        <Banner
          testID="phone-error"
          tone="danger"
          title={t(errorMessageKey(request.error))}
        />
      ) : null}
      <Banner
        tone="accent"
        icon="lock"
        title={t('phone.privacyTitle')}
        message={t('phone.privacyMessage')}
      />
    </OnboardingFrame>
  );
}
