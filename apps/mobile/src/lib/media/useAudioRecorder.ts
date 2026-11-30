import { MEDIA_LIMITS } from '@saksham/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createSound } from 'react-native-nitro-sound';

import { AppError, toAppError } from '../errors';

import type { IdGenerator, LocalMedia, MediaFileService } from '@domain';

type Sound = ReturnType<typeof createSound>;

/**
 * Microphone recorder with live metering for the waveform (ADR 0006, ADR 0030:
 * react-native-nitro-sound). One native recorder per hook instance; it is stopped and
 * its listener removed on unmount, and no state is set after that.
 */
export type RecorderStatus =
  'idle' | 'starting' | 'recording' | 'paused' | 'stopped' | 'error';

export interface Recording {
  uri: string;
  durationMs: number;
}

/** Bars kept for the waveform. */
export const WAVEFORM_BARS = 48;
const METER_INTERVAL_S = 0.08;
/** Below this many dBFS is treated as silence. */
const FLOOR_DB = -55;

/** dBFS (−160…0) → 0…1 loudness for the waveform. */
export function normaliseMetering(db: number | undefined): number {
  if (db === undefined || Number.isNaN(db)) return 0;
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB));
}

/** A finished recording as uploadable media (AAC in an MP4 container). */
export async function recordingToMedia(
  recording: Recording,
  deps: { ids: IdGenerator; mediaFiles: MediaFileService },
): Promise<LocalMedia> {
  return {
    mediaId: deps.ids.uuid(),
    kind: 'audio',
    uri: recording.uri,
    mimeType: 'audio/mp4',
    sizeBytes: await deps.mediaFiles.sizeBytes(recording.uri),
    durationMs: Math.max(1, Math.round(recording.durationMs)),
  };
}

export function useAudioRecorder(options: { maxDurationMs?: number } = {}) {
  const maxMs = options.maxDurationMs ?? MEDIA_LIMITS.audio.maxDurationMs;
  const soundRef = useRef<Sound | null>(null);
  const mounted = useRef(true);
  const statusRef = useRef<RecorderStatus>('idle');
  const elapsedRef = useRef(0);
  const [status, setStatusState] = useState<RecorderStatus>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [error, setError] = useState<AppError | null>(null);

  const setStatus = useCallback((next: RecorderStatus) => {
    statusRef.current = next;
    if (mounted.current) setStatusState(next);
  }, []);

  const sound = useCallback(() => {
    soundRef.current ??= createSound();
    return soundRef.current;
  }, []);

  const stop = useCallback(async (): Promise<Recording | null> => {
    const s = soundRef.current;
    if (!s || (statusRef.current !== 'recording' && statusRef.current !== 'paused'))
      return null;
    s.removeRecordBackListener();
    const uri = await s.stopRecorder();
    setStatus('stopped');
    return { uri, durationMs: elapsedRef.current };
  }, [setStatus]);

  /** Resolves true once recording; false if the microphone couldn't start. */
  const start = useCallback(async (): Promise<boolean> => {
    if (statusRef.current === 'recording' || statusRef.current === 'starting')
      return true;
    setError(null);
    setStatus('starting');
    try {
      const s = sound();
      s.setSubscriptionDuration(METER_INTERVAL_S);
      s.addRecordBackListener(meta => {
        if (!mounted.current) return;
        elapsedRef.current = meta.currentPosition;
        setElapsedMs(meta.currentPosition);
        setLevels(prev =>
          [...prev, normaliseMetering(meta.currentMetering)].slice(-WAVEFORM_BARS),
        );
        if (meta.currentPosition >= maxMs) void stop();
      });
      // Mono AAC at 16 kHz: small files that speech-to-text handles well.
      await s.startRecorder(
        undefined,
        {
          AudioChannels: 1,
          AudioSamplingRate: 16_000,
          AudioEncodingBitRate: 32_000,
          AudioQuality: 'medium',
        },
        true,
      );
      elapsedRef.current = 0;
      setElapsedMs(0);
      setLevels([]);
      setStatus('recording');
      return true;
    } catch (e) {
      soundRef.current?.removeRecordBackListener();
      const appError = toAppError(e);
      if (mounted.current)
        setError(
          appError.code === 'UNKNOWN'
            ? new AppError('DEVICE_UNAVAILABLE', { cause: e })
            : appError,
        );
      setStatus('error');
      return false;
    }
  }, [maxMs, setStatus, sound, stop]);

  const pause = useCallback(async () => {
    if (statusRef.current !== 'recording') return;
    await soundRef.current?.pauseRecorder();
    setStatus('paused');
  }, [setStatus]);

  const resume = useCallback(async () => {
    if (statusRef.current !== 'paused') return;
    await soundRef.current?.resumeRecorder();
    setStatus('recording');
  }, [setStatus]);

  /** Stops and discards; safe to call any time (blur, unmount). */
  const cancel = useCallback(() => {
    const s = soundRef.current;
    if (!s) return;
    s.removeRecordBackListener();
    if (statusRef.current === 'recording' || statusRef.current === 'paused') {
      s.stopRecorder().catch(() => undefined);
    }
    setStatus('idle');
  }, [setStatus]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancel();
    };
  }, [cancel]);

  return { status, elapsedMs, levels, error, start, pause, resume, stop, cancel };
}
