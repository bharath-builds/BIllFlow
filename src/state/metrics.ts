import type { AppData, CommandSource, Intent } from '../types';
import type { ExecOutput } from './executor';
import { dayKey } from '../utils/time';

/**
 * Pilot metrics, kept on this device only (never synced, no audio, no customer names).
 * They measure the strategy's north star — correctly completed voice transactions per
 * shop per day — and the friction around it: clarifying questions, manual fallback,
 * bill time and voice latency.
 */
export interface MetricEvent {
  at: number;
  intent: Intent;
  source: CommandSource;
  tone: string;
  /** A bill or payment was saved by this command. */
  savedBillId?: string;
  savedPayment?: boolean;
  /** First item to saved bill, in ms. */
  billMs?: number;
  /** End of speech to the answer, in ms (voice only). */
  latencyMs?: number;
  /** End of speech to the first sound of the spoken reply, in ms (voice only, when the reply is spoken). */
  firstAudioMs?: number;
  /** The saved bill's items were spoken (or typed to the assistant), even if the save was a tap. */
  builtByVoice?: boolean;
}

const KEY = (scope: string) => `billflow:metrics:${scope}`;
const MAX_EVENTS = 3000;
const SAVE_INTENTS: Intent[] = ['SAVE_CASH_BILL', 'SAVE_UPI_BILL', 'SAVE_CREDIT_BILL', 'SAVE_SPLIT_BILL'];

let speechEndAt: number | null = null;
/** Speech end of the turn whose spoken reply has not started yet. */
let audioPendingSince: number | null = null;
let firstItemAt: number | null = null;
let draftByVoice = false;

/** Called when the recogniser delivers a final transcript. */
export function markSpeechEnd(at = Date.now()) {
  speechEndAt = at;
  audioPendingSince = at;
}

/** The reply's first sound: stored on the voice command it answers. */
export function markFirstAudio(scope: string, now = Date.now()) {
  if (audioPendingSince === null) return;
  const ms = now - audioPendingSince;
  audioPendingSince = null;
  if (ms < 0 || ms > 30_000) return;
  const events = loadEvents(scope);
  const last = events[events.length - 1];
  if (!last || last.source !== 'voice' || last.firstAudioMs !== undefined) return;
  last.firstAudioMs = ms;
  saveEvents(scope, events);
}

export function loadEvents(scope: string): MetricEvent[] {
  try {
    const raw = localStorage.getItem(KEY(scope));
    return raw ? (JSON.parse(raw) as MetricEvent[]) : [];
  } catch {
    return [];
  }
}

function saveEvents(scope: string, events: MetricEvent[]) {
  try {
    localStorage.setItem(KEY(scope), JSON.stringify(events.slice(-MAX_EVENTS)));
  } catch {
    // Metrics are best-effort; the books never depend on them.
  }
}

export function clearEvents(scope: string) {
  try {
    localStorage.removeItem(KEY(scope));
  } catch {
    /* ignore */
  }
}

export function recordCommand(scope: string, before: AppData, out: ExecOutput, source: CommandSource, now = Date.now()) {
  const r = out.result;
  if (!before.draft.items.length && out.data.draft.items.length) {
    firstItemAt = now;
    draftByVoice = false;
  }
  if ((source === 'voice' || source === 'text') && out.data.draft !== before.draft && out.data.draft.items.length) draftByVoice = true;
  const ev: MetricEvent = { at: now, intent: r.intent, source, tone: r.tone };
  if (r.receiptBillId) {
    ev.savedBillId = r.receiptBillId;
    if (firstItemAt !== null) ev.billMs = now - firstItemAt;
    if (draftByVoice || source === 'voice' || source === 'text') ev.builtByVoice = true;
    firstItemAt = null;
    draftByVoice = false;
  }
  if (out.data.payments.length > before.payments.length) ev.savedPayment = true;
  if ((source === 'voice') && speechEndAt !== null && now - speechEndAt < 20_000) ev.latencyMs = now - speechEndAt;
  speechEndAt = null;
  saveEvents(scope, [...loadEvents(scope), ev]);
}

const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] : null);
const p95 = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(xs.length * 0.95) - 1)] : null);

export interface MetricsSummary {
  /** North star: voice-made bills and payments saved today and not reversed. */
  correctVoiceTransactions: number;
  savedBills: number;
  voiceBills: number;
  /** Share of saved bills finished by voice, 0..1. */
  voiceShare: number | null;
  /** Bills saved with the buttons (no voice at the save). */
  manualBills: number;
  reversedBills: number;
  voiceCommands: number;
  /** Voice commands answered with a clarifying question, 0..1. */
  clarificationRate: number | null;
  /** Voice commands that were not understood, 0..1. */
  notUnderstoodRate: number | null;
  medianBillSec: number | null;
  p95BillSec: number | null;
  medianLatencyMs: number | null;
  p95LatencyMs: number | null;
  medianFirstAudioMs: number | null;
  p95FirstAudioMs: number | null;
}

/** Today's figures (shop time). Reversal state is read from the books, so a reversed bill never counts as correct. */
export function summarize(events: MetricEvent[], data: Pick<AppData, 'bills' | 'payments'>, now = Date.now()): MetricsSummary {
  const today = dayKey(now);
  const ev = events.filter((e) => dayKey(e.at) === today);
  const voiced = (e: MetricEvent) => e.builtByVoice === true || e.source === 'voice' || e.source === 'text';
  const saves = ev.filter((e) => e.savedBillId && SAVE_INTENTS.concat(['CONFIRM']).includes(e.intent));
  const isVoided = (id: string) => Boolean(data.bills.find((b) => b.id === id)?.voidedAt);
  const voiceSaves = saves.filter(voiced);
  const voiceCmds = ev.filter((e) => e.source === 'voice');
  const billTimes = saves.flatMap((e) => (e.billMs !== undefined ? [e.billMs / 1000] : []));
  const latencies = voiceCmds.flatMap((e) => (e.latencyMs !== undefined ? [e.latencyMs] : []));
  const firstAudio = voiceCmds.flatMap((e) => (e.firstAudioMs !== undefined ? [e.firstAudioMs] : []));
  const voicePayments = ev.filter((e) => e.savedPayment && voiced(e)).length;
  return {
    correctVoiceTransactions: voiceSaves.filter((e) => !isVoided(e.savedBillId!)).length + voicePayments,
    savedBills: saves.length,
    voiceBills: voiceSaves.length,
    voiceShare: saves.length ? voiceSaves.length / saves.length : null,
    manualBills: saves.filter((e) => !voiced(e)).length,
    reversedBills: saves.filter((e) => isVoided(e.savedBillId!)).length,
    voiceCommands: voiceCmds.length,
    clarificationRate: voiceCmds.length ? voiceCmds.filter((e) => e.tone === 'question').length / voiceCmds.length : null,
    notUnderstoodRate: voiceCmds.length ? voiceCmds.filter((e) => e.intent === 'UNKNOWN').length / voiceCmds.length : null,
    medianBillSec: median(billTimes),
    p95BillSec: p95(billTimes),
    medianLatencyMs: median(latencies),
    p95LatencyMs: p95(latencies),
    medianFirstAudioMs: median(firstAudio),
    p95FirstAudioMs: p95(firstAudio),
  };
}
