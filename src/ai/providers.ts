import type { Lang } from '../types';

/**
 * Interchangeable AI providers. Each one is optional: the app is complete
 * with none of them (parser + executor + typing + the device's voice).
 * Every provider has a health check, and callers fall back within
 * HEALTH_BUDGET_MS when it fails.
 */

export const HEALTH_BUDGET_MS = 1500;

export interface Health {
  ok: boolean;
  detail?: string;
}

/** Speech → text. Audio is 16 kHz mono PCM WAV. */
export interface SttProvider {
  readonly id: string;
  health(signal?: AbortSignal): Promise<Health>;
  transcribe(wav: Uint8Array, opts: { lang: Lang; prompt?: string; signal?: AbortSignal }): Promise<SttResult>;
}

export interface SttResult {
  text: string;
  /** 0..1 average token confidence, when the engine reports one. */
  confidence?: number;
  /** Per-word confidences, when available; used to question uncertain amounts. */
  words?: { word: string; p: number }[];
  ms?: number;
}

/** Text → speech, one sentence at a time so playback can start early and stop instantly. */
export interface TtsProvider {
  readonly id: string;
  health(signal?: AbortSignal): Promise<Health>;
  /** Voices this provider offers for a language (ids are provider-specific). */
  voices(lang: Lang): Promise<TtsVoice[]>;
  /** Synthesise one sentence. Text must already be in spoken form (no digits; see voice/spoken.ts). */
  synth(text: string, opts: { lang: Lang; voice?: string; rate?: number; signal?: AbortSignal }): Promise<TtsAudio>;
}

export interface TtsVoice {
  id: string;
  label: string;
  gender?: 'female' | 'male';
  /** Licence of the model behind the voice; production voices must allow commercial use. */
  licence: string;
}

export type TtsAudio = { kind: 'pcm'; sampleRate: number; samples: Float32Array } | { kind: 'native' };

/** Voice activity detection on a live microphone stream. */
export interface VadProvider {
  readonly id: string;
  start(stream: MediaStream, h: VadHandlers): Promise<void>;
  stop(): void;
}

export interface VadHandlers {
  onSpeechStart(): void;
  /** Audio of the whole utterance, 16 kHz mono. */
  onSpeechEnd(audio: Float32Array): void;
  onLevel?(rms: number): void;
}

/** Split a reply into sentences for sentence-level synthesis; keeps amounts whole. */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।॥?])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}
