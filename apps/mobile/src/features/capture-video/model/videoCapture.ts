import { MEDIA_LIMITS } from '@saksham/contracts';

import type { LocalMedia } from '@domain';

/**
 * Video capture as a small state machine:
 *   ready → recording → preview → (retake → ready) | (use → upload).
 * Pure, so the screen only renders it and dispatches events.
 */
export type VideoPhase = 'ready' | 'recording' | 'preview';

export interface VideoState {
  phase: VideoPhase;
  video: LocalMedia | null;
  /** When the clip was recorded (ISO), attached to the report as `capturedAt`. */
  capturedAt: string | null;
  error: 'recordFailed' | null;
}

export type VideoEvent =
  | { type: 'start' }
  | { type: 'finished'; video: LocalMedia; at: string }
  | { type: 'failed' }
  | { type: 'retake' }
  | { type: 'cancelled' };

export const MAX_VIDEO_MS = MEDIA_LIMITS.video.maxDurationMs;

export function initialVideoState(imported?: LocalMedia, at?: string): VideoState {
  return imported
    ? { phase: 'preview', video: imported, capturedAt: at ?? null, error: null }
    : { phase: 'ready', video: null, capturedAt: null, error: null };
}

export function videoReducer(state: VideoState, event: VideoEvent): VideoState {
  switch (event.type) {
    case 'start':
      return state.phase === 'ready'
        ? { ...state, phase: 'recording', error: null }
        : state;
    case 'finished':
      return state.phase === 'recording'
        ? { phase: 'preview', video: event.video, capturedAt: event.at, error: null }
        : state;
    case 'failed':
      return { ...state, phase: 'ready', error: 'recordFailed' };
    case 'retake':
      return initialVideoState();
    case 'cancelled':
      return state.phase === 'recording' ? { ...state, phase: 'ready' } : state;
  }
}

/** The camera runs only while it's needed and the screen is visible (releases on blur). */
export function cameraActive(
  phase: VideoPhase,
  focused: boolean,
  appActive: boolean,
): boolean {
  return focused && appActive && (phase === 'ready' || phase === 'recording');
}

/** 0–1 of the 60 s limit. */
export function recordingProgress(elapsedMs: number): number {
  return Math.min(1, Math.max(0, elapsedMs / MAX_VIDEO_MS));
}

/** VisionCamera reports a filesystem path; React Native wants a `file://` URI. */
/** A bare path becomes a file:// URI; anything that already has a scheme (file:, blob:, content:) is kept. */
export function toFileUri(path: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(path) ? path : `file://${path}`;
}

export function videoMime(path: string): 'video/mp4' | 'video/quicktime' {
  return path.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4';
}
