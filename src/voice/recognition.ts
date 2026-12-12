/**
 * Thin wrapper over the browser Web Speech API (SpeechRecognition).
 * Listens for one sentence at a time — it ends after a pause — and never
 * stores audio. (Hands-free listening starts the next sentence itself; see
 * voiceController.) Availability and accuracy depend on the browser:
 * Chrome on Android/desktop sends audio to its own speech service, so it
 * usually needs a network connection.
 */

export type RecognitionErrorCode = 'no-speech' | 'not-allowed' | 'unsupported' | 'network' | 'language' | 'aborted' | 'service' | 'other';

export interface ListenHandlers {
  onStart?: () => void;
  onInterim: (text: string) => void;
  /** Recording has ended; a local speech engine is turning the audio into text. */
  onTranscribing?: () => void;
  /** `alternatives`: the recogniser's other guesses for the same speech, best first (browser only). */
  onFinal: (text: string, confidence?: number, alternatives?: string[]) => void;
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

/** How long to wait for the shopkeeper to start speaking before offering a retry. */
export const SILENCE_MS = 8000;
/**
 * A pause this long after speech ends the sentence. Long enough for "chawal do
 * kilo… aur cheeni ek kilo" with a breath between items; the browser's own
 * end-of-speech (about half a second) cut those off.
 */
export const END_PAUSE_MS = 1800;
/** Longest single sentence, so an open microphone in a noisy shop still ends. */
export const MAX_LISTEN_MS = 30_000;

/**
 * Joins the finished pieces of one continuous listen. Chrome on Android
 * sometimes repeats what it already gave, or gives the whole sentence so far
 * again; neither is doubled.
 */
export function joinSegments(segments: string[]): string {
  let acc = '';
  for (const raw of segments) {
    const s = raw.trim();
    if (!s) continue;
    const a = acc.toLowerCase();
    const l = s.toLowerCase();
    if (!acc) acc = s;
    else if (l.startsWith(a)) acc = s;
    else if (a.endsWith(l)) continue;
    else acc = `${acc} ${s}`;
  }
  return acc;
}

export function listen(locale: string, handlers: ListenHandlers, silenceMs = SILENCE_MS, endPauseMs = END_PAUSE_MS): ListenSession {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    queueMicrotask(() => handlers.onError('unsupported'));
    return { stop() {}, abort() {} };
  }
  const rec = new Ctor();
  rec.lang = locale;
  rec.interimResults = true;
  // Continuous, so a short breath does not end the sentence; our own pause timer ends it.
  rec.continuous = true;
  rec.maxAlternatives = 3;

  let finished = false;
  let finals: string[] = [];
  let firstAlternatives: string[] = [];
  let firstConfidence: number | undefined;
  let interim = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;

  const heardSoFar = () => joinSegments([...finals, interim]);
  const clearTimers = () => {
    if (timer) clearTimeout(timer);
    if (limit) clearTimeout(limit);
  };
  const deliver = () => {
    if (finished) return;
    finished = true;
    clearTimers();
    const text = heardSoFar();
    if (!text) {
      handlers.onError('no-speech');
      return;
    }
    // Other guesses only make sense when the whole sentence came as one piece.
    const single = finals.length <= 1 && !(finals.length === 1 && interim);
    handlers.onFinal(text, single ? firstConfidence : undefined, single && firstAlternatives.length ? firstAlternatives : undefined);
  };
  const end = () => {
    try {
      rec.stop();
    } catch {
      /* already stopped */
    }
    deliver();
  };
  // Before any speech: wait silenceMs. After speech: a pause of endPauseMs ends it.
  const arm = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (finished) return;
      if (heardSoFar()) end();
      else {
        finished = true;
        clearTimers();
        try {
          rec.abort();
        } catch {
          /* already stopped */
        }
        handlers.onError('no-speech');
      }
    }, ms);
  };

  rec.onstart = () => {
    handlers.onStart?.();
    arm(silenceMs);
    limit = setTimeout(end, MAX_LISTEN_MS);
  };
  rec.onresult = (e) => {
    if (finished) return;
    // Rebuild from every result each time: Chrome may revise earlier pieces.
    const done: string[] = [];
    let live = '';
    for (let i = 0; i < e.results.length; i++) {
      const result = e.results[i];
      const best = result[0];
      if (!best) continue;
      if (result.isFinal) {
        done.push(best.transcript);
        if (done.length === 1) {
          firstConfidence = typeof best.confidence === 'number' && best.confidence > 0 ? best.confidence : undefined;
          firstAlternatives = [];
          for (let k = 1; k < result.length; k++) if (result[k]?.transcript?.trim()) firstAlternatives.push(result[k].transcript.trim());
        }
      } else live += best.transcript;
    }
    finals = done;
    interim = live.trim();
    handlers.onInterim(heardSoFar());
    arm(endPauseMs);
  };
  rec.onerror = (e) => {
    if (finished) return;
    const code = mapError(e.error);
    if (code === 'aborted') return;
    // Speech already heard is kept: a late "no-speech" or network blip does not throw it away.
    if (heardSoFar() && (code === 'no-speech' || code === 'network' || code === 'other')) return deliver();
    finished = true;
    clearTimers();
    handlers.onError(code);
  };
  rec.onend = () => {
    // The browser ended by itself (its own limit): deliver what was heard.
    deliver();
    handlers.onEnd?.();
  };

  try {
    rec.start();
  } catch {
    queueMicrotask(() => handlers.onError('other'));
  }

  return {
    stop() {
      end();
    },
    abort() {
      finished = true;
      clearTimers();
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
