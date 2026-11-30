import { useCallback, useEffect, useRef, useState } from 'react';

import type { CameraVideoOutput } from 'react-native-vision-camera';

type Recorder = Awaited<ReturnType<CameraVideoOutput['createRecorder']>>;

export interface FinishedClip {
  path: string;
  durationMs: number;
  sizeBytes: number;
}

/**
 * Drives a VisionCamera recorder: start (capped at `maxMs`), stop, elapsed time.
 * Cancels an in-progress recording on unmount and never sets state afterwards.
 */
export function useVideoRecorder(output: CameraVideoOutput, maxMs: number) {
  const recorder = useRef<Recorder | null>(null);
  const mounted = useRef(true);
  const startedAt = useRef(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      setElapsedMs(Date.now() - startedAt.current);
    }, 250);
    return () => {
      clearInterval(id);
    };
  }, [recording]);

  const cancel = useCallback(() => {
    const r = recorder.current;
    recorder.current = null;
    if (r?.isRecording) r.cancelRecording().catch(() => undefined);
    if (mounted.current) setRecording(false);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancel();
    };
  }, [cancel]);

  const start = useCallback(
    async (callbacks: {
      onFinished: (clip: FinishedClip) => void;
      onError: (error: Error) => void;
    }) => {
      const r = await output.createRecorder({ maxDuration: maxMs / 1000 });
      recorder.current = r;
      startedAt.current = Date.now();
      setElapsedMs(0);
      setRecording(true);
      await r.startRecording(
        path => {
          const durationMs = Math.min(
            maxMs,
            Math.round(r.recordedDuration * 1000) || Date.now() - startedAt.current,
          );
          recorder.current = null;
          if (!mounted.current) return;
          setRecording(false);
          callbacks.onFinished({
            path,
            durationMs,
            sizeBytes: Math.max(1, Math.round(r.recordedFileSize)),
          });
        },
        error => {
          recorder.current = null;
          if (!mounted.current) return;
          setRecording(false);
          callbacks.onError(error);
        },
      );
    },
    [maxMs, output],
  );

  const stop = useCallback(async () => {
    await recorder.current?.stopRecording();
  }, []);

  return { start, stop, cancel, elapsedMs, recording };
}
