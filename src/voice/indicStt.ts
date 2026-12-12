import type { Lang } from '../types';
import type { ListenHandlers, ListenSession } from './recognition';
import { recordAndTranscribe, STT_HEALTH_TIMEOUT_MS } from './whisper';

/**
 * Speech recognition with AI4Bharat IndicConformer 600M (MIT), served by the
 * BillFlow voice service on this computer (services/voice, POST /stt). Used for
 * Telugu, Tamil, Marathi and Bengali: on the command benchmark it understood
 * 19, 17, 18 and 14 of 20 (synthetic voices), against 8 of 20 Telugu for
 * Whisper, which also loops or drops words in Tamil, Marathi and Bengali. Audio goes only to
 * this computer and is not kept. If the service is not reachable within 1.5 s,
 * or has no speech model, the app's other recognition is used instead.
 */

/** Languages this app sends to IndicConformer. Hindi stays with the browser or Whisper, which handle Hinglish. */
export const INDIC_STT_LANGS: Lang[] = ['te', 'ta', 'mr', 'bn'];

const base = (url: string) => url.replace(/\/$/, '');

let warmed: string | null = null;

/** Does the voice service on this computer offer speech recognition for this language? Decides within 1.5 s. */
export async function indicSttReachable(url: string, lang: Lang, timeoutMs = STT_HEALTH_TIMEOUT_MS, fetcher: typeof fetch = (...a) => fetch(...a)): Promise<boolean> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetcher(`${base(url)}/health`, { signal: ctl.signal });
    if (!r.ok) return false;
    const body = (await r.json()) as { stt?: { langs?: string[]; loaded?: boolean } | null };
    const ok = !!body.stt?.langs?.includes(lang);
    // Load the model in the background the first time, so the first sentence is not a cold start.
    if (ok && !body.stt?.loaded && warmed !== `${url}|${lang}`) {
      warmed = `${url}|${lang}`;
      void fetcher(`${base(url)}/stt/warm?lang=${lang}`, { method: 'POST' }).catch(() => {
        warmed = null;
      });
    }
    return ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Send one 16 kHz WAV sentence to the voice service. */
export async function transcribeIndic(url: string, wav: Uint8Array, lang: Lang, fetcher: typeof fetch = (...a) => fetch(...a), timeoutMs = 20_000, signal?: AbortSignal): Promise<{ text: string }> {
  const ctl = new AbortController();
  const abort = () => ctl.abort();
  if (signal?.aborted) ctl.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetcher(`${base(url)}/stt?lang=${lang}`, {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' }),
      signal: ctl.signal,
    });
    if (!r.ok) throw new Error(`voice service answered ${r.status}`);
    const body = (await r.json()) as { text?: string };
    return { text: (body.text ?? '').replace(/\s+/g, ' ').trim() };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** Show growing transcripts while recording; deliver a final command after a pause or stop. */
export function indicListen(url: string, lang: Lang, handlers: ListenHandlers): ListenSession {
  return recordAndTranscribe((wav, signal) => transcribeIndic(url, wav, lang, undefined, undefined, signal), handlers);
}
