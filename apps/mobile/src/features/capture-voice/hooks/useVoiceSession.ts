import { useCallback, useEffect, useRef, useState } from 'react';

import { useAudioRecorder, type Recording } from '@lib/media/useAudioRecorder';
import { useServices } from '@lib/services';

import type { VoicePhase } from '../model/voiceCapture';
import type { PartialTranscript, SpeechSession } from '@domain';

/**
 * The microphone recording and the live transcript, kept in step: listen, pause,
 * done (paused), speak again (resume), finish (stop, returning the file). Everything
 * is released on `release()` (blur) and on unmount.
 */
export function useVoiceSession() {
  const { speech } = useServices();
  const recorder = useAudioRecorder();
  const { start, pause: pauseRecorder, resume: resumeRecorder, stop, cancel } = recorder;
  const session = useRef<SpeechSession | null>(null);
  const mounted = useRef(true);
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [transcript, setTranscript] = useState<PartialTranscript | null>(null);
  const [speechError, setSpeechError] = useState(false);

  const startSpeech = useCallback(() => {
    session.current?.cancel();
    session.current = speech.start({
      onPartial: t => {
        if (mounted.current) setTranscript(t);
      },
      onError: () => {
        if (mounted.current) setSpeechError(true);
      },
    });
  }, [speech]);

  const listen = useCallback(async () => {
    setSpeechError(false);
    if (!(await start())) return;
    startSpeech();
    if (mounted.current) setPhase('listening');
  }, [start, startSpeech]);

  const pause = useCallback(
    async (next: 'paused' | 'done' = 'paused') => {
      await pauseRecorder();
      session.current?.pause();
      if (mounted.current) setPhase(next);
    },
    [pauseRecorder],
  );

  const resume = useCallback(async () => {
    await resumeRecorder();
    session.current?.resume();
    if (mounted.current) setPhase('listening');
  }, [resumeRecorder]);

  /** Stops for good; resolves with the recording (if any) and the final transcript. */
  const finish = useCallback(async (): Promise<{
    recording: Recording | null;
    transcript: PartialTranscript | null;
  }> => {
    const recording = await stop();
    const final = (await session.current?.stop()) ?? null;
    session.current = null;
    return { recording, transcript: final };
  }, [stop]);

  const release = useCallback(() => {
    cancel();
    session.current?.cancel();
    session.current = null;
    if (mounted.current) setPhase(p => (p === 'idle' ? p : 'idle'));
  }, [cancel]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.current?.cancel();
      session.current = null;
    };
  }, []);

  return {
    phase,
    transcript,
    levels: recorder.levels,
    elapsedMs: recorder.elapsedMs,
    micError: recorder.error,
    speechError,
    spoke: phase !== 'idle' && recorder.elapsedMs > 0,
    listen,
    pause,
    resume,
    finish,
    release,
  };
}
