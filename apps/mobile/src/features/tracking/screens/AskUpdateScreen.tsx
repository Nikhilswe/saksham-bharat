import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { errorMessageKey } from '@lib/errors';
import { formatDuration } from '@lib/format';
import {
  recordingToMedia,
  useAudioRecorder,
  type Recording,
} from '@lib/media/useAudioRecorder';
import { useIsOnline } from '@lib/queries';
import { useServices } from '@lib/services';
import {
  Banner,
  Button,
  Screen,
  ScreenHeader,
  Section,
  Text,
  TextField,
  Waveform,
} from '@ui';

import { useAskUpdate } from '../hooks/useComplaintActions';

export interface AskUpdateScreenProps {
  complaintId: string;
  onClose: () => void;
  onSent: () => void;
}

/** Ask the department for an update by voice note or text. The mic stops on blur. */
export function AskUpdateScreen({ complaintId, onClose, onSent }: AskUpdateScreenProps) {
  const { t } = useTranslation(['tracking', 'common', 'errors']);
  const services = useServices();
  const online = useIsOnline();
  const recorder = useAudioRecorder({ maxDurationMs: 60_000 });
  const [recording, setRecording] = useState<Recording | null>(null);
  const [text, setText] = useState('');
  const ask = useAskUpdate(complaintId);
  const { cancel } = recorder;

  // Release the microphone whenever this screen loses focus.
  useFocusEffect(
    useCallback(
      () => () => {
        cancel();
      },
      [cancel],
    ),
  );

  const stop = async () => {
    const result = await recorder.stop();
    if (result) setRecording(result);
  };

  const send = async () => {
    const audio = recording ? await recordingToMedia(recording, services) : undefined;
    ask.run({ text, audio }, { onSuccess: onSent });
  };

  const canSend =
    (!!recording || text.trim().length > 0) && online && recorder.status !== 'recording';
  const listening = recorder.status === 'recording' || recorder.status === 'starting';

  return (
    <Screen
      testID="ask-update-screen"
      topInset={false}
      keyboardAware
      header={
        <ScreenHeader
          title={t('askUpdate.title')}
          subtitle={t('askUpdate.subtitle')}
          onBack={onClose}
          backIcon="close"
          backLabel={t('common:actions.close')}
        />
      }
      footer={
        <Button
          testID="ask-update-send"
          label={
            ask.isPending && recording ? t('askUpdate.uploading') : t('askUpdate.send')
          }
          icon="message"
          size="lg"
          fullWidth
          disabled={!canSend}
          loading={ask.isPending}
          onPress={() => void send()}
        />
      }
    >
      {online ? null : (
        <Banner
          tone="warning"
          icon="wifiOff"
          title={t('common:states.offlineTitle')}
          message={t('errors:OFFLINE')}
        />
      )}
      <Section title={t('askUpdate.voiceTitle')} icon="mic">
        {listening || recording ? (
          <Waveform levels={recorder.levels} height={64} active={listening} />
        ) : null}
        <Text variant="callout" tone="secondary" accessibilityLiveRegion="polite">
          {listening
            ? t('askUpdate.recording', { time: formatDuration(recorder.elapsedMs) })
            : recording
              ? t('askUpdate.recorded', { time: formatDuration(recording.durationMs) })
              : ''}
        </Text>
        {recorder.error ? <Banner tone="danger" title={t('askUpdate.micError')} /> : null}
        {listening ? (
          <Button
            testID="ask-update-stop"
            label={t('askUpdate.stop')}
            icon="stop"
            variant="secondary"
            fullWidth
            onPress={() => void stop()}
          />
        ) : (
          <Button
            testID="ask-update-record"
            label={recording ? t('askUpdate.again') : t('askUpdate.record')}
            icon={recording ? 'retake' : 'mic'}
            variant="secondary"
            fullWidth
            onPress={() => {
              setRecording(null);
              void recorder.start();
            }}
          />
        )}
      </Section>
      <Section title={t('askUpdate.textTitle')} icon="message">
        <TextField
          testID="ask-update-text"
          label={t('askUpdate.textLabel')}
          placeholder={t('askUpdate.textPlaceholder')}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={500}
        />
      </Section>
      {ask.isError ? (
        <Banner tone="danger" title={t(errorMessageKey(ask.error))} />
      ) : null}
    </Screen>
  );
}
