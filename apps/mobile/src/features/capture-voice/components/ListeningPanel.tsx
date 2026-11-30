import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { formatDuration } from '@lib/format';
import { languageInfo } from '@lib/i18n';
import { Button, Chip, Section, Text, Waveform, useTheme } from '@ui';

import { showLanguageBadge, type VoicePhase } from '../model/voiceCapture';

import type { PartialTranscript } from '@domain';

export interface ListeningPanelProps {
  phase: VoicePhase;
  levels: readonly number[];
  elapsedMs: number;
  transcript: PartialTranscript | null;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onDone: () => void;
  disabled?: boolean;
}

/** Live waveform, status, detected language and the speaking controls. */
export function ListeningPanel({
  phase,
  levels,
  elapsedMs,
  transcript,
  onStart,
  onPause,
  onResume,
  onDone,
  disabled = false,
}: ListeningPanelProps) {
  const { t } = useTranslation('capture');
  const theme = useTheme();
  const status =
    phase === 'listening'
      ? t('voice.listening')
      : phase === 'paused'
        ? t('voice.paused')
        : phase === 'done'
          ? t('voice.done')
          : '';

  return (
    <Section testID="voice-listening">
      <View style={[styles.row, { gap: theme.spacing.sm }]}>
        <Text
          variant="headline"
          style={styles.grow}
          accessibilityLiveRegion="polite"
          testID="voice-status"
        >
          {status ? `${status} · ${formatDuration(elapsedMs)}` : t('voice.subtitle')}
        </Text>
        {showLanguageBadge(transcript) && transcript ? (
          <Chip
            testID="voice-language"
            tone="accent"
            icon="globe"
            label={t('voice.detected', {
              language: languageInfo(transcript.language).nativeName,
            })}
          />
        ) : null}
      </View>
      <Waveform
        levels={levels}
        height={88}
        active={phase === 'listening'}
        testID="voice-waveform"
      />
      {phase === 'idle' ? (
        <Button
          testID="voice-start"
          label={t('voice.start')}
          icon="mic"
          size="lg"
          fullWidth
          disabled={disabled}
          onPress={onStart}
        />
      ) : phase === 'done' ? (
        <Button
          testID="voice-again"
          label={t('voice.again')}
          icon="mic"
          variant="secondary"
          fullWidth
          onPress={onResume}
        />
      ) : (
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <Button
            testID={phase === 'listening' ? 'voice-pause' : 'voice-resume'}
            label={phase === 'listening' ? t('voice.pause') : t('voice.resume')}
            icon={phase === 'listening' ? 'pause' : 'play'}
            variant="secondary"
            style={styles.grow}
            onPress={phase === 'listening' ? onPause : onResume}
          />
          <Button
            testID="voice-done"
            label={t('voice.stop')}
            icon="check"
            variant="secondary"
            style={styles.grow}
            onPress={onDone}
          />
        </View>
      )}
    </Section>
  );
}

/** Native-script transcript with the English translation under it. */
export function TranscriptCard({ transcript }: { transcript: PartialTranscript | null }) {
  const { t } = useTranslation('capture');
  const theme = useTheme();
  return (
    <Section testID="voice-transcript" title={t('voice.transcriptTitle')} icon="message">
      {transcript?.original ? (
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="body" accessibilityLiveRegion="polite">
            {transcript.original}
          </Text>
          <Text variant="caption" tone="secondary">
            {t('voice.english')}
          </Text>
          <Text variant="callout" tone="secondary">
            {transcript.english}
          </Text>
        </View>
      ) : (
        <Text variant="callout" tone="secondary">
          {t('voice.transcriptEmpty')}
        </Text>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
});
