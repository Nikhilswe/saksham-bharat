import type { MockRuntime } from './runtime';
import type { PartialTranscript, SpeechService, SpeechSession } from '@domain';
import type { LanguageCode } from '@saksham/contracts';

/** A scripted Hindi report, revealed phrase by phrase like streaming speech-to-text. */
const SCRIPT: { original: string; english: string }[] = [
  { original: 'हमारी गली की स्ट्रीटलाइट', english: 'The streetlight in our lane' },
  { original: 'पिछले एक हफ़्ते से बंद है।', english: 'has been off for the past week.' },
  { original: 'रात को बहुत अंधेरा रहता है', english: 'It is very dark at night' },
  { original: 'और बच्चों को डर लगता है।', english: 'and the children are scared.' },
  { original: 'कृपया इसे जल्दी ठीक करवाइए।', english: 'Please get it fixed soon.' },
];
const MORE: { original: string; english: string }[] = [
  {
    original: 'पास वाला खंभा भी झुका हुआ है।',
    english: 'The pole next to it is also leaning.',
  },
];

const STEP_MS = { default: 900, e2e: 150 } as const;

/**
 * Streams a scripted transcript (native script + English) while the citizen speaks.
 * Timers are cleared on stop/cancel, so a closed screen never receives updates.
 */
export class MockSpeechService implements SpeechService {
  constructor(private readonly rt: MockRuntime) {}

  start(options: {
    languageHint?: LanguageCode;
    continueFrom?: PartialTranscript;
    onPartial: (t: PartialTranscript) => void;
    onError: (error: unknown) => void;
  }): SpeechSession {
    const lines = options.continueFrom ? MORE : SCRIPT;
    const base = options.continueFrom;
    let index = 0;
    let paused = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    let current: PartialTranscript = base ?? {
      language: 'hi',
      languageConfidence: 0,
      original: '',
      english: '',
      final: false,
    };

    const join = (a: string, b: string) => (a ? `${a} ${b}` : b);
    const tick = () => {
      if (paused) return;
      if (this.rt.isOffline()) {
        clear();
        options.onError(new Error('offline'));
        return;
      }
      const line = lines[index];
      if (!line) return;
      index += 1;
      current = {
        language: 'hi',
        languageConfidence: Math.min(0.97, 0.6 + index * 0.1),
        original: join(current.original, line.original),
        english: join(current.english, line.english),
        final: false,
      };
      options.onPartial(current);
    };
    const clear = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    timer = setInterval(tick, STEP_MS[this.rt.profile]);

    return {
      pause: () => {
        paused = true;
      },
      resume: () => {
        paused = false;
      },
      stop: () => {
        clear();
        current = { ...current, final: true };
        return Promise.resolve(current);
      },
      cancel: clear,
    };
  }
}
