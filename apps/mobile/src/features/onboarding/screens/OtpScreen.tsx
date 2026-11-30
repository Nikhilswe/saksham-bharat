import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { errorMessageKey } from '@lib/errors';
import { useNow } from '@lib/hooks';
import { useServices } from '@lib/services';
import { Banner, Button, OtpInput, Section, Text, useTheme } from '@ui';

import { OnboardingFrame } from '../components/OnboardingFrame';
import { useRequestOtp, useVerifyOtp } from '../hooks/useSignIn';
import {
  otpErrorKind,
  resendSeconds,
  selectMaskedPhone,
  useOnboarding,
} from '../model/onboarding';

export interface OtpScreenProps {
  onBack: () => void;
}

/**
 * Step 3: the SMS code. Autofills (iOS `oneTimeCode`, Android SMS autofill), submits
 * itself when complete, and offers a resend after the countdown. Verifying signs the
 * citizen in, which moves the app gate on to consent.
 */
export function OtpScreen({ onBack }: OtpScreenProps) {
  const { t } = useTranslation(['onboarding', 'common', 'errors']);
  const theme = useTheme();
  const { auth } = useServices();
  const phone = useOnboarding(s => s.phone);
  const challenge = useOnboarding(s => s.challenge);
  const masked = useOnboarding(selectMaskedPhone);
  const [code, setCode] = useState('');
  const verify = useVerifyOtp();
  const resend = useRequestOtp();
  const seconds = resendSeconds(challenge?.resendAfter, useNow(1000, !!challenge));
  const length = challenge?.codeLength ?? 6;

  // A lost challenge (e.g. the process restarted) means starting again from the number.
  useEffect(() => {
    if (!challenge) onBack();
  }, [challenge, onBack]);

  const submit = (value = code) => {
    if (!phone || !challenge || value.length !== length || verify.isPending) return;
    verify.run({ phone, session: challenge.session, code: value });
  };

  const errorKind = verify.isError ? otpErrorKind(verify.error) : null;
  const errorText =
    errorKind === 'wrong'
      ? t('otp.wrong')
      : errorKind === 'expired'
        ? t('otp.expired')
        : verify.isError
          ? t(errorMessageKey(verify.error))
          : null;
  // Only the mock adapter implements devCode (no SMS is sent there), so the code shows in any
  // mock build, Release included, and never with a real backend.
  const devCode = challenge ? auth.devCode?.(challenge.session) : undefined;

  return (
    <OnboardingFrame
      testID="onboarding-otp"
      step="otp"
      title={t('otp.title')}
      subtitle={t('otp.subtitle', { phone: masked })}
      onBack={onBack}
      keyboardAware
      footer={
        <Button
          testID="otp-verify"
          label={t('otp.verify')}
          onPress={() => {
            submit();
          }}
          loading={verify.isPending}
          disabled={code.length !== length}
          size="lg"
          fullWidth
        />
      }
    >
      {devCode ? (
        <Banner
          testID="otp-dev-code"
          tone="warning"
          icon="info"
          title={t('otp.devTitle', { code: devCode })}
          message={t('otp.devMessage')}
        />
      ) : null}
      <Section>
        <OtpInput
          testID="otp-input"
          value={code}
          length={length}
          invalid={!!errorText}
          disabled={verify.isPending}
          accessibilityLabel={t('otp.label')}
          onChange={next => {
            setCode(next);
            if (verify.isError) verify.reset();
          }}
          onComplete={submit}
        />
        {errorText ? (
          <Text
            testID="otp-error"
            variant="footnote"
            color={theme.colors.status.danger.fg}
            accessibilityLiveRegion="polite"
          >
            {errorText}
          </Text>
        ) : null}
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          <Button
            testID="otp-resend"
            variant="ghost"
            size="sm"
            compact
            label={seconds > 0 ? t('otp.resendIn', { seconds }) : t('otp.resend')}
            disabled={seconds > 0}
            loading={resend.isPending}
            onPress={() => {
              if (phone) {
                setCode('');
                verify.reset();
                resend.run(phone);
              }
            }}
          />
          <Button
            testID="otp-change-number"
            variant="ghost"
            size="sm"
            compact
            label={t('otp.changeNumber')}
            onPress={onBack}
          />
        </View>
      </Section>
      {resend.isSuccess ? <Banner tone="success" title={t('otp.resent')} /> : null}
      {resend.isError ? (
        <Banner tone="danger" title={t(errorMessageKey(resend.error))} />
      ) : null}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
});
