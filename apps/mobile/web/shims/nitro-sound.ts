/**
 * react-native-nitro-sound on the web: the recorder API Saksham uses, on getUserMedia +
 * MediaRecorder, with live metering (dB) from a Web Audio analyser for the waveform.
 */
interface RecordBack {
  currentPosition: number;
  currentMetering: number;
}

export function createSound() {
  let media: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let listener: ((meta: RecordBack) => void) | null = null;
  let tick: ReturnType<typeof setInterval> | null = null;
  let intervalMs = 100;
  let elapsed = 0;
  let resumedAt = 0;
  const chunks: Blob[] = [];

  const position = () => elapsed + (media?.state === 'recording' ? Date.now() - resumedAt : 0);
  const meter = () => {
    if (!analyser) return -160;
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    const rms = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length);
    return rms > 0 ? 20 * Math.log10(rms) : -160;
  };
  const cleanup = () => {
    if (tick) clearInterval(tick);
    tick = null;
    stream?.getTracks().forEach(t => t.stop());
    void context?.close();
    stream = null;
    context = null;
    analyser = null;
  };

  return {
    setSubscriptionDuration(seconds: number) {
      intervalMs = Math.max(30, seconds * 1000);
    },
    addRecordBackListener(cb: (meta: RecordBack) => void) {
      listener = cb;
    },
    removeRecordBackListener() {
      listener = null;
    },
    async startRecorder() {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
      context = new AudioContext();
      analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const mimeType = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
      media = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunks.length = 0;
      media.ondataavailable = e => e.data.size && chunks.push(e.data);
      media.start(1000);
      elapsed = 0;
      resumedAt = Date.now();
      tick = setInterval(() => listener?.({ currentPosition: position(), currentMetering: meter() }), intervalMs);
      return 'recording';
    },
    async pauseRecorder() {
      if (media?.state === 'recording') {
        elapsed += Date.now() - resumedAt;
        media.pause();
      }
      return 'paused';
    },
    async resumeRecorder() {
      if (media?.state === 'paused') {
        resumedAt = Date.now();
        media.resume();
      }
      return 'recording';
    },
    async stopRecorder(): Promise<string> {
      const recorder = media;
      if (!recorder || recorder.state === 'inactive') {
        cleanup();
        return '';
      }
      const done = new Promise<void>(resolve => (recorder.onstop = () => resolve()));
      if (recorder.state === 'recording') elapsed += Date.now() - resumedAt;
      recorder.stop();
      await done;
      cleanup();
      const type = (recorder.mimeType || 'audio/webm').split(';')[0];
      return URL.createObjectURL(new Blob(chunks, { type }));
    },
  };
}
