import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { emptyContext, runText, type ExecState } from '../../src/state/executor';
import { benchShop } from '../fixtures/understanding/shop';

// Diagnostic only: what the parser and executor do with a few sentences.
const CASES: { lang: 'hi' | 'en' | 'te'; setup: string[]; text: string }[] = JSON.parse(process.env.PROBE ?? '[]');
it('probe', () => {
  const out: string[] = [];
  for (const c of CASES) {
    const shop = benchShop(c.lang);
    let st: ExecState = { data: shop, ctx: emptyContext() };
    for (const s of c.setup) { const o = runText({ data: { ...st.data, settings: { ...st.data.settings, lang: 'en' } }, ctx: st.ctx }, s); st = { data: { ...o.data, settings: shop.settings }, ctx: o.ctx }; }
    const o = runText(st, c.text);
    out.push(`${c.text}\n  intent=${o.command.intent} items=${JSON.stringify((o.command.items ?? []).map((i) => [i.match.productId, i.qtyMilli, i.match.score.toFixed(2), i.match.extra]))} cust=${JSON.stringify(o.command.customer)}\n  -> ${o.result.tone}: ${o.result.message} | pending=${o.ctx.pending?.kind} | draft=${JSON.stringify(o.data.draft.items.map((i) => [i.productId, i.qtyMilli]))}`);
  }
  writeFileSync('/private/tmp/claude-501/s/666054410983/scratchpad/probe.txt', out.join('\n'));
});
