import { createSeedData } from '../src/data/seed';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import type { Lang } from '../src/types';
import { totalsOf } from '../src/domain/billing';

/** Fixed clock: 28 Nov 2026, 11:00 IST. */
export const NOW = Date.UTC(2026, 10, 28, 5, 30);

export function fresh(lang: Lang = 'hi'): ExecState {
  const data = createSeedData(NOW);
  return { data: { ...data, settings: { ...data.settings, lang } }, ctx: emptyContext() };
}

/** Run a sequence of utterances, returning the final state and every result. */
export function say(state: ExecState, ...lines: string[]) {
  let s = state;
  const results = [];
  for (const line of lines) {
    const out = runText(s, line, { now: NOW });
    s = { data: out.data, ctx: out.ctx };
    results.push(out.result);
  }
  return { state: s, results, last: results[results.length - 1] };
}

export const payable = (s: ExecState) => totalsOf(s.data.draft).totalPaise;
