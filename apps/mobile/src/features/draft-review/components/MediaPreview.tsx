import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Video from 'react-native-video';

import { useLocalMedia } from '@lib/media/localMedia';
import { Chip, Icon, Section, Text, useTheme } from '@ui';

import { gpsQuality } from '../model/draftForm';

import type { Complaint } from '@saksham/contracts';

/** Video player or photo carousel for what was captured, with the GPS check below it. */
export function MediaPreview({ complaint }: { complaint: Complaint }) {
  const { t } = useTranslation('draft');
  const theme = useTheme();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const byId = useLocalMedia(s => s.byId);
  const media = complaint.mediaIds.map(id => byId[id]).filter(m => m !== undefined);
  const video = media.find(m => m.kind === 'video');
  const images = media.filter(m => m.kind === 'image');
  const hasAudio = media.some(m => m.kind === 'audio');
  const mediaWidth = width - theme.layout.gutter * 2 - theme.spacing.lg * 2;
  const height = Math.round((mediaWidth * 9) / 16);
  const accuracy = complaint.draft?.place.point.accuracyM;

  return (
    <Section title={t('review.mediaTitle')} icon="video" testID="draft-media">
      {video ? (
        <View
          style={[
            styles.frame,
            {
              height,
              borderRadius: theme.radius.lg,
              backgroundColor: theme.colors.skeleton,
            },
          ]}
        >
          <Video
            source={{ uri: video.uri }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            controls
            // Never plays in the background; pauses when this screen loses focus.
            paused={!focused}
            repeat
            muted
            accessibilityLabel={t('review.video')}
          />
        </View>
      ) : null}
      {images.length ? (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={{ borderRadius: theme.radius.lg }}
        >
          {images.map((img, i) => (
            <Image
              key={img.mediaId}
              source={{ uri: img.uri }}
              accessible
              accessibilityLabel={t('review.photoLabel', {
                index: i + 1,
                total: images.length,
              })}
              style={{
                width: mediaWidth,
                height,
                backgroundColor: theme.colors.skeleton,
              }}
            />
          ))}
        </ScrollView>
      ) : null}
      {!video && !images.length ? (
        <View
          style={[
            styles.placeholder,
            {
              height: height / 2,
              borderRadius: theme.radius.lg,
              backgroundColor: theme.colors.divider,
              gap: theme.spacing.sm,
            },
          ]}
        >
          <Icon name="lock" color={theme.colors.textSecondary} />
          <Text variant="footnote" tone="secondary" align="center">
            {t('review.mediaStored')}
          </Text>
        </View>
      ) : null}
      <View style={[styles.row, { gap: theme.spacing.sm }]}>
        {accuracy !== undefined ? (
          <Chip
            testID="draft-gps"
            icon={gpsQuality(accuracy) === 'good' ? 'check' : 'alert'}
            tone={gpsQuality(accuracy) === 'good' ? 'success' : 'warning'}
            label={
              gpsQuality(accuracy) === 'good'
                ? t('review.gpsGood', { accuracy: Math.round(accuracy) })
                : t('review.gpsApproximate', { accuracy: Math.round(accuracy) })
            }
          />
        ) : null}
        {hasAudio ? (
          <Chip icon="mic" tone="neutral" label={t('review.voiceNote')} />
        ) : null}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap' },
});
