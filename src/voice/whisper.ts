import { getDevice, setSttHealth, type Health } from '../assistant/device';
import { activeProducts, productName } from '../domain/catalog';
import { activeLearned } from '../domain/learning';
import type { AppData, Lang } from '../types';
import { getPack } from './languages';
import type { ListenHandlers, ListenSession } from './recognition';
import { appVad, COMMAND, FrameResampler, runVad, VAD_RATE, type SileroVad } from './vad';
import { LiveTranscription, type Transcription } from './liveTranscription';

/**
 * Speech recognition with whisper.cpp's `whisper-server` on this computer
 * (MIT licence, free). The shop's own words — product names, other names,
 * learned names, customer names and a few command words — are passed as the initial prompt: a
 * vocabulary hint, not training. If the server is not reachable within 1.5 s
 * the browser's recognition is used instead.
 */

export const STT_HEALTH_TIMEOUT_MS = 1500;
const MAX_RECORD_MS = 30_000;
/** Loudness fallback: this much quiet after speech ends the sentence (a breath between items does not). */
const SILENCE_STOP_MS = 1600;
const PROMPT_CHARS = 600;

/** Words of this shop, most useful first, kept short enough for whisper's prompt. */
export function vocabularyPrompt(data: Pick<AppData, 'products' | 'customers' | 'learned' | 'settings'>): string {
  const words: string[] = [];
  const add = (w: string | undefined) => {
    const v = w?.trim();
    if (v && !words.includes(v)) words.push(v);
  };
  for (const l of activeLearned(data.learned)) if (l.kind !== 'preferred_unit') add(l.phrase);
  for (const p of activeProducts(data.products)) add(productName(p, data.settings.lang));
  for (const c of data.customers) add(c.name);
  // A few of the app's own command words ("baaki", "wapas", "hisaab"), so near misses lean toward them.
  const pack = getPack(data.settings.lang);
  for (const g of ['balance', 'payment', 'credit', 'cash', 'undo', 'summary', 'remove', 'discount', 'confirm', 'cancel'] as const) for (const w of pack.keywords[g].slice(0, 2)) add(w);
  for (const p of activeProducts(data.products)) for (const a of p.aliases) add(a);
  let out = '';
  for (const w of words) {
    const next = out ? `${out}, ${w}` : w;
    if (next.length > PROMPT_CHARS) break;
    out = next;
  }
  return out;
}

/** Is whisper-server answering? Decides within 1.5 s. */
export async function whisperReachable(url: string, timeoutMs = STT_HEALTH_TIMEOUT_MS, fetcher: typeof fetch = (...a) => fetch(...a)): Promise<boolean> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetcher(`${url.replace(/\/$/, '')}/`, { signal: ctl.signal });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkWhisper(): Promise<Health> {
  setSttHealth('checking');
  const ok = await whisperReachable(getDevice().settings.stt.url);
  setSttHealth(ok ? 'ok' : 'down');
  return ok ? 'ok' : 'down';
}

/** Encode mono 16-bit PCM as a WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

interface WhisperSegment {
  avg_logprob?: number;
  no_speech_prob?: number;
}

/** Text and a 0–1 confidence from whisper's verbose JSON (mean token probability). */
export function readWhisperResponse(body: { text?: string; segments?: WhisperSegment[] }): { text: string; confidence?: number } {
  const text = (body.text ?? '').replace(/\s+/g, ' ').trim();
  const lps = (body.segments ?? []).map((s) => s.avg_logprob).filter((x): x is number => typeof x === 'number');
  if (!lps.length) return { text };
  const mean = lps.reduce((a, b) => a + b, 0) / lps.length;
  return { text, confidence: Math.max(0, Math.min(1, Math.exp(mean))) };
}

/** Send one WAV recording to whisper-server. Used by the app and by the benchmark. */
export async function transcribe(
  url: string,
  wav: Uint8Array,
  lang: Lang,
  prompt: string,
  fetcher: typeof fetch = (...a) => fetch(...a),
  timeoutMs = 20_000,
  signal?: AbortSignal,
): Promise<{ text: string; confidence?: number }> {
  const form = new FormData();
  form.append('file', new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' }), 'speech.wav');
  form.append('response_format', 'verbose_json');
  form.append('language', lang);
  form.append('temperature', '0');
  if (prompt) form.append('prompt', prompt);
  const ctl = new AbortController();
  const abort = () => ctl.abort();
  if (signal?.aborted) ctl.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetcher(`${url.replace(/\/$/, '')}/inference`, { method: 'POST', body: form, signal: ctl.signal });
    if (!r.ok) throw new Error(`whisper-server answered ${r.status}`);
    return readWhisperResponse(await r.json());
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** Record from the microphone until silence (or stop), then transcribe with whisper-server. */
export function whisperListen(url: string, lang: Lang, prompt: string, handlers: ListenHandlers): ListenSession {
  return recordAndTranscribe((wav, signal) => transcribe(url, wav, lang, prompt, undefined, undefined, signal), handlers);
}

/**
 * Record one sentence, transcribing growing 16 kHz prefixes for live display.
 * A pause or Done speaking ends recording and requests the final transcript.
 * Shared by whisper-server and IndicConformer; previews never execute commands.
 */
export function recordAndTranscribe(transcribeWav: (wav: Uint8Array, signal?: AbortSignal) => Promise<Transcription>, handlers: ListenHandlers): ListenSession {
  let stopped = false;
  let aborted = false;
  const finalRequest = new AbortController();
  const live = new LiveTranscription((audio, signal) => transcribeWav(encodeWav(audio, VAD_RATE), signal), handlers.onInterim);
  let finish: () => void = () => {};
  const session: ListenSession = {
    stop: () => {
      stopped = true;
      finish();
    },
    abort: () => {
      aborted = true;
      stopped = true;
      live.stop();
      finalRequest.abort();
      finish();
    },
  };
  void (async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch {
      if (aborted) return;
      handlers.onError('not-allowed');
      return;
    }
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      if (!aborted) handlers.onError('no-speech');
      return;
    }
    // Silero VAD decides when the sentence ended (a 1.3 s pause instead of 1.6 s of
    // quiet), if it loads within the health budget; otherwise the loudness check below.
    const vad = await Promise.race([appVad(), new Promise<null>((r) => setTimeout(() => r(null), STT_HEALTH_TIMEOUT_MS))]);
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      if (!aborted) handlers.onError('no-speech');
      return;
    }
    if (vad && !stopped) {
      const audio = await recordWithVad(vad, stream, () => stopped, (f) => (finish = f), (frame, speech) => live.push(frame, speech));
      stream.getTracks().forEach((t) => t.stop());
      live.stop();
      if (aborted) return;
      if (!audio) return handlers.onError('no-speech');
      return send(audio, VAD_RATE);
    }
    const ctx = new AudioContext();
    await ctx.resume();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const chunks: Float32Array[] = [];
    // ScriptProcessor is deprecated but universally available and enough for a 30-second clip.
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const resampler = new FrameResampler(ctx.sampleRate);
    proc.onaudioprocess = (e) => {
      const chunk = new Float32Array(e.inputBuffer.getChannelData(0));
      chunks.push(chunk);
      resampler.push(chunk, (frame) => {
        const rms = Math.sqrt(frame.reduce((sum, x) => sum + x * x, 0) / frame.length);
        live.push(frame, rms > 0.02);
      });
    };
    source.connect(proc);
    proc.connect(ctx.destination);
    const level = new Float32Array(analyser.fftSize);
    let heard = false;
    let quietSince = performance.now();
    const started = performance.now();
    await new Promise<void>((resolve) => {
      finish = resolve;
      const tick = () => {
        if (stopped) return resolve();
        analyser.getFloatTimeDomainData(level);
        const rms = Math.sqrt(level.reduce((s, x) => s + x * x, 0) / level.length);
        const now = performance.now();
        if (rms > 0.02) {
          heard = true;
          quietSince = now;
        }
        if ((heard && now - quietSince > SILENCE_STOP_MS) || now - started > MAX_RECORD_MS) return resolve();
        requestAnimationFrame(tick);
      };
      tick();
    });
    proc.disconnect();
    live.stop();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    const rate = ctx.sampleRate;
    await ctx.close();
    if (aborted) return;
    if (!heard) return handlers.onError('no-speech');
    const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of chunks) {
      all.set(c, o);
      o += c.length;
    }
    // Resample to 16 kHz mono, which whisper expects.
    const target = 16_000;
    const off = new OfflineAudioContext(1, Math.ceil((all.length * target) / rate), target);
    const buf = off.createBuffer(1, all.length, rate);
    buf.copyToChannel(all, 0);
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start();
    const rendered = await off.startRendering();
    return send(rendered.getChannelData(0), target);
  })();
  async function send(audio: Float32Array, rate: number) {
    if (aborted) return;
    live.stop();
    handlers.onTranscribing?.();
    try {
      const r = await transcribeWav(encodeWav(audio, rate), finalRequest.signal);
      if (aborted) return;
      if (!r.text) return handlers.onError('no-speech');
      handlers.onFinal(r.text, r.confidence);
    } catch {
      if (aborted) return;
      setSttHealth('down');
      handlers.onError('service');
    }
  }
  return session;
}

/** One utterance, cut by Silero VAD. Resolves with 16 kHz audio, or null if nothing was said. */
async function recordWithVad(vad: SileroVad, stream: MediaStream, isStopped: () => boolean, onFinish: (f: () => void) => void, onAudio: (frame: Float32Array, speech: boolean) => void): Promise<Float32Array | null> {
  let done: (a: Float32Array | null) => void = () => {};
  const result = new Promise<Float32Array | null>((r) => (done = r));
  const stop = await runVad(vad, stream, COMMAND, (e) => {
    if (e.type === 'end') done(e.audio);
  }, undefined, onAudio);
  // The stop button (or abort) ends the recording with whatever speech there is.
  onFinish(() => done(null));
  const limit = setTimeout(() => done(null), MAX_RECORD_MS);
  if (isStopped()) done(null);
  const audio = await result;
  clearTimeout(limit);
  const rest = stop();
  return audio ?? rest;
}
