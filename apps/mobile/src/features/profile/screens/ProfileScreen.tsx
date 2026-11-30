import { useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { consentState, type MockControls } from '@domain';
import { errorMessageKey } from '@lib/errors';
import { formatDate } from '@lib/format';
import { ENABLED_LANGUAGES, isUiLanguage, type UiLanguage } from '@lib/i18n';
import { useConsent, usePlans, useSession, useSignOut } from '@lib/queries';
import { useServices } from '@lib/services';
import { useSettings, type ThemeMode } from '@lib/settings';
import {
  Banner,
  ListRow,
  OptionGroup,
  RowDivider,
  Screen,
  ScreenHeader,
  Section,
  Text,
} from '@ui';

import { useDataRequests, useRequestData } from '../hooks/useDataRequests';
import {
  anyStale,
  DEV_FAILURE_RATE,
  latestRequest,
  optionalSummary,
  THEME_OPTIONS,
} from '../model/profile';

import type { DataRequest } from '@saksham/contracts';

export interface ProfileScreenProps {
  onOpenConsent: () => void;
  onOpenPlans: () => void;
  /** Dev flavor + debug build only. */
  devTools?: { onOpenGallery: () => void };
  appVersion: string;
}

/** M9: account, theme and language overrides, consent, DPDP data rights, dev tools. */
export function ProfileScreen({
  onOpenConsent,
  onOpenPlans,
  devTools,
  appVersion,
}: ProfileScreenProps) {
  const { t, i18n } = useTranslation(['profile', 'billing', 'common', 'errors']);
  const services = useServices();
  const session = useSession();
  const consent = useConsent();
  const signOut = useSignOut();
  const requests = useDataRequests();
  const plans = usePlans();
  const sub = plans.data?.current;
  const requestData = useRequestData();
  const theme = useSettings(s => s.theme);
  const setTheme = useSettings(s => s.setTheme);
  const setLanguage = useSettings(s => s.setLanguage);
  const [notice, setNotice] = useState<string | null>(null);
  const profile = session.data?.profile;
  const language: UiLanguage = isUiLanguage(i18n.language) ? i18n.language : 'en';

  const state = useMemo(
    () =>
      consent.data ? consentState(consent.data.records, consent.data.notices) : null,
    [consent.data],
  );
  const summary = state ? optionalSummary(state) : null;

  const confirmSignOut = () => {
    Alert.alert(t('account.signOutTitle'), t('account.signOutMessage'), [
      { text: t('common:actions.cancel'), style: 'cancel' },
      {
        text: t('account.signOut'),
        style: 'destructive',
        onPress: () => {
          signOut.mutate();
        },
      },
    ]);
  };
  const ask = (kind: DataRequest['kind']) => {
    const isExport = kind === 'export';
    Alert.alert(
      isExport ? t('data.exportTitle') : t('data.deleteTitle'),
      isExport ? t('data.exportMessage') : t('data.deleteMessage'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: isExport ? t('common:actions.confirm') : t('data.deleteConfirm'),
          style: isExport ? 'default' : 'destructive',
          onPress: () => {
            requestData.run(kind, {
              onSuccess: () => {
                setNotice(isExport ? t('data.exportDone') : t('data.deleteDone'));
              },
            });
          },
        },
      ],
    );
  };
  const requestStatus = (kind: DataRequest['kind']) => {
    const r = latestRequest(requests.data, kind);
    if (!r) return undefined;
    return r.completedAt
      ? t('data.completed', { date: formatDate(r.completedAt, i18n.language) })
      : t('data.requested', { date: formatDate(r.requestedAt, i18n.language) });
  };

  return (
    <Screen testID="profile-screen" scroll withNavBar>
      <ScreenHeader
        title={profile?.name ?? t('title')}
        subtitle={profile?.phoneMasked}
        size="large"
      />
      {notice ? <Banner testID="profile-notice" tone="success" title={notice} /> : null}
      {requestData.isError ? (
        <Banner tone="danger" title={t(errorMessageKey(requestData.error))} />
      ) : null}

      <Section title={t('appearance.title')} icon="sun">
        <OptionGroup<ThemeMode>
          testID="profile-theme"
          label={t('appearance.label')}
          value={theme}
          onChange={setTheme}
          options={THEME_OPTIONS.map(v => ({
            value: v,
            label: t(`appearance.${v}`),
            icon: v === 'dark' ? 'moon' : v === 'light' ? 'sun' : 'phone',
          }))}
        />
      </Section>

      <Section title={t('language.title')} icon="globe">
        <OptionGroup<UiLanguage>
          testID="profile-language"
          label={t('language.label')}
          layout="list"
          value={language}
          onChange={setLanguage}
          options={ENABLED_LANGUAGES.map(l => ({
            value: l.code as UiLanguage,
            label: l.nativeName,
          }))}
        />
      </Section>

      <Section title={t('billing:title')} icon="sparkle">
        <ListRow
          testID="profile-plan"
          icon="sparkle"
          iconTone="accent"
          title={
            sub
              ? t('billing:profileRow', { plan: t(`billing:plans.${sub.plan}.name`) })
              : t('billing:title')
          }
          subtitle={
            sub
              ? t('billing:profileUsage', {
                  used: sub.usedThisMonth,
                  limit: sub.monthlyComplaints,
                })
              : undefined
          }
          onPress={onOpenPlans}
        />
      </Section>

      <Section title={t('privacy.title')} icon="shield">
        <ListRow
          testID="profile-consent"
          icon="shield"
          iconTone="accent"
          title={t('privacy.consent')}
          subtitle={
            state && anyStale(state)
              ? t('privacy.consentStale')
              : summary
                ? t('privacy.consentSummary', {
                    optional: summary.on,
                    total: summary.total,
                  })
                : undefined
          }
          onPress={onOpenConsent}
        />
      </Section>

      <Section title={t('data.title')} subtitle={t('data.subtitle')} icon="lock">
        <ListRow
          testID="profile-export"
          icon="download"
          title={t('data.export')}
          subtitle={requestStatus('export') ?? t('data.exportHint')}
          onPress={() => {
            ask('export');
          }}
          disabled={requestData.isPending}
        />
        <RowDivider />
        <ListRow
          testID="profile-delete"
          icon="trash"
          title={t('data.delete')}
          subtitle={requestStatus('delete') ?? t('data.deleteHint')}
          destructive
          onPress={() => {
            ask('delete');
          }}
          disabled={requestData.isPending}
        />
      </Section>

      <Section title={t('account.title')} icon="profile">
        {profile?.ward ? (
          <ListRow icon="pin" title={t('account.ward')} value={profile.ward} />
        ) : null}
        {profile?.ward ? <RowDivider /> : null}
        <ListRow
          testID="profile-sign-out"
          icon="logout"
          title={t('account.signOut')}
          destructive
          onPress={confirmSignOut}
        />
      </Section>

      {devTools && services.mock ? (
        <DevTools mock={services.mock} onOpenGallery={devTools.onOpenGallery} />
      ) : null}

      <Text variant="caption" tone="secondary" align="center">
        {t('version', { version: appVersion })}
      </Text>
    </Screen>
  );
}

function DevTools({
  mock,
  onOpenGallery,
}: {
  mock: MockControls;
  onOpenGallery: () => void;
}) {
  const { t } = useTranslation('profile');
  const offline = useSyncExternalStore(mock.subscribe.bind(mock), () => mock.isOffline());
  const rate = useSyncExternalStore(mock.subscribe.bind(mock), () => mock.failureRate());
  return (
    <Section
      testID="profile-dev"
      title={t('dev.title')}
      subtitle={t('dev.profile', { profile: mock.profile })}
      icon="grid"
    >
      <ListRow
        testID="dev-offline"
        icon="wifiOff"
        title={t('dev.offline')}
        subtitle={t('dev.offlineHint')}
        switchValue={offline}
        onSwitchChange={v => {
          mock.setOffline(v);
        }}
      />
      <RowDivider />
      <ListRow
        testID="dev-failures"
        icon="alert"
        title={t('dev.failures')}
        subtitle={t('dev.failuresHint')}
        switchValue={rate >= DEV_FAILURE_RATE}
        onSwitchChange={v => {
          mock.setFailureRate(v ? DEV_FAILURE_RATE : 0);
        }}
      />
      <RowDivider />
      <ListRow
        testID="dev-gallery"
        icon="grid"
        title={t('dev.gallery')}
        subtitle={t('dev.galleryHint')}
        onPress={onOpenGallery}
      />
    </Section>
  );
}
