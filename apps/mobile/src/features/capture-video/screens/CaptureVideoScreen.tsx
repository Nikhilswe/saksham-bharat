import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import {
  Camera,
  CommonResolutions,
  useCameraDevice,
  useVideoOutput,
} from 'react-native-vision-camera';

import { errorMessageKey } from '@lib/errors';
import { formatDateTime, formatDuration } from '@lib/format';
import { useAppActive, useMountedRef } from '@lib/hooks';
import {
  useCaptureErrorBanner,
  usePlaceChip,
  useUploadPanel,
} from '@lib/media/captureCopy';
import { pickReportMedia } from '@lib/media/picker';
import { useCapturePlace } from '@lib/media/useCapturePlace';
import { useStartReport } from '@lib/media/useStartReport';
import { isUsable, usePermission } from '@lib/permissions';
import { useIsOnline } from '@lib/queries';
import { useServices } from '@lib/services';
import {
  Banner,
  Button,
  Chip,
  EmptyState,
  GlassCard,
  IconButton,
  LoadingState,
  PermissionPrompt,
  ProgressBar,
  ProgressPanel,
  Screen,
  ScreenHeader,
  Section,
  Text,
  useTheme,
} from '@ui';

import { useConfirmResolution } from '../hooks/useConfirmResolution';
import { useVideoRecorder } from '../hooks/useVideoRecorder';
import {
  cameraActive,
  initialVideoState,
  MAX_VIDEO_MS,
  recordingProgress,
  toFileUri,
  videoMime,
  videoReducer,
} from '../model/videoCapture';

import type { LocalMedia } from '@domain';

export interface CaptureVideoScreenProps {
  purpose: 'report' | 'confirmResolution';
  complaintId?: string;
  /** A gallery video from Home's Upload: starts at preview. */
  imported?: LocalMedia;
  onClose: () => void;
  /** Report created; the draft is being written. */
  onReportStarted: (complaintId: string) => void;
  /** Resolution confirmed and the complaint closed. */
  onConfirmed: (complaintId: string) => void;
  /** Out of reports this month: show plans. */
  onOpenPlans?: () => void;
}

/**
 * M5: record ≤ 60 s with GPS and time attached, preview, retake, then upload and hand
 * over to drafting. The camera only runs while focused and in the foreground.
 */
export function CaptureVideoScreen(props: CaptureVideoScreenProps) {
  const { t } = useTranslation(['capture', 'common', 'errors']);
  const services = useServices();
  const camera = usePermission('camera');
  const mic = usePermission('microphone');
  const [state, dispatch] = useReducer(videoReducer, props.imported, imported =>
    initialVideoState(
      imported,
      imported ? services.clock.now().toISOString() : undefined,
    ),
  );
  const [imported, setImported] = useState<LocalMedia | null>(null);

  const onFailed = useCallback(() => {
    dispatch({ type: 'failed' });
  }, []);
  const onCancelled = useCallback(() => {
    dispatch({ type: 'cancelled' });
  }, []);
  const title =
    props.purpose === 'confirmResolution' ? t('video.confirmTitle') : t('video.title');
  const close = (
    <IconButton
      icon="close"
      accessibilityLabel={t('common:actions.close')}
      onPress={props.onClose}
      variant="surface"
    />
  );

  if (state.phase === 'preview' && state.video) {
    return (
      <VideoPreview
        {...props}
        video={state.video}
        capturedAt={state.capturedAt}
        onRetake={() => {
          dispatch({ type: 'retake' });
        }}
      />
    );
  }
  if (imported) {
    return (
      <VideoPreview
        {...props}
        video={imported}
        capturedAt={services.clock.now().toISOString()}
        onRetake={() => {
          setImported(null);
        }}
      />
    );
  }

  const granted = isUsable(camera.state) && isUsable(mic.state);
  if (camera.state === null || mic.state === null) {
    return (
      <Screen header={<ScreenHeader title={title} right={close} />}>
        <LoadingState label={t('common:states.loading')} />
      </Screen>
    );
  }
  if (!granted) {
    const blocked = camera.state === 'blocked' || mic.state === 'blocked';
    return (
      <Screen
        testID="capture-video-permission"
        header={<ScreenHeader title={title} right={close} />}
      >
        <PermissionPrompt
          testID="capture-video-permission-prompt"
          icon="camera"
          title={t('permission.cameraTitle')}
          message={t('permission.cameraMessage')}
          blocked={blocked}
          blockedTitle={t('permission.blockedTitle')}
          blockedMessage={t('permission.blockedMessage')}
          allowLabel={t('common:actions.allow')}
          settingsLabel={t('common:actions.openSettings')}
          onAllow={() => {
            void (async () => {
              if (!isUsable(camera.state)) await camera.request();
              if (!isUsable(mic.state)) await mic.request();
            })();
          }}
          onOpenSettings={() => void camera.openSettings()}
        />
      </Screen>
    );
  }

  return (
    <CameraStage
      {...props}
      title={title}
      error={state.error}
      phase={state.phase}
      onStart={() => {
        dispatch({ type: 'start' });
      }}
      onFinished={(video, at) => {
        dispatch({ type: 'finished', video, at });
      }}
      onFailed={onFailed}
      onCancelled={onCancelled}
      onImported={setImported}
    />
  );
}

function CameraStage({
  title,
  phase,
  error,
  onClose,
  onStart,
  onFinished,
  onFailed,
  onCancelled,
  onImported,
  purpose,
}: CaptureVideoScreenProps & {
  title: string;
  phase: 'ready' | 'recording' | 'preview';
  error: 'recordFailed' | null;
  onStart: () => void;
  onFinished: (video: LocalMedia, at: string) => void;
  onFailed: () => void;
  onCancelled: () => void;
  onImported: (video: LocalMedia) => void;
}) {
  const { t } = useTranslation(['capture', 'common', 'errors']);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const services = useServices();
  const mounted = useMountedRef();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const device = useCameraDevice('back');
  // ~720p at a capped bitrate: the compression step for video (ADR 0006).
  const output = useVideoOutput({
    targetResolution: CommonResolutions.HD_16_9,
    targetBitRate: 2_500_000,
    enableAudio: true,
  });
  const recorder = useVideoRecorder(output, MAX_VIDEO_MS);
  const place = useCapturePlace();
  const placeChip = usePlaceChip(place.state, place.retry);
  const [pickError, setPickError] = useState<unknown>(null);
  const active = cameraActive(phase, focused, appActive);
  const recording = phase === 'recording';

  // Leaving the screen (or the app) mid-recording discards the clip and frees the camera.
  const { cancel } = recorder;
  useEffect(() => {
    if (focused && appActive) return;
    cancel();
    onCancelled();
  }, [appActive, cancel, focused, onCancelled]);

  const pickInstead = async () => {
    try {
      const media = await pickReportMedia(services.ids);
      const video = media.find(m => m.kind === 'video');
      if (mounted.current && video) onImported(video);
    } catch (e) {
      if (mounted.current) setPickError(e);
    }
  };

  if (!device) {
    return (
      <Screen
        testID="capture-video-unavailable"
        header={
          <ScreenHeader
            title={title}
            right={
              <IconButton
                icon="close"
                accessibilityLabel={t('common:actions.close')}
                onPress={onClose}
              />
            }
          />
        }
      >
        <Section>
          <EmptyState
            icon="camera"
            title={t('video.unavailableTitle')}
            message={t('video.unavailableMessage')}
            actionLabel={t('video.uploadInstead')}
            onAction={() => void pickInstead()}
          />
        </Section>
        {pickError ? (
          <Banner tone="danger" title={t(errorMessageKey(pickError))} />
        ) : null}
      </Screen>
    );
  }

  const toggle = async () => {
    if (recording) {
      await recorder.stop();
      return;
    }
    onStart();
    try {
      await recorder.start({
        onFinished: clip => {
          void (async () => {
            const uri = toFileUri(clip.path);
            const sizeBytes =
              clip.sizeBytes > 1
                ? clip.sizeBytes
                : await services.mediaFiles.sizeBytes(uri);
            onFinished(
              {
                mediaId: services.ids.uuid(),
                kind: 'video',
                uri,
                mimeType: videoMime(clip.path),
                sizeBytes,
                durationMs: Math.max(1000, clip.durationMs),
              },
              services.clock.now().toISOString(),
            );
          })();
        },
        onError: onFailed,
      });
    } catch {
      onFailed();
    }
  };

  return (
    <View
      testID="capture-video-camera"
      style={[styles.fill, { backgroundColor: theme.colors.background }]}
    >
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        outputs={[output]}
        isActive={active}
        enableNativeTapToFocusGesture
      />
      <View
        style={[
          styles.top,
          {
            paddingTop: insets.top + theme.spacing.sm,
            paddingHorizontal: theme.layout.gutter,
            gap: theme.spacing.sm,
          },
        ]}
      >
        <IconButton
          icon="close"
          accessibilityLabel={t('common:actions.close')}
          onPress={onClose}
        />
        <View style={styles.grow}>
          <Chip testID="capture-place" {...placeChip} />
        </View>
      </View>
      <View
        style={[
          styles.bottom,
          {
            paddingBottom: insets.bottom + theme.spacing.lg,
            paddingHorizontal: theme.layout.gutter,
          },
        ]}
      >
        <GlassCard elevation="floating" radius="xxl" padding="lg">
          <View style={{ gap: theme.spacing.md }}>
            <Text variant="callout" tone="secondary" align="center">
              {purpose === 'confirmResolution' ? t('video.confirmHint') : t('video.hint')}
            </Text>
            {recording ? (
              <>
                <ProgressBar
                  value={recordingProgress(recorder.elapsedMs)}
                  accessibilityLabel={t('video.stop')}
                />
                <Text variant="headline" align="center" accessibilityLiveRegion="polite">
                  {t('video.timer', {
                    elapsed: formatDuration(recorder.elapsedMs),
                    max: formatDuration(MAX_VIDEO_MS),
                  })}
                </Text>
              </>
            ) : null}
            {error ? <Banner tone="danger" title={t('video.recordError')} /> : null}
            <Button
              testID={recording ? 'capture-video-stop' : 'capture-video-record'}
              label={recording ? t('video.stop') : t('video.record')}
              icon={recording ? 'stop' : 'video'}
              size="lg"
              fullWidth
              variant={recording ? 'secondary' : 'primary'}
              onPress={() => void toggle()}
            />
          </View>
        </GlassCard>
      </View>
    </View>
  );
}

function VideoPreview({
  purpose,
  complaintId,
  video,
  capturedAt,
  onRetake,
  onClose,
  onReportStarted,
  onConfirmed,
  onOpenPlans,
}: CaptureVideoScreenProps & {
  video: LocalMedia;
  capturedAt: string | null;
  onRetake: () => void;
}) {
  const { t, i18n } = useTranslation(['capture', 'common', 'errors']);
  const theme = useTheme();
  const focused = useIsFocused();
  const online = useIsOnline();
  const { width } = useWindowDimensions();
  const place = useCapturePlace();
  const placeChip = usePlaceChip(place.state, place.retry);
  const report = useStartReport('CaptureVideo');
  const confirm = useConfirmResolution(complaintId);
  const panel = useUploadPanel(report.progress);
  const busy = report.isPending || confirm.isPending;
  const error = report.error ?? confirm.error;
  const height = Math.round(((width - theme.layout.gutter * 2) * 16) / 9);
  const isConfirm = purpose === 'confirmResolution';
  const ready = isConfirm || place.state.status === 'found';

  const use = () => {
    if (isConfirm) {
      confirm.run(video, {
        onSuccess: c => {
          onConfirmed(c.id);
        },
      });
      return;
    }
    if (place.state.status !== 'found') return;
    report.run(
      {
        media: [video],
        place: place.state.place,
        capturedAt: capturedAt ?? new Date().toISOString(),
      },
      {
        onSuccess: c => {
          onReportStarted(c.id);
        },
      },
    );
  };

  const errorBanner = useCaptureErrorBanner(error, { onRetry: use, onOpenPlans });

  return (
    <Screen
      testID="capture-video-preview"
      scroll
      header={
        <ScreenHeader
          title={t('video.previewTitle')}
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
          <View style={[styles.row, { gap: theme.spacing.md }]}>
            <Button
              testID="capture-video-retake"
              label={t('video.retake')}
              icon="retake"
              variant="secondary"
              style={styles.grow}
              onPress={onRetake}
            />
            <Button
              testID="capture-video-use"
              label={isConfirm ? t('video.sendConfirmation') : t('video.use')}
              icon="check"
              style={styles.grow}
              disabled={!ready || !online}
              onPress={use}
            />
          </View>
        )
      }
    >
      <Section>
        <View
          style={[
            styles.player,
            {
              height: Math.min(height, 420),
              borderRadius: theme.radius.lg,
              backgroundColor: theme.colors.skeleton,
            },
          ]}
        >
          <Video
            source={{ uri: video.uri }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            repeat
            controls
            paused={!focused || busy}
          />
        </View>
        <Text variant="footnote" tone="secondary">
          {t('video.recordedMeta', {
            duration: formatDuration(video.durationMs ?? 0),
            time: capturedAt ? formatDateTime(capturedAt, i18n.language) : '',
          })}
        </Text>
        {isConfirm ? null : <Chip testID="capture-place" {...placeChip} />}
      </Section>
      {online ? null : (
        <Banner tone="warning" icon="wifiOff" title={t('errors:OFFLINE')} />
      )}
      {busy ? <ProgressPanel testID="capture-upload" icon="upload" {...panel} /> : null}
      {errorBanner && !busy ? (
        <Banner testID="capture-upload-error" {...errorBanner} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
  },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  grow: { flex: 1 },
  row: { flexDirection: 'row' },
  player: { overflow: 'hidden' },
});
