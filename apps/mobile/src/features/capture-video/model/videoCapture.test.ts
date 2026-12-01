import {
  cameraActive,
  initialVideoState,
  recordingProgress,
  toFileUri,
  videoMime,
  videoReducer,
} from './videoCapture';

import type { LocalMedia } from '@domain';

const clip: LocalMedia = {
  mediaId: '00000000-0000-4000-8000-000000000001',
  kind: 'video',
  uri: 'file:///c/v.mp4',
  mimeType: 'video/mp4',
  sizeBytes: 100,
  durationMs: 5000,
};

describe('video capture model', () => {
  it('runs ready → recording → preview → retake', () => {
    let s = initialVideoState();
    s = videoReducer(s, { type: 'start' });
    expect(s.phase).toBe('recording');
    expect(videoReducer(s, { type: 'start' })).toBe(s);
    s = videoReducer(s, { type: 'finished', video: clip, at: 'now' });
    expect(s).toEqual({ phase: 'preview', video: clip, capturedAt: 'now', error: null });
    expect(videoReducer(s, { type: 'finished', video: clip, at: 'later' })).toBe(s);
    expect(videoReducer(s, { type: 'retake' })).toEqual(initialVideoState());
  });

  it('recovers from failures and cancellations', () => {
    const recording = videoReducer(initialVideoState(), { type: 'start' });
    expect(videoReducer(recording, { type: 'failed' })).toMatchObject({
      phase: 'ready',
      error: 'recordFailed',
    });
    expect(videoReducer(recording, { type: 'cancelled' }).phase).toBe('ready');
    const ready = initialVideoState();
    expect(videoReducer(ready, { type: 'cancelled' })).toBe(ready);
  });

  it('starts imported videos at preview', () => {
    expect(initialVideoState(clip, 'at')).toMatchObject({
      phase: 'preview',
      capturedAt: 'at',
    });
    expect(initialVideoState(clip).capturedAt).toBeNull();
  });

  it('runs the camera only while visible and needed', () => {
    expect(cameraActive('ready', true, true)).toBe(true);
    expect(cameraActive('recording', false, true)).toBe(false);
    expect(cameraActive('recording', true, false)).toBe(false);
    expect(cameraActive('preview', true, true)).toBe(false);
  });

  it('has small helpers for progress, URIs and types', () => {
    expect(recordingProgress(30_000)).toBe(0.5);
    expect(recordingProgress(90_000)).toBe(1);
    expect(recordingProgress(-1)).toBe(0);
    expect(toFileUri('/tmp/a.mov')).toBe('file:///tmp/a.mov');
    expect(toFileUri('file:///tmp/a.mov')).toBe('file:///tmp/a.mov');
    expect(videoMime('/tmp/A.MOV')).toBe('video/quicktime');
    expect(videoMime('/tmp/a.mp4')).toBe('video/mp4');
  });
});

describe('toFileUri', () => {
  it('turns a bare path into a file URI and keeps URIs that have a scheme', () => {
    expect(toFileUri('/tmp/clip.mp4')).toBe('file:///tmp/clip.mp4');
    expect(toFileUri('file:///tmp/clip.mp4')).toBe('file:///tmp/clip.mp4');
    // Web recordings are blob URLs; prefixing them would make the file unreadable.
    expect(toFileUri('blob:https://example.com/1234')).toBe(
      'blob:https://example.com/1234',
    );
    expect(toFileUri('content://media/external/video/1')).toBe(
      'content://media/external/video/1',
    );
  });
});
