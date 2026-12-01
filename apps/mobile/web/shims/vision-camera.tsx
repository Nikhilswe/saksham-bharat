/**
 * react-native-vision-camera on the web: the subset Saksham uses (a device, a video output with a
 * recorder, and the <Camera> preview), on getUserMedia + MediaRecorder. A finished clip's "path"
 * is a blob: URL, which the uploader reads like a file.
 */
import { createElement, useEffect, useMemo, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export const CommonResolutions = { HD_16_9: { width: 1280, height: 720 } };

export interface CameraDevice {
  position: 'back' | 'front';
}

export function useCameraDevice(position: 'back' | 'front'): CameraDevice | undefined {
  // Undefined in insecure contexts (plain http on another host), where the app offers upload instead.
  const supported = typeof navigator !== 'undefined' && 'mediaDevices' in navigator;
  return useMemo(() => (supported ? { position } : undefined), [position, supported]);
}

export interface WebRecorder {
  isRecording: boolean;
  recordedDuration: number;
  recordedFileSize: number;
  startRecording(
    onFinished: (path: string) => void,
    onError: (error: Error) => void,
  ): Promise<void>;
  stopRecording(): Promise<void>;
  cancelRecording(): Promise<void>;
}

/** The recording stream is attached by <Camera> once its preview is live. */
export interface CameraVideoOutput {
  stream: MediaStream | null;
  createRecorder(options: { maxDuration: number }): Promise<WebRecorder>;
}

function supportedMime(): string {
  const types = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ];
  return types.find(type => MediaRecorder.isTypeSupported(type)) ?? '';
}

async function waitForStream(output: CameraVideoOutput): Promise<MediaStream> {
  // The preview may still be starting: wait for its stream briefly rather than fail.
  for (let waited = 0; !output.stream && waited < 5000; waited += 100) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!output.stream) throw new Error('Camera is not ready');
  return output.stream;
}

function webRecorder(
  stream: MediaStream,
  maxDuration: number,
  bitRate?: number,
): WebRecorder {
  const mimeType = supportedMime();
  const media = new MediaRecorder(stream, {
    mimeType: mimeType || undefined,
    videoBitsPerSecond: bitRate,
  });
  const chunks: Blob[] = [];
  let startedAt = 0;
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    if (media.state !== 'inactive') media.stop();
  };
  const recorder: WebRecorder = {
    isRecording: false,
    recordedDuration: 0,
    recordedFileSize: 0,
    startRecording: (onFinished, onError) => {
      media.ondataavailable = e => {
        if (e.data.size) chunks.push(e.data);
      };
      media.onerror = () => {
        onError(new Error('Recording failed'));
      };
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
      timer = setTimeout(stop, maxDuration * 1000);
      return Promise.resolve();
    },
    stopRecording: () => {
      stop();
      return Promise.resolve();
    },
    cancelRecording: () => {
      cancelled = true;
      stop();
      return Promise.resolve();
    },
  };
  return recorder;
}

export function useVideoOutput(options: { targetBitRate?: number }): CameraVideoOutput {
  const { targetBitRate } = options;
  return useMemo<CameraVideoOutput>(() => {
    const output: CameraVideoOutput = {
      stream: null,
      createRecorder: async ({ maxDuration }) =>
        webRecorder(await waitForStream(output), maxDuration, targetBitRate),
    };
    return output;
  }, [targetBitRate]);
}

interface CameraProps {
  style?: StyleProp<ViewStyle>;
  device: CameraDevice;
  /** Saksham passes exactly one output (the video output). */
  outputs: CameraVideoOutput[];
  isActive: boolean;
}

/** Live preview: opens the camera and microphone while active and releases them when not. */
export function Camera({ style, device, outputs, isActive }: CameraProps) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [output] = outputs;
  useEffect(() => {
    if (!isActive || !output) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    const release = (s: MediaStream) => {
      s.getTracks().forEach(t => {
        t.stop();
      });
    };
    void navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: device.position === 'back' ? 'environment' : 'user',
          width: 1280,
          height: 720,
        },
        audio: true,
      })
      .then(s => {
        if (stopped) {
          release(s);
          return;
        }
        stream = s;
        output.stream = s;
        if (video.current) video.current.srcObject = s;
      });
    return () => {
      stopped = true;
      if (stream) release(stream);
      output.stream = null;
    };
  }, [device.position, isActive, output]);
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
