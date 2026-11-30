import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { consentState, requiredGranted, type ConsentChoices } from '@domain';
import { errorMessageKey } from '@lib/errors';
import { useConsent, useSaveConsent } from '@lib/queries';
import {
  Banner,
  Button,
  ErrorState,
  ListRow,
  LoadingState,
  RowDivider,
  Section,
  Text,
} from '@ui';

import { OnboardingFrame } from '../components/OnboardingFrame';

import type { ConsentNotice, ConsentPurpose } from '@saksham/contracts';

export interface ConsentScreenProps {
  onDone: () => void;
}

const ICONS: Record<ConsentPurpose, 'video' | 'pin' | 'shield' | 'bell' | 'sparkle'> = {
  media_processing: 'video',
  location: 'pin',
  portal_sharing: 'shield',
  notifications: 'bell',
  model_improvement: 'sparkle',
};

/**
 * Step 4: DPDP consent, per purpose and versioned. Nothing is pre-ticked: the citizen
 * turns each purpose on. Required purposes gate "Agree"; optional ones never do.
 */
export function ConsentScreen({ onDone }: ConsentScreenProps) {
  const { t } = useTranslation(['onboarding', 'common', 'errors']);
  const consent = useConsent();
  const save = useSaveConsent('Consent');
  const [choices, setChoices] = useState<ConsentChoices>({});
  const notices = consent.data?.notices;
  const state = useMemo(
    () =>
      consent.data ? consentState(consent.data.records, consent.data.notices) : null,
    [consent.data],
  );

  const toggle = (purpose: ConsentPurpose) => (value: boolean) => {
    setChoices(prev => ({ ...prev, [purpose]: value }));
  };
  const ready = notices ? requiredGranted(choices, notices) : false;

  const group = (items: ConsentNotice[]) =>
    items.map((notice, i) => (
      <ConsentRowItem
        key={notice.purpose}
        notice={notice}
        first={i === 0}
        value={choices[notice.purpose] ?? false}
        onChange={toggle(notice.purpose)}
        title={t(`consent.purposes.${notice.purpose}.title`)}
        body={t(`consent.purposes.${notice.purpose}.body`)}
      />
    ));

  return (
    <OnboardingFrame
      testID="onboarding-consent"
      step="consent"
      title={t('consent.title')}
      subtitle={t('consent.subtitle')}
      footer={
        <>
          {!ready && notices ? (
            <Text variant="footnote" tone="secondary" align="center">
              {t('consent.requiredHint')}
            </Text>
          ) : null}
          <Button
            testID="consent-agree"
            label={t('consent.agree')}
            disabled={!ready}
            loading={save.isPending}
            onPress={() => {
              if (state) save.run({ state, choices }, { onSuccess: onDone });
            }}
            size="lg"
            fullWidth
          />
        </>
      }
    >
      {consent.isPending ? (
        <LoadingState label={t('common:states.loading')} />
      ) : consent.isError || !notices ? (
        <ErrorState
          title={t('errors:loadFailed')}
          message={t(errorMessageKey(consent.error))}
          retryLabel={t('common:actions.retry')}
          onRetry={() => void consent.refetch()}
        />
      ) : (
        <>
          <Section title={t('consent.requiredTitle')} icon="lock">
            {group(notices.filter(n => n.required))}
          </Section>
          <Section title={t('consent.optionalTitle')}>
            {group(notices.filter(n => !n.required))}
          </Section>
          {save.isError ? (
            <Banner tone="danger" title={t(errorMessageKey(save.error))} />
          ) : null}
          <Text variant="footnote" tone="secondary">
            {t('consent.changeLater')}
          </Text>
          <Text variant="caption" tone="secondary">
            {t('consent.version', { version: notices[0]?.version ?? '' })}
          </Text>
        </>
      )}
    </OnboardingFrame>
  );
}

function ConsentRowItem({
  notice,
  first,
  value,
  onChange,
  title,
  body,
}: {
  notice: ConsentNotice;
  first: boolean;
  value: boolean;
  onChange: (value: boolean) => void;
  title: string;
  body: string;
}) {
  return (
    <>
      {first ? null : <RowDivider />}
      <ListRow
        testID={`consent-${notice.purpose}`}
        icon={ICONS[notice.purpose]}
        iconTone={notice.required ? 'accent' : 'neutral'}
        title={title}
        subtitle={body}
        switchValue={value}
        onSwitchChange={onChange}
      />
    </>
  );
}
