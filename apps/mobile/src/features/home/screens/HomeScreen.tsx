import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, StyleSheet, View } from 'react-native';

import { errorMessageKey, toAppError } from '@lib/errors';
import { useMountedRef } from '@lib/hooks';
import { isUiLanguage, languageInfo } from '@lib/i18n';
import { pickReportMedia } from '@lib/media/picker';
import { queryKeys, useIsOnline, useSession } from '@lib/queries';
import { useServices } from '@lib/services';
import { useSettings } from '@lib/settings';
import { Banner, Chip, Screen, Text, useTheme } from '@ui';

import { ActiveReports } from '../components/ActiveReports';
import { HeroCard } from '../components/HeroCard';
import { firstName, greetingFor, HOME_REPORT_LIMIT, nextLanguage } from '../model/home';

import type { LocalMedia } from '@domain';

export interface HomeScreenProps {
  onRecordVideo: () => void;
  onSpeak: () => void;
  /** One video, or up to five photos, picked from the gallery. */
  onUploadPicked: (media: LocalMedia[]) => void;
  onOpenReport: (id: string) => void;
  onSeeAllReports: () => void;
}

/** M4: greeting, language pill, the hero card's three ways to report, and active reports. */
export function HomeScreen({
  onRecordVideo,
  onSpeak,
  onUploadPicked,
  onOpenReport,
  onSeeAllReports,
}: HomeScreenProps) {
  const { t, i18n } = useTranslation(['home', 'common', 'errors']);
  const theme = useTheme();
  const services = useServices();
  const online = useIsOnline();
  const session = useSession();
  const setLanguage = useSettings(s => s.setLanguage);
  const mounted = useMountedRef();
  const [picking, setPicking] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const reports = useQuery({
    queryKey: queryKeys.complaints.list({ filter: 'active', limit: HOME_REPORT_LIMIT }),
    queryFn: () =>
      services.complaints.list({ filter: 'active', limit: HOME_REPORT_LIMIT }),
  });

  const language = isUiLanguage(i18n.language) ? i18n.language : 'en';
  const name = firstName(session.data?.profile.name) ?? t('citizen');

  const upload = async () => {
    setUploadError(null);
    setPicking(true);
    try {
      const media = await pickReportMedia(services.ids);
      if (mounted.current && media.length) onUploadPicked(media);
    } catch (error) {
      const e = toAppError(error);
      if (mounted.current) {
        setUploadError(
          e.code === 'VALIDATION_FAILED' ? t('upload.tooLong') : t(errorMessageKey(e)),
        );
      }
    } finally {
      if (mounted.current) setPicking(false);
    }
  };

  return (
    <Screen
      testID="home-screen"
      scroll
      withNavBar
      refreshControl={
        <RefreshControl
          refreshing={reports.isRefetching}
          onRefresh={() => void reports.refetch()}
          tintColor={theme.colors.accentText}
        />
      }
    >
      <View style={[styles.header, { gap: theme.spacing.md }]}>
        <View style={styles.grow}>
          <Text variant="callout" tone="secondary">
            {t(`greeting.${greetingFor(services.clock.now())}`)}
          </Text>
          <Text variant="title1" accessibilityRole="header" numberOfLines={1}>
            {name}
          </Text>
        </View>
        <Chip
          testID="home-language-pill"
          icon="globe"
          label={languageInfo(language).nativeName}
          onPress={() => {
            setLanguage(nextLanguage(language));
          }}
        />
      </View>
      {online ? null : (
        <Banner
          testID="home-offline"
          tone="warning"
          icon="wifiOff"
          title={t('common:states.offlineTitle')}
          message={t('common:states.offlineMessage')}
        />
      )}
      <HeroCard
        onRecordVideo={onRecordVideo}
        onSpeak={onSpeak}
        onUpload={() => void upload()}
        uploading={picking}
      />
      {uploadError ? <Banner tone="danger" title={uploadError} /> : null}
      <ActiveReports
        items={reports.data?.items}
        loading={reports.isPending}
        error={reports.error}
        onRetry={() => void reports.refetch()}
        onOpen={onOpenReport}
        onSeeAll={onSeeAllReports}
        onReport={onRecordVideo}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
});
