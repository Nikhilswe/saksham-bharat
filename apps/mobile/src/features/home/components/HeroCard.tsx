import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button, Text, TiltCard, useTheme } from '@ui';

export interface HeroCardProps {
  onRecordVideo: () => void;
  onSpeak: () => void;
  onUpload: () => void;
  /** Disables Upload while the picker is opening. */
  uploading?: boolean;
}

/** "Show us the problem." The primary action (video) is the only filled button. */
export function HeroCard({
  onRecordVideo,
  onSpeak,
  onUpload,
  uploading = false,
}: HeroCardProps) {
  const { t } = useTranslation('home');
  const theme = useTheme();
  return (
    <TiltCard testID="home-hero" padding="xxl">
      <View style={{ gap: theme.spacing.lg }}>
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="display" accessibilityRole="header">
            {t('hero.title')}
          </Text>
          <Text variant="callout" tone="secondary">
            {t('hero.subtitle')}
          </Text>
        </View>
        <Button
          testID="home-record-video"
          label={t('hero.record')}
          accessibilityHint={t('hero.recordHint')}
          icon="video"
          size="lg"
          fullWidth
          onPress={onRecordVideo}
        />
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <Button
            testID="home-speak"
            label={t('hero.speak')}
            accessibilityHint={t('hero.speakHint')}
            icon="mic"
            variant="secondary"
            style={styles.half}
            onPress={onSpeak}
          />
          <Button
            testID="home-upload"
            label={t('hero.upload')}
            accessibilityHint={t('hero.uploadHint')}
            icon="upload"
            variant="secondary"
            style={styles.half}
            loading={uploading}
            onPress={onUpload}
          />
        </View>
      </View>
    </TiltCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  half: { flex: 1, paddingHorizontal: 0 },
});
