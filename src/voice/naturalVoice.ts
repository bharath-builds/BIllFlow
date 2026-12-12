import { emitAudioStart } from './audioStart';
import type { Lang } from '../types';

/**
 * Natural (neural) voice from the voice service on this computer
 * (services/voice). Optional: when it is off, down or slow, the caller falls
 * back to the device's own voice, so a reply is never lost.
 *
 * Replies are cut into short pieces. The first piece is made and played while
 * the next one is being made, so the shopkeeper hears the start of the reply
 * after one short piece, not after the whole reply.
 */

export interface NaturalVoice {
  voice: string;
  label: string;
  /** Demo-only voice (non-commercial licence): shown with its credit, never in a commercial build. */
  demo: boolean;
  /** Slow engines are cut at commas as well as at sentence ends. */
  clauses: boolean;
  /** How long to wait for the first piece before the device voice takes over (slow engines wait longer). */
  firstPieceTimeoutMs?: number;
  /**
   * The browser's own voice is the default for this language (Hindi: "Google हिन्दी" in Chrome; English: the
   * browser's Indian English voice). The owner chose these over Kokoro on 12 Dec; Kokoro stays selectable.
   */
  deviceDefault?: boolean;
}

/** The voices the owner chose by blind listening (docs/ai/MODEL_EVALUATION.md). */
export const NATURAL_VOICES: Record<Lang, NaturalVoice> = {
  hi: { voice: 'kokoro:hf_alpha', label: 'Kokoro · Hindi (female)', demo: false, clauses: false, deviceDefault: true },
  en: { voice: 'kokoro:bf_emma', label: 'Kokoro · English (female)', demo: false, clauses: false, deviceDefault: true },
  // OmniVoice for Telugu, chosen again on 2026-12-06 after hearing both side by side: about 1 s a reply,
  // against 3-6 s for Lalitha (Indic Parler-TTS, 'parler:Lalitha'), the commercial-licence pick, which the
  // voice service still offers for when a commercial build needs it.
  te: { voice: 'omnivoice:female', label: 'OmniVoice · Telugu (female)', demo: true, clauses: true },
  ta: { voice: 'omnivoice:female', label: 'OmniVoice · Tamil (female)', demo: true, clauses: true },
  mr: { voice: 'omnivoice:female', label: 'OmniVoice · Marathi (female)', demo: true, clauses: true },
  bn: { voice: 'omnivoice:female', label: 'OmniVoice · Bengali (female)', demo: true, clauses: true },
};

export const DEMO_CREDIT = 'Voice: OmniVoice by k2-fsa (CC BY-NC 4.0), used for a non-commercial demo.';

/** How long to wait for the first piece before the device voice takes over. */
export const FIRST_PIECE_TIMEOUT_MS = 6000;
/** After a failure, use the device voice for this long before trying the service again. */
const RETRY_AFTER_MS = 30_000;

const SENTENCE_END = /(?<=[.!?।॥])\s+/u;
const CLAUSE_END = /(?<=[,;:])\s+/u;
/** Pieces shorter than this are joined to the next one: a one-word piece sounds clipped. */
const MIN_PIECE = 10;

/** Cut a reply into pieces that are each made and played in turn. */
export function speechPieces(text: string, clauses: boolean): string[] {
  const parts = text
    .split(SENTENCE_END)
    .flatMap((s) => (clauses ? s.split(CLAUSE_END) : [s]))
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length < MIN_PIECE) out[out.length - 1] = `${last} ${p}`;
    else out.push(p);
  }
  return out;
}

export type NaturalResult =
  /** Spoken to the end. */
  | { status: 'done' }
  /** Stopped (barge-in, a new turn, or the shopkeeper). Nothing more should be said. */
  | { status: 'stopped' }
  /** The service could not speak `rest` (all of it, or what was left): say it with the device voice. */
  | { status: 'failed'; rest: string; reason: string };

let current: { abort: AbortController; audio: HTMLAudioElement | null } | null = null;
let downUntil = 0;

export function naturalSpeaking(): boolean {
  return current !== null;
}

export function stopNatural(): void {
  if (!current) return;
  current.abort.abort();
  current.audio?.pause();
  current = null;
}

/** False for a while after the service failed, so each reply does not wait for a dead service again. */
export function naturalAvailable(now = Date.now()): boolean {
  return now >= downUntil;
}

export function markNaturalDown(now = Date.now()): void {
  downUntil = now + RETRY_AFTER_MS;
}

export function resetNaturalHealth(): void {
  downUntil = 0;
}

export interface NaturalOptions {
  url: string;
  lang: Lang;
  /** Shop speech rate, 0.7–1.3. */
  rate?: number;
  firstPieceTimeoutMs?: number;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  play?: (blob: Blob, signal: AbortSignal) => Promise<void>;
}

async function fetchPiece(o: Required<Pick<NaturalOptions, 'url' | 'lang'>> & NaturalOptions, text: string, signal: AbortSignal): Promise<Blob> {
  const res = await (o.fetchImpl ?? fetch)(`${o.url.replace(/\/$/, '')}/synth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, lang: o.lang, voice: NATURAL_VOICES[o.lang].voice, rate: Math.min(1.3, Math.max(0.7, o.rate ?? 1)) }),
    signal,
  });
  if (!res.ok) throw new Error(`voice service answered ${res.status}`);
  return res.blob();
}

function playBlob(blob: Blob, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const src = URL.createObjectURL(blob);
    const audio = new Audio(src);
    if (current) current.audio = audio;
    const done = (err?: unknown) => {
      URL.revokeObjectURL(src);
      signal.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve();
    };
    const onAbort = () => {
      audio.pause();
      done();
    };
    signal.addEventListener('abort', onAbort, { once: true });
    audio.onended = () => done();
    audio.onplaying = () => emitAudioStart();
    audio.onerror = () => done(new Error('audio could not be played'));
    audio.play().catch(done);
  });
}

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      t = setTimeout(() => {
        onTimeout();
        reject(new Error(`no voice within ${ms} ms`));
      }, ms);
    }),
  ]).finally(() => clearTimeout(t));
}

/**
 * Speak `text` (already in spoken form: numbers as words) with the natural voice.
 * Each piece is requested as soon as the one before it has arrived, and played in order.
 */
export async function speakNatural(text: string, opts: NaturalOptions): Promise<NaturalResult> {
  stopNatural();
  const pieces = speechPieces(text, NATURAL_VOICES[opts.lang].clauses);
  if (!pieces.length) return { status: 'done' };
  if (!naturalAvailable()) return { status: 'failed', rest: text, reason: 'voice service was down a moment ago' };
  // The service refuses digits: they mean a number was not turned into words, and a voice could misread it.
  if (/\d/.test(text)) return { status: 'failed', rest: text, reason: 'text still has digits' };

  const me = { abort: new AbortController(), audio: null as HTMLAudioElement | null };
  current = me;
  const { signal } = me.abort;
  const play = opts.play ?? playBlob;
  const stopped = () => signal.aborted || current !== me;

  // Request pieces one after another (the service makes one at a time anyway).
  const blobs: Promise<Blob>[] = [];
  let chain: Promise<unknown> = Promise.resolve();
  for (const p of pieces) {
    const b = chain.then(() => fetchPiece(opts, p, signal));
    blobs.push(b);
    chain = b.catch(() => undefined);
  }
  blobs.forEach((b) => b.catch(() => undefined)); // failures are handled where each piece is awaited

  let timedOut = false;
  for (let i = 0; i < pieces.length; i++) {
    let blob: Blob;
    try {
      const ms = opts.firstPieceTimeoutMs ?? NATURAL_VOICES[opts.lang].firstPieceTimeoutMs ?? FIRST_PIECE_TIMEOUT_MS;
      blob = i === 0 ? await withTimeout(blobs[0], ms, () => ((timedOut = true), me.abort.abort())) : await blobs[i];
    } catch (e) {
      // Stopped from outside (barge-in, a new reply): say nothing more.
      if (current !== me || (signal.aborted && !timedOut)) return { status: 'stopped' };
      current = null;
      // Slow (still loading) is not down: the next reply tries the natural voice again.
      if (!timedOut) markNaturalDown();
      me.abort.abort();
      return { status: 'failed', rest: pieces.slice(i).join(' '), reason: e instanceof Error ? e.message : String(e) };
    }
    if (stopped()) return { status: 'stopped' };
    try {
      await play(blob, signal);
    } catch (e) {
      // The service is fine; this browser could not play (autoplay rules, no audio device).
      if (current !== me) return { status: 'stopped' };
      current = null;
      me.abort.abort();
      return { status: 'failed', rest: pieces.slice(i).join(' '), reason: e instanceof Error ? e.message : String(e) };
    }
    if (stopped()) return { status: 'stopped' };
  }
  if (current === me) current = null;
  return { status: 'done' };
}

export interface NaturalHealth {
  ok: boolean;
  /** The shop language's voice is offered by the running service. */
  voiceReady: boolean;
  detail: string;
}

/** Is the service running, and does it have the voice for this language? */
export async function checkNatural(url: string, lang: Lang, fetchImpl: typeof fetch = fetch): Promise<NaturalHealth> {
  const base = url.replace(/\/$/, '');
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 1500);
    const res = await fetchImpl(`${base}/voices?lang=${lang}`, { signal: ctl.signal }).finally(() => clearTimeout(t));
    if (!res.ok) return { ok: false, voiceReady: false, detail: `voice service answered ${res.status}` };
    const voices = (await res.json()) as { id: string }[];
    const want = NATURAL_VOICES[lang];
    const voiceReady = voices.some((v) => v.id === want.voice);
    resetNaturalHealth();
    return {
      ok: true,
      voiceReady,
      detail: voiceReady
        ? `Running. Voice: ${want.voice}`
        : want.demo
          ? 'Running, but the demo voice for this language is off: start the service with BILLFLOW_DEMO_VOICES=1.'
          : 'Running, but this voice is not installed.',
    };
  } catch {
    return { ok: false, voiceReady: false, detail: 'Not reachable: the device voice is used.' };
  }
}

const warming = new Map<string, Promise<boolean>>();

const ALL_LANGS: Lang[] = ['hi', 'en', 'te', 'ta', 'mr', 'bn'];

/**
 * Warm the shop's language first, then every other language one after
 * another, so a customer who switches language mid-conversation does not hit
 * a cold start. Resolves with the languages that are ready.
 */
export async function warmAllNatural(url: string, first: Lang, fetchImpl: typeof fetch = fetch, use: (l: Lang) => boolean = (l) => !NATURAL_VOICES[l].deviceDefault): Promise<Lang[]> {
  const ready: Lang[] = [];
  // Only the languages that speak with the natural voice: Hindi and English use the browser's voice by default.
  for (const lang of [first, ...ALL_LANGS.filter((l) => l !== first)].filter(use)) {
    if (await warmNatural(url, lang, fetchImpl)) ready.push(lang);
  }
  return ready;
}

/**
 * Load the model now, so the first reply is not a cold start (the demo voice
 * compiles once: about 25 s). The app and the settings screen may both ask at
 * once: they share one request.
 */
export function warmNatural(url: string, lang: Lang, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const base = url.replace(/\/$/, '');
  const key = `${base}|${lang}`;
  const inFlight = warming.get(key);
  if (inFlight) return inFlight;
  const p = fetchImpl(`${base}/warm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang, voice: NATURAL_VOICES[lang].voice }),
  })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => warming.delete(key));
  warming.set(key, p);
  return p;
}
