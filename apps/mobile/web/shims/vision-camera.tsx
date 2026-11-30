/**
 * react-native-vision-camera on the web: the subset Saksham uses (device, video output with a
 * recorder, and the <Camera> preview), on getUserMedia + MediaRecorder. A finished clip's "path" is
 * a blob: URL, which the uploader reads like a file.
 */
import { createElement, useEffect, useMemo, useRef } from 'react';
import { View, type ViewStyle } from 'react-native';

export const CommonResolutions = { HD_16_9: { width: 1280, height: 720 } };

export interface CameraDevice {
  position: 'back' | 'front';
}

export function useCameraDevice(position: 'back' | 'front'): CameraDevice | undefined {
  const supported = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  return useMemo(() => (supported ? { position } : undefined), [position, supported]);
}

/** The recording stream is attached by <Camera> once the preview is live. */
export interface CameraVideoOutput {
  stream: MediaStream | null;
  options: { targetBitRate?: number };
  createRecorder(options: { maxDuration: number }): Promise<WebRecorder>;
}

export interface WebRecorder {
  isRecording: boolean;
  recordedDuration: number;
  recordedFileSize: number;
  startRecording(onFinished: (path: string) => void, onError: (error: Error) => void): Promise<void>;
  stopRecording(): Promise<void>;
  cancelRecording(): Promise<void>;
}

function pickMime(): string {
  for (const type of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

export function useVideoOutput(options: { targetBitRate?: number }): CameraVideoOutput {
  return useMemo<CameraVideoOutput>(() => {
    const output: CameraVideoOutput = {
      stream: null,
      options,
      createRecorder: async ({ maxDuration }) => {
        if (!output.stream) throw new Error('Camera is not ready');
        const mimeType = pickMime();
        const media = new MediaRecorder(output.stream, {
          mimeType: mimeType || undefined,
          videoBitsPerSecond: options.targetBitRate,
        });
        const chunks: Blob[] = [];
        let startedAt = 0;
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const recorder: WebRecorder = {
          isRecording: false,
          recordedDuration: 0,
          recordedFileSize: 0,
          startRecording: async (onFinished, onError) => {
            media.ondataavailable = e => e.data.size && chunks.push(e.data);
            media.onerror = () => onError(new Error('Recording failed'));
            media.onstop = () => {
              recorder.isRecording = false;
              if (timer) clearTimeout(timer);
              if (cancelled) return;
              const blob = new Blob(chunks, { type: (mimeType || 'video/webm').split(';')[0] });
              recorder.recordedDuration = (Date.now() - startedAt) / 1000;
              recorder.recordedFileSize = blob.size;
              onFinished(URL.createObjectURL(blob));
            };
            startedAt = Date.now();
            media.start(1000);
            recorder.isRecording = true;
            timer = setTimeout(() => media.state !== 'inactive' && media.stop(), maxDuration * 1000);
          },
          stopRecording: async () => {
            if (media.state !== 'inactive') media.stop();
          },
          cancelRecording: async () => {
            cancelled = true;
            if (media.state !== 'inactive') media.stop();
          },
        };
        return recorder;
      },
    };
    return output;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

interface CameraProps {
  style?: ViewStyle | ViewStyle[];
  device: CameraDevice;
  outputs: CameraVideoOutput[];
  isActive: boolean;
}

/** Live preview: opens the camera and microphone while active and releases them when not. */
export function Camera({ style, device, outputs, isActive }: CameraProps) {
  const video = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (!isActive) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    void navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: device.position === 'back' ? 'environment' : 'user', width: 1280, height: 720 },
        audio: true,
      })
      .then(s => {
        if (stopped) return s.getTracks().forEach(t => t.stop());
        stream = s;
        outputs.forEach(o => (o.stream = s));
        if (video.current) video.current.srcObject = s;
      });
    return () => {
      stopped = true;
      stream?.getTracks().forEach(t => t.stop());
      outputs.forEach(o => (o.stream = null));
    };
  }, [device.position, isActive, outputs]);
  return (
    <View style={style}>
      {createElement('video', {
        ref: video,
        autoPlay: true,
        muted: true,
        playsInline: true,
        style: { width: '100%', height: '100%', objectFit: 'cover', background: '#000' },
      })}
    </View>
  );
}
