import { useSyncExternalStore } from 'react';
import { OllamaEmbedder, SemanticIndex } from './embeddings';
import { HEALTH_TIMEOUT_MS, OllamaProvider, type LlmProvider } from './llm';
import type { Lang } from '../types';
import { NATURAL_VOICES } from '../voice/naturalVoice';
import { HOSTED_AI, hostedAi } from '../cloud/ai';

/**
 * Settings of this device (not of the shop): which local AI services to use.
 * They live on the computer that runs them, so they are not backed up to the
 * cloud and are the same for every shop opened on this device.
 */
export interface DeviceSettings {
  /**
   * On by default: it is used only when Ollama answers (checked at start and every 30 s while it is
   * down), so a computer without it loses nothing. `enabledChosen` records that the shopkeeper switched it.
   */
  ai: { enabled: boolean; enabledChosen?: boolean; url: string; model: string };
  /**
   * `indic`: Telugu is heard by IndicConformer in a voice service on this
   * computer at `indicUrl` (services/voice run from .venv, which has
   * onnxruntime), when it is running; otherwise `provider` is used. It is a
   * separate address from tts.url so the demo voices (.venv-internal) keep running.
   */
  stt: { provider: 'browser' | 'whisper'; url: string; indic: boolean; indicUrl: string };
  /**
   * Hands-free listening (conversation mode): after each reply the app listens
   * again by itself, so the shopkeeper does not tap the microphone every time.
   * It stops after a minute with nothing said, or when the shopkeeper stops it.
   * `conversationChosen` records that the shopkeeper set it themselves, so the
   * new default (on) does not override their choice.
   * Barge-in (speaking over the app to interrupt it) is on in conversation mode
   * only when this device passed the self-hearing test: the app played its own
   * voice with the microphone open and did not hear itself.
   */
  voice: { conversation: boolean; conversationChosen?: boolean; selfTest: 'untested' | 'passed' | 'failed'; selfTestDetail?: string };
  /**
   * Natural voice from the voice service on this computer (services/voice); the device voice is the fallback,
   * so it is on by default: when the service is not running, the first reply falls back at once.
   * `naturalChosen` records that the shopkeeper switched it themselves.
   */
  tts: { natural: boolean; naturalChosen?: boolean; url: string; byLang?: Partial<Record<Lang, boolean>> };
}

export type Health = 'unknown' | 'checking' | 'ok' | 'down';

export interface DeviceState {
  settings: DeviceSettings;
  aiHealth: Health;
  sttHealth: Health;
}

const KEY = 'billflow:device';
export const DEFAULT_DEVICE: DeviceSettings = {
  // Qwen3 4B (Apache-2.0): best of the measured candidates (services/voice/bench/plans-*.json).
  ai: { enabled: true, url: 'http://localhost:11434', model: 'qwen3:4b' },
  // indic off: Telugu, Tamil, Marathi and Bengali are heard like Hindi, by the browser (best in noise, 12 Dec).
  stt: { provider: 'browser', url: 'http://localhost:8080', indic: false, indicUrl: 'http://127.0.0.1:8766' },
  voice: { conversation: true, selfTest: 'untested' },
  tts: { natural: true, url: 'http://127.0.0.1:8765' },
};

function load(): DeviceSettings {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return DEFAULT_DEVICE;
    const v = JSON.parse(raw) as Partial<DeviceSettings>;
    // The old default, Qwen2.5 3B, is under a research-only licence; it was never chosen, only defaulted.
    if (v.ai?.model === 'qwen2.5:3b') v.ai = { ...v.ai, model: DEFAULT_DEVICE.ai.model };
    // Local AI became the default (used only when running); an "off" saved before then was the old default.
    if (v.ai && !v.ai.enabledChosen) v.ai = { ...v.ai, enabled: true };
    // Hands-free listening became the default; an "off" saved before then was the old default, not a choice.
    if (v.voice && !v.voice.conversationChosen) v.voice = { ...v.voice, conversation: true };
    // The natural voice (OmniVoice for Telugu, Tamil, Marathi, Bengali; Kokoro for Hindi, English) is used every
    // time the app opens. A device voice picked in Settings lasts until the app is closed; the device voice
    // still reads a reply whenever the voice service is not running, so nothing is lost.
    // A voice picked for one language in Settings (byLang) also lasts only until the app is closed.
    if (v.tts) v.tts = { ...v.tts, natural: true, byLang: {} };
    // Same listening as Hindi for every language each time the app opens; IndicConformer is a per-session choice.
    if (v.stt) v.stt = { ...v.stt, indic: false, provider: 'browser' };
    return { ai: { ...DEFAULT_DEVICE.ai, ...v.ai }, stt: { ...DEFAULT_DEVICE.stt, ...v.stt }, voice: { ...DEFAULT_DEVICE.voice, ...v.voice }, tts: { ...DEFAULT_DEVICE.tts, ...v.tts } };
  } catch {
    return DEFAULT_DEVICE;
  }
}

let state: DeviceState = { settings: load(), aiHealth: 'unknown', sttHealth: 'unknown' };
const listeners = new Set<() => void>();

function set(patch: Partial<DeviceState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const getDevice = () => state;

export function useDevice(): DeviceState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
}

export function updateDevice(patch: {
  ai?: Partial<DeviceSettings['ai']>;
  stt?: Partial<DeviceSettings['stt']>;
  voice?: Partial<DeviceSettings['voice']>;
  tts?: Partial<DeviceSettings['tts']>;
}) {
  const s = state.settings;
  const settings = { ai: { ...s.ai, ...patch.ai }, stt: { ...s.stt, ...patch.stt }, voice: { ...s.voice, ...patch.voice }, tts: { ...s.tts, ...patch.tts } };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable: keep for this session */
  }
  set({ settings, ...(patch.ai ? { aiHealth: 'unknown' as Health } : {}), ...(patch.stt ? { sttHealth: 'unknown' as Health } : {}) });
}

/**
 * Local services are looked for only where they can exist: a hosted build opened on a phone
 * must not call localhost (it would fail, and Chrome may ask the shopkeeper for permission).
 */
const LOCAL_AI = !HOSTED_AI || ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname ?? '');

const RECHECK_MS = 30_000;
let lastCheck = 0;

/**
 * The AI provider, when switched on: the local one if it is running, else the hosted one
 * (deployed builds, signed in). While Ollama is down the parser answers alone
 * (no waiting on a dead address); it is checked again in the background every 30 s, so starting
 * Ollama mid-demo brings the model back without touching Settings.
 */
export function llmProvider(): LlmProvider | null {
  const { ai } = state.settings;
  if (!ai.enabled) return null;
  if (!LOCAL_AI) return hostedAi();
  if (state.aiHealth === 'unknown' || (state.aiHealth === 'down' && Date.now() - lastCheck > RECHECK_MS)) void checkAi();
  // While a check runs, keep using the model only if it was answering before.
  const usable = state.aiHealth === 'ok' || (state.aiHealth === 'checking' && lastHealthy);
  return usable ? new OllamaProvider(ai.url, ai.model) : hostedAi();
}
let lastHealthy = false;

// Check once when the app opens, so the first unclear sentence already has the model if it is running.
if (typeof window !== 'undefined' && import.meta.env?.MODE !== 'test' && state.settings.ai.enabled && LOCAL_AI) setTimeout(() => void checkAi(), 0);

/** Embedding model for semantic product search. Optional: without it, matching is exact and fuzzy only. */
export const EMBEDDING_MODEL = 'bge-m3';
let semantic: { url: string; index: SemanticIndex } | null = null;

/**
 * Semantic product search, when local AI is on. One index per Ollama address,
 * so product vectors are embedded once and reused across turns. If the
 * embedding model is not pulled, each search fails fast and the lexical
 * result is used alone.
 */
export function semanticIndex(): SemanticIndex | null {
  const { ai } = state.settings;
  if (!ai.enabled || !LOCAL_AI) return null;
  if (semantic?.url !== ai.url) semantic = { url: ai.url, index: new SemanticIndex(new OllamaEmbedder(ai.url, EMBEDDING_MODEL)) };
  return semantic.index;
}

export async function checkAi(): Promise<Health> {
  const p = new OllamaProvider(state.settings.ai.url, state.settings.ai.model);
  lastCheck = Date.now();
  set({ aiHealth: 'checking' });
  const ok = await p.health(HEALTH_TIMEOUT_MS);
  lastHealthy = ok;
  set({ aiHealth: ok ? 'ok' : 'down' });
  return state.aiHealth;
}

export function setAiHealth(h: Health) {
  if (h === 'down') lastCheck = Date.now();
  lastHealthy = h === 'ok';
  if (h !== state.aiHealth) set({ aiHealth: h });
}

export function setSttHealth(h: Health) {
  if (h !== state.sttHealth) set({ sttHealth: h });
}

/**
 * Does this language speak with the natural voice service? By default: Telugu, Tamil, Marathi and Bengali
 * (OmniVoice) yes; Hindi and English no (the browser's own voice). A choice made in Settings overrides it
 * until the app is closed or a demo is started.
 */
export function usesNaturalVoice(lang: Lang, tts: DeviceSettings['tts'] = state.settings.tts): boolean {
  return tts.natural && (tts.byLang?.[lang] ?? !NATURAL_VOICES[lang].deviceDefault);
}

/** Back to the default voices (Try Demo, a fresh start). */
export function resetVoiceDefaults() {
  updateDevice({ tts: { natural: true, byLang: {} } });
}

