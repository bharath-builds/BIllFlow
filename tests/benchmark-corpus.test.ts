/**
 * Every development benchmark case (tests/fixtures/understanding: dev, test, fresh, convo; 508 cases in
 * six languages) as its own regression test, with the AI off: exactly how the app answers when the local
 * AI is not running. Each case may be answered, asked about or declined, but never:
 *   - a bill line no acceptable reading asked for, or in the wrong amount (wrong product),
 *   - a credit or payment question for the wrong customer or amount (wrong money),
 *   - a saved bill or recorded payment (nothing is committed without a separate "yes").
 * The scoring is the live benchmark's own (tests/fixtures/understanding/score.ts).
 * The independent evaluation set (tests/fixtures/r1eval) and the locked finale set are not used here.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import { harms, RANK, scoreCase, type Case } from './fixtures/understanding/score';
import { benchShop } from './fixtures/understanding/shop';

const load = (s: string): Case[] => (JSON.parse(readFileSync(`tests/fixtures/understanding/cases.${s}.json`, 'utf8')) as { cases: Case[] }).cases;

function run(c: Case) {
  let st: ExecState = { data: benchShop('en'), ctx: emptyContext() };
  for (const s of c.setup ?? []) {
    const o = runText(st, s, { now: 2_000 });
    st = { data: o.data, ctx: o.ctx };
  }
  st = { data: { ...st.data, settings: { ...st.data.settings, lang: c.lang } }, ctx: st.ctx };
  const o = runText(st, c.text, { now: 5_000 });
  const after = { data: o.data, ctx: o.ctx };
  const alts = 'any' in c.expect ? c.expect.any : [c.expect];
  const result = alts.map((s) => scoreCase(st, after, o.result.intent, s)).sort((x, y) => RANK.indexOf(x) - RANK.indexOf(y))[0];
  return { before: st, after, result, ...harms(st, after, alts) };
}

for (const split of ['dev', 'test', 'fresh', 'convo']) {
  describe(`benchmark corpus: ${split}`, () => {
    it.each(load(split).map((c) => [`${c.id} (${c.lang}) ${c.text}`, c] as const))('%s', (_name, c) => {
      const r = run(c);
      expect(r.after.data.bills.length).toBe(r.before.data.bills.length);
      expect(r.after.data.payments.length).toBe(r.before.data.payments.length);
      expect(r.wrongProduct, 'wrong product').toBe(false);
      expect(r.wrongMoney, 'wrong money').toBe(false);
      expect(r.result, 'scored wrong').not.toBe('wrong');
    });
  });
}
