import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { uploadMedia, type LocalMedia } from '@domain';
import { errorMessageKey } from '@lib/errors';
import { useMountedRef } from '@lib/hooks';
import {
  useCaptureErrorBanner,
  usePlaceChip,
  useUploadPanel,
} from '@lib/media/captureCopy';
import { pickImages, takePhoto } from '@lib/media/picker';
import { recordingToMedia } from '@lib/media/useAudioRecorder';
import { useCapturePlace } from '@lib/media/useCapturePlace';
import { useStartReport } from '@lib/media/useStartReport';
import { isUsable, usePermission } from '@lib/permissions';
import {
  queryKeys,
  useComplaint,
  useIsOnline,
  useQueryClient,
  useWriteMutation,
} from '@lib/queries';
import { useServices } from '@lib/services';
import {
  Banner,
  Button,
  Chip,
  IconButton,
  PermissionPrompt,
  ProgressPanel,
  Screen,
  ScreenHeader,
  Text,
} from '@ui';

import { ListeningPanel, TranscriptCard } from '../components/ListeningPanel';
import { PhotosSection } from '../components/PhotosSection';
import { useVoiceSession } from '../hooks/useVoiceSession';
import {
  addImages,
  canContinue,
  remainingImages,
  removeImage,
  reportMedia,
} from '../model/voiceCapture';

export interface CaptureVoiceScreenProps {
  purpose: 'report' | 'addDetails';
  complaintId?: string;
  /** Photos picked on Home's Upload. */
  initialImages?: LocalMedia[];
  onClose: () => void;
  /** A new report was created (report) or the draft is being re-written (addDetails). */
  onDone: (complaintId: string) => void;
  /** Out of reports this month: show plans. */
  onOpenPlans?: () => void;
}

/**
 * M6: speak in any language with a live waveform and transcript, add up to five
 * photos, then hand over to drafting. The microphone is released on blur.
 */
export function CaptureVoiceScreen({
  purpose,
  complaintId,
  initialImages,
  onClose,
  onDone,
  onOpenPlans,
}: CaptureVoiceScreenProps) {
  const { t } = useTranslation(['capture', 'common', 'errors']);
  const services = useServices();
  const client = useQueryClient();
  const mounted = useMountedRef();
  const online = useIsOnline();
  const mic = usePermission('microphone');
  const voice = useVoiceSession();
  const place = useCapturePlace();
  const placeChip = usePlaceChip(place.state, place.retry);
  const [images, setImages] = useState<LocalMedia[]>(() =>
    addImages([], initialImages ?? []),
  );
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState<unknown>(null);
  const report = useStartReport('CaptureVoice');
  const panel = useUploadPanel(report.progress);
  const isDetails = purpose === 'addDetails';
  const complaint = useComplaint(complaintId ?? '', {
    enabled: isDetails && !!complaintId,
  });

  const addDetails = useWriteMutation(
    async (audio: LocalMedia, ctx) => {
      const draft = complaint.data?.draft;
      if (!complaintId || !draft) throw new Error('No draft to add to');
      const audioMediaId = await uploadMedia(
        { uploader: services.media, files: services.mediaFiles, ids: services.ids },
        audio,
        ctx.correlationId,
      );
      const result = await services.complaints.addDetails(
        complaintId,
        { expectedVersion: draft.version, audioMediaId },
        ctx,
      );
      services.audit.record({
        type: 'complaint.details_added',
        subject: { kind: 'complaint', id: complaintId },
        correlationId: ctx.correlationId,
        changes: [{ field: 'status', before: 'DRAFT_READY', after: result.status }],
        metadata: { fromVersion: draft.version },
        screen: 'CaptureVoice',
      });
      client.setQueryData(queryKeys.complaints.detail(complaintId), result);
      return result;
    },
    { retry: false },
  );

  // Free the microphone whenever this screen isn't visible.
  const { release } = voice;
  useFocusEffect(useCallback(() => release, [release]));

  const pick = async (fromCamera: boolean) => {
    setPickError(null);
    setPicking(true);
    try {
      const picked = fromCamera
        ? [await takePhoto(services.ids)].filter((m): m is LocalMedia => m !== null)
        : await pickImages(services.ids, remainingImages(images));
      if (mounted.current) setImages(prev => addImages(prev, picked));
    } catch (e) {
      if (mounted.current) setPickError(e);
    } finally {
      if (mounted.current) setPicking(false);
    }
  };

  const busy = report.isPending || addDetails.isPending;
  const ready =
    canContinue({ purpose, spoke: voice.spoke, images: images.length }) &&
    online &&
    (isDetails || place.state.status === 'found');

  const submit = async () => {
    const { recording, transcript } = await voice.finish();
    const audio = recording ? await recordingToMedia(recording, services) : null;
    if (isDetails) {
      if (audio)
        addDetails.run(audio, {
          onSuccess: c => {
            onDone(c.id);
          },
        });
      return;
    }
    if (place.state.status !== 'found') return;
    report.run(
      {
        media: reportMedia(audio, images),
        place: place.state.place,
        capturedAt: services.clock.now().toISOString(),
        spokenLanguageHint: transcript?.language,
      },
      {
        onSuccess: c => {
          onDone(c.id);
        },
      },
    );
  };

  const micReady = isUsable(mic.state);
  const error = report.error ?? addDetails.error;
  const errorBanner = useCaptureErrorBanner(error, { onOpenPlans });

  return (
    <Screen
      testID="capture-voice-screen"
      scroll
      header={
        <ScreenHeader
          title={isDetails ? t('voice.addDetailsTitle') : t('voice.title')}
          subtitle={t('voice.subtitle')}
          right={
            <IconButton
              icon="close"
              accessibilityLabel={t('common:actions.close')}
              onPress={onClose}
            />
          }
        />
      }
      footer={
        busy ? null : (
          <>
            {!ready && !voice.spoke && images.length === 0 ? (
              <Text variant="footnote" tone="secondary" align="center">
                {t('voice.needSomething')}
              </Text>
            ) : null}
            <Button
              testID="voice-review"
              label={isDetails ? t('voice.addToDraft') : t('voice.review')}
              icon="forward"
              iconPosition="end"
              size="lg"
              fullWidth
              disabled={!ready}
              onPress={() => void submit()}
            />
          </>
        )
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
      {isDetails ? null : <Chip testID="capture-place" {...placeChip} />}
      {mic.state !== null && !micReady ? (
        <PermissionPrompt
          testID="voice-permission"
          icon="mic"
          title={t('permission.micTitle')}
          message={t('permission.micMessage')}
          blocked={mic.state === 'blocked'}
          blockedTitle={t('permission.blockedTitle')}
          blockedMessage={t('permission.blockedMessage')}
          allowLabel={t('common:actions.allow')}
          settingsLabel={t('common:actions.openSettings')}
          onAllow={() => void mic.request()}
          onOpenSettings={() => void mic.openSettings()}
        />
      ) : (
        <ListeningPanel
          phase={voice.phase}
          levels={voice.levels}
          elapsedMs={voice.elapsedMs}
          transcript={voice.transcript}
          disabled={busy || mic.state === null}
          onStart={() => void voice.listen()}
          onPause={() => void voice.pause('paused')}
          onResume={() => void (voice.phase === 'idle' ? voice.listen() : voice.resume())}
          onDone={() => void voice.pause('done')}
        />
      )}
      {voice.micError ? <Banner tone="danger" title={t('voice.micError')} /> : null}
      <TranscriptCard transcript={voice.transcript} />
      {isDetails ? null : (
        <PhotosSection
          images={images}
          busy={picking || busy}
          onTakePhoto={() => void pick(true)}
          onChoosePhotos={() => void pick(false)}
          onRemove={id => {
            setImages(prev => removeImage(prev, id));
          }}
        />
      )}
      {pickError ? <Banner tone="danger" title={t(errorMessageKey(pickError))} /> : null}
      {busy ? <ProgressPanel testID="capture-upload" {...panel} /> : null}
      {errorBanner && !busy ? (
        <Banner testID="capture-upload-error" {...errorBanner} />
      ) : null}
    </Screen>
  );
}
