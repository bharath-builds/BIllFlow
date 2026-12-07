import { emitAudioStart } from './audioStart';
/**
 * Spoken responses through the browser SpeechSynthesis API. Uses the best
 * voice the device has for the shop language (natural / neural voices first),
 * or the one the shopkeeper picked in Settings. When no voice matches the
 * language, the app stays silent and shows the reply as text.
 */

import { naturalSpeaking, stopNatural } from './naturalVoice';

export function synthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

function allVoices(): SpeechSynthesisVoice[] {
  if (!synthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

/** Voices load asynchronously in Chrome; resolve once they are available (or after a short wait). */
export function voicesReady(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    const now = allVoices();
    if (now.length || !synthesisSupported()) return resolve(now);
    const done = () => resolve(allVoices());
    window.speechSynthesis.addEventListener?.('voiceschanged', done, { once: true });
    setTimeout(done, timeoutMs);
  });
}

const norm = (l: string) => l.replace('_', '-').toLowerCase();

/**
 * Heuristic quality score from the voice name. Neural/natural voices
 * (Microsoft "Natural", Google, Apple "Enhanced"/"Premium") sound far more
 * human than legacy formant voices (eSpeak, "compact").
 */
export function voiceQuality(v: Pick<SpeechSynthesisVoice, 'name' | 'localService'>): number {
  const n = v.name.toLowerCase();
  let score = 0;
  if (/natural|neural|wavenet|premium|enhanced|siri/.test(n)) score += 4;
  if (/google/.test(n)) score += 3;
  if (/online/.test(n)) score += 1;
  if (/compact|espeak|e-speak|robot/.test(n)) score -= 3;
  if (v.localService) score += 0.5; // works without network
  return score;
}

/** Voices for a locale's language, best first (exact region match, then quality). */
export function listVoices(locale: string): SpeechSynthesisVoice[] {
  const target = norm(locale);
  const lang = target.split('-')[0];
  return allVoices()
    .filter((v) => norm(v.lang).split('-')[0] === lang)
    .sort((a, b) => Number(norm(b.lang) === target) - Number(norm(a.lang) === target) || voiceQuality(b) - voiceQuality(a));
}

/** The chosen voice if it fits the language, otherwise the best available one. */
export function pickVoice(locale: string, preferredURI?: string | null): SpeechSynthesisVoice | null {
  const voices = listVoices(locale);
  if (preferredURI) {
    const chosen = voices.find((v) => v.voiceURI === preferredURI);
    if (chosen) return chosen;
  }
  return voices[0] ?? null;
}

export function hasVoiceFor(locale: string): boolean {
  return pickVoice(locale) !== null;
}

let speaking = false;

export function isSpeaking(): boolean {
  return speaking || naturalSpeaking();
}

/** Stops whichever voice is talking: the natural voice and the device voice. */
export function stopSpeaking(): void {
  stopNatural();
  if (!synthesisSupported()) return;
  speaking = false;
  window.speechSynthesis.cancel();
}

export interface SpeakOptions {
  voiceURI?: string | null;
  /** 0.7–1.3; shopkeepers often prefer slightly slower speech. */
  rate?: number;
}

/**
 * Speak text in the given locale. Resolves when speech ends (or fails), so the
 * caller can keep the microphone closed while the app is talking.
 */
export function speak(text: string, locale: string, opts: SpeakOptions = {}): Promise<boolean> {
  if (!synthesisSupported() || !text.trim()) return Promise.resolve(false);
  const voice = pickVoice(locale, opts.voiceURI);
  // Without a matching voice the engine would read Hindi with an English accent
  // or skip the text entirely, so we stay silent and rely on the on-screen text.
  if (!voice && allVoices().length) return Promise.resolve(false);
  stopSpeaking();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text.replace(/₹/g, ''));
    u.lang = voice?.lang ?? locale;
    if (voice) u.voice = voice;
    u.rate = Math.min(1.3, Math.max(0.7, opts.rate ?? 0.95));
    u.pitch = 1;
    const finish = (ok: boolean) => {
      speaking = false;
      clearTimeout(guard);
      resolve(ok);
    };
    // Some engines never fire onend; never leave the mic locked.
    const guard = setTimeout(() => finish(true), Math.min(20000, 2000 + (text.length * 90) / u.rate));
    u.onend = () => finish(true);
    u.onerror = () => finish(false);
    u.onstart = () => emitAudioStart();
    speaking = true;
    window.speechSynthesis.speak(u);
  });
}
