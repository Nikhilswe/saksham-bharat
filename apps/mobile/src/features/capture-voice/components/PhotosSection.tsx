import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button, Section, Text, ThumbnailStrip, useTheme } from '@ui';

import { MAX_IMAGES, remainingImages } from '../model/voiceCapture';

import type { LocalMedia } from '@domain';

export interface PhotosSectionProps {
  images: readonly LocalMedia[];
  onTakePhoto: () => void;
  onChoosePhotos: () => void;
  onRemove: (mediaId: string) => void;
  busy?: boolean;
}

/** Up to five photos, from the camera or gallery, each removable. */
export function PhotosSection({
  images,
  onTakePhoto,
  onChoosePhotos,
  onRemove,
  busy = false,
}: PhotosSectionProps) {
  const { t } = useTranslation('capture');
  const theme = useTheme();
  const full = remainingImages(images) === 0;
  return (
    <Section
      testID="voice-photos"
      title={t('voice.photosTitle', { count: images.length, max: MAX_IMAGES })}
      subtitle={t('voice.photosHint')}
      icon="image"
    >
      {images.length ? (
        <ThumbnailStrip
          testID="voice-thumbnails"
          items={images.map(i => ({ id: i.mediaId, uri: i.uri }))}
          onRemove={onRemove}
          removeLabel={i => t('voice.removePhoto', { index: i + 1 })}
          imageLabel={i => t('voice.photoLabel', { index: i + 1, total: images.length })}
        />
      ) : null}
      {full ? (
        <Text variant="footnote" tone="secondary">
          {t('voice.limit')}
        </Text>
      ) : (
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <Button
            testID="voice-take-photo"
            label={t('voice.camera')}
            icon="camera"
            variant="secondary"
            size="sm"
            style={styles.grow}
            disabled={busy}
            onPress={onTakePhoto}
          />
          <Button
            testID="voice-choose-photos"
            label={t('voice.gallery')}
            icon="image"
            variant="secondary"
            size="sm"
            style={styles.grow}
            disabled={busy}
            onPress={onChoosePhotos}
          />
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  grow: { flex: 1, paddingHorizontal: 0 },
});
