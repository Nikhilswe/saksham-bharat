import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { consentState, withdrawals, type ConsentChoices } from '@domain';
import { errorMessageKey } from '@lib/errors';
import { openAppSettings } from '@lib/permissions';
import { useConsent, useSaveConsent } from '@lib/queries';
import {
  Banner,
  Button,
  ErrorState,
  ListRow,
  LoadingState,
  RowDivider,
  Screen,
  ScreenHeader,
  Section,
} from '@ui';

import { choicesFromState, hasChanges } from '../model/profile';

import type { ConsentNotice, ConsentPurpose } from '@saksham/contracts';

export interface ConsentSettingsScreenProps {
  onBack: () => void;
}

const ICONS: Record<ConsentPurpose, 'video' | 'pin' | 'shield' | 'bell' | 'sparkle'> = {
  media_processing: 'video',
  location: 'pin',
  portal_sharing: 'shield',
  notifications: 'bell',
  model_improvement: 'sparkle',
};

/** Review and withdraw consent per purpose (DPDP). Withdrawing a required one asks first. */
export function ConsentSettingsScreen({ onBack }: ConsentSettingsScreenProps) {
  const { t } = useTranslation(['profile', 'onboarding', 'common', 'errors']);
  const consent = useConsent();
  const save = useSaveConsent('ConsentSettings');
  const state = useMemo(
    () =>
      consent.data ? consentState(consent.data.records, consent.data.notices) : null,
    [consent.data],
  );
  const [edits, setEdits] = useState<ConsentChoices>({});
  const [saved, setSaved] = useState(false);
  const choices = state ? { ...choicesFromState(state), ...edits } : edits;
  const dirty = state ? hasChanges(state, choices) : false;

  const persist = () => {
    if (!state) return;
    save.run(
      { state, choices },
      {
        onSuccess: () => {
          setEdits({});
          setSaved(true);
        },
      },
    );
  };
  const onSave = () => {
    if (!state) return;
    const requiredWithdrawn = withdrawals(state, choices).some(
      p => state[p].notice.required,
    );
    if (!requiredWithdrawn) {
      persist();
      return;
    }
    Alert.alert(
      t('consentSettings.withdrawTitle'),
      t('consentSettings.withdrawMessage'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('consentSettings.withdrawConfirm'),
          style: 'destructive',
          onPress: persist,
        },
      ],
    );
  };

  const rows = (notices: ConsentNotice[]) =>
    notices.map((n, i) => (
      <ConsentRow
        key={n.purpose}
        notice={n}
        divider={i > 0}
        value={choices[n.purpose] ?? false}
        onChange={v => {
          setSaved(false);
          setEdits(prev => ({ ...prev, [n.purpose]: v }));
        }}
      />
    ));

  const header = (
    <ScreenHeader
      title={t('consentSettings.title')}
      subtitle={t('consentSettings.subtitle')}
      onBack={onBack}
      backLabel={t('common:actions.back')}
    />
  );

  return (
    <Screen
      testID="consent-settings-screen"
      scroll
      header={header}
      footer={
        <Button
          testID="consent-settings-save"
          label={t('consentSettings.save')}
          size="lg"
          fullWidth
          disabled={!dirty}
          loading={save.isPending}
          onPress={onSave}
        />
      }
    >
      {consent.isPending ? (
        <LoadingState label={t('common:states.loading')} />
      ) : !consent.data || !state ? (
        <ErrorState
          title={t('errors:loadFailed')}
          retryLabel={t('common:actions.retry')}
          onRetry={() => void consent.refetch()}
        />
      ) : (
        <>
          {saved ? <Banner tone="success" title={t('consentSettings.saved')} /> : null}
          {save.isError ? (
            <Banner tone="danger" title={t(errorMessageKey(save.error))} />
          ) : null}
          <Section title={t('onboarding:consent.requiredTitle')} icon="lock">
            {rows(consent.data.notices.filter(n => n.required))}
          </Section>
          <Section title={t('onboarding:consent.optionalTitle')}>
            {rows(consent.data.notices.filter(n => !n.required))}
          </Section>
          <Section title={t('consentSettings.permissionsTitle')} icon="phone">
            <ListRow
              icon="lock"
              title={t('common:actions.openSettings')}
              subtitle={t('consentSettings.permissionsMessage')}
              onPress={() => void openAppSettings()}
            />
          </Section>
        </>
      )}
    </Screen>
  );
}

function ConsentRow({
  notice,
  divider,
  value,
  onChange,
}: {
  notice: ConsentNotice;
  divider: boolean;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const { t } = useTranslation('onboarding');
  return (
    <>
      {divider ? <RowDivider /> : null}
      <ListRow
        testID={`consent-setting-${notice.purpose}`}
        icon={ICONS[notice.purpose]}
        iconTone={notice.required ? 'accent' : 'neutral'}
        title={t(`consent.purposes.${notice.purpose}.title`)}
        subtitle={t(`consent.purposes.${notice.purpose}.body`)}
        switchValue={value}
        onSwitchChange={onChange}
      />
    </>
  );
}
