import { useTranslation } from 'react-i18next';

import { Screen, ScreenHeader, StepProgress } from '@ui';

import { ONBOARDING_STEPS, stepNumber, type OnboardingStep } from '../model/onboarding';

import type { ReactNode } from 'react';

export interface OnboardingFrameProps {
  step: OnboardingStep;
  title: string;
  subtitle?: string;
  /** Omit on the first step and once signed in (there is nothing to go back to). */
  onBack?: () => void;
  /** The step's primary action, pinned above the keyboard and safe area. */
  footer: ReactNode;
  /** Forms scroll the focused field above the keyboard. */
  keyboardAware?: boolean;
  testID?: string;
  children: ReactNode;
}

/** Shared onboarding layout: step progress, back, title, scrolling body, pinned action. */
export function OnboardingFrame({
  step,
  title,
  subtitle,
  onBack,
  footer,
  keyboardAware = false,
  testID,
  children,
}: OnboardingFrameProps) {
  const { t } = useTranslation();
  const current = stepNumber(step);
  const total = ONBOARDING_STEPS.length;
  return (
    <Screen
      testID={testID}
      scroll
      keyboardAware={keyboardAware}
      header={
        <>
          <StepProgress
            current={current}
            total={total}
            accessibilityLabel={t('a11y.step', { current, total })}
          />
          <ScreenHeader
            title={title}
            subtitle={subtitle}
            onBack={onBack}
            backLabel={t('actions.back')}
          />
        </>
      }
      footer={footer}
    >
      {children}
    </Screen>
  );
}
