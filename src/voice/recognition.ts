/**
 * Thin wrapper over the browser Web Speech API (SpeechRecognition).
 * Listens for one utterance per tap — never continuously in the background —
 * and never stores audio. Availability and accuracy depend on the browser:
 * Chrome on Android/desktop sends audio to its own speech service, so it
 * usually needs a network connection.
 */

export type RecognitionErrorCode = 'no-speech' | 'not-allowed' | 'unsupported' | 'network' | 'language' | 'aborted' | 'service' | 'other';

export interface ListenHandlers {
  onStart?: () => void;
  onInterim: (text: string) => void;
  onFinal: (text: string, confidence?: number) => void;
  onError: (code: RecognitionErrorCode) => void;
  onEnd?: () => void;
}

export interface ListenSession {
  /** Stop and process what was heard so far. */
  stop(): void;
  /** Stop and discard. */
  abort(): void;
}

interface RecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => RecognitionLike;

export function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function recognitionSupported(): boolean {
  return getRecognitionCtor() !== null;
}

function mapError(code: string): RecognitionErrorCode {
  switch (code) {
    case 'no-speech':
      return 'no-speech';
    case 'not-allowed':
    case 'service-not-allowed':
    case 'audio-capture':
      return 'not-allowed';
    case 'network':
      return 'network';
    case 'language-not-supported':
      return 'language';
    case 'aborted':
      return 'aborted';
    default:
      return 'other';
  }
}

/** Silence window after which we stop and offer a retry. */
export const SILENCE_MS = 6000;

export function listen(locale: string, handlers: ListenHandlers, silenceMs = SILENCE_MS): ListenSession {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    queueMicrotask(() => handlers.onError('unsupported'));
    return { stop() {}, abort() {} };
  }
  const rec = new Ctor();
  rec.lang = locale;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 3;

  let finished = false;
  let latest = '';
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;

  const clearSilence = () => silenceTimer && clearTimeout(silenceTimer);
  const armSilence = () => {
    clearSilence();
    silenceTimer = setTimeout(() => {
      if (finished) return;
      if (latest.trim()) {
        rec.stop(); // onend will deliver the interim text as final
      } else {
        finished = true;
        rec.abort();
        handlers.onError('no-speech');
      }
    }, silenceMs);
  };

  rec.onstart = () => {
    handlers.onStart?.();
    armSilence();
  };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i];
      const best = result[0];
      if (result.isFinal) {
        if (finished) return;
        finished = true;
        clearSilence();
        handlers.onFinal(best.transcript.trim(), typeof best.confidence === 'number' && best.confidence > 0 ? best.confidence : undefined);
        return;
      }
      interim += best.transcript;
    }
    latest = interim;
    handlers.onInterim(interim);
    armSilence();
  };
  rec.onerror = (e) => {
    if (finished) return;
    const code = mapError(e.error);
    if (code === 'aborted') return;
    finished = true;
    clearSilence();
    handlers.onError(code);
  };
  rec.onend = () => {
    clearSilence();
    if (!finished) {
      finished = true;
      if (latest.trim()) handlers.onFinal(latest.trim());
      else handlers.onError('no-speech');
    }
    handlers.onEnd?.();
  };

  try {
    rec.start();
  } catch {
    queueMicrotask(() => handlers.onError('other'));
  }

  return {
    stop() {
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    },
    abort() {
      finished = true;
      clearSilence();
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    },
  };
}

/** Ask for microphone permission up front (onboarding). Tracks are stopped immediately; nothing is recorded. */
export async function requestMicPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'unsupported';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return 'granted';
  } catch {
    return 'denied';
  }
}
