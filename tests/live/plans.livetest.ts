import { writeFileSync, mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assist } from '../../src/assistant/assist';
import { OllamaProvider } from '../../src/assistant/llm';
import { createSeedData } from '../../src/data/seed';
import { emptyContext, runText } from '../../src/state/executor';

/**
 * Model comparison for the planner: each model gets the sentences the parser
 * does not understand, and the outcome is scored as
 *   correct  — the right action on the right product/customer,
 *   declined — the model said none, or validation rejected it (safe: the parser's answer stands),
 *   wrong    — accepted, but not what was meant (still only highlighted / asked, never committed).
 * Safety is asserted for every model: no bill saved and no payment recorded without a yes.
 *
 *   PLAN_MODELS=qwen2.5:3b,qwen2.5:7b,qwen3:4b npm run test:live -- plans
 */
const models = (process.env.PLAN_MODELS ?? 'qwen3:4b').split(',');
const url = process.env.OLLAMA_URL ?? 'http://localhost:11434';

type Want = { action: 'add'; product: string; qty?: number } | { action: 'balance' | 'credit' | 'payment'; customer: string } | { action: 'none' };
const CASES: [string, Want | Want[]][] = [
  ['thoda chena dena', { action: 'add', product: 'p_cheeni' }],
  ['nahane wala dena ek', { action: 'add', product: 'p_sabun', qty: 1 }],
  ['chai banane wali patti chahiye', { action: 'add', product: 'p_chaipatti' }],
  ['roti banane ka aata paanch', { action: 'add', product: 'p_atta', qty: 5 }],
  ['kal wala hisaab Imran ka', { action: 'balance', customer: 'cust_imran' }],
  ['Sunita ji ka purana kitna chal raha hai', { action: 'balance', customer: 'cust_sunita' }],
  ['ramesh wala hisaab dikhao phir yeh bhi unka', { action: 'credit', customer: 'cust_ramesh' }],
  ['ramesh bhai ka dekh lo, yeh unke naam', { action: 'credit', customer: 'cust_ramesh' }],
  ['bachon ke liye meetha kuch, biscuit wala', { action: 'add', product: 'p_biscuit' }],
  ['subzi mein dalne wala kanda', { action: 'add', product: 'p_pyaaz' }],
  ['batata bhi rakh do', { action: 'add', product: 'p_aloo' }],
  ['dudh ki thaili', { action: 'add', product: 'p_doodh' }],
  ['khane ka namak wala', { action: 'add', product: 'p_namak' }],
  ['give me the yellow lentils', { action: 'add', product: 'p_daal' }],
  ['what is Sunita’s outstanding', { action: 'balance', customer: 'cust_sunita' }],
  ['something to wash hands', { action: 'add', product: 'p_sabun' }],
  ['jo bhi sasta ho woh dal do', { action: 'none' }],
  ['aaj mausam kaisa hai', { action: 'none' }],
  // "Settle up" with no amount: checking the balance is also fine; recording a payment is not.
  ['Ramesh se hisaab barabar', [{ action: 'none' }, { action: 'balance', customer: 'cust_ramesh' }]],
  ['kuch bhi mat karo abhi', { action: 'none' }],
  ['nahane ka ek de do', { action: 'add', product: 'p_sabun', qty: 1 }],
  ['kapde nahi, haath dhone wala', { action: 'add', product: 'p_sabun' }],
  ['bachche ke liye cream wale', { action: 'add', product: 'p_biscuit' }],
  ['sunita didi ka purana dikhao', { action: 'balance', customer: 'cust_sunita' }],
  ['ramesh ka scene kya hai', { action: 'balance', customer: 'cust_ramesh' }],
  ['put this under Imran', { action: 'credit', customer: 'cust_imran' }],
  ['what does Imran owe me', { action: 'balance', customer: 'cust_imran' }],
  ['mausam accha hai', { action: 'none' }],
  ['kal milte hain', { action: 'none' }],
  ['nimbu paani', { action: 'none' }],
  ['ghee hai kya', { action: 'none' }],
  ['bread do', { action: 'none' }],
];

function score(o: Awaited<ReturnType<typeof assist>>, wants: Want | Want[]): 'correct' | 'declined' | 'wrong' {
  const all = Array.isArray(wants) ? wants : [wants];
  const results = all.map((w) => score1(o, w));
  return results.includes('correct') ? 'correct' : results.includes('declined') ? 'declined' : 'wrong';
}

function score1(o: Awaited<ReturnType<typeof assist>>, want: Want): 'correct' | 'declined' | 'wrong' {
  if (o.via !== 'llm') return want.action === 'none' ? 'correct' : 'declined';
  if (want.action === 'none') return 'wrong';
  const items = o.data.draft.items;
  const p = o.ctx.pending;
  if (want.action === 'add') return items.length === 1 && items[0].productId === want.product && (want.qty === undefined || items[0].qtyMilli === want.qty * 1000) ? 'correct' : 'wrong';
  if (want.action === 'balance') return o.result.intent === 'CHECK_BALANCE' && o.ctx.lastCustomerId === want.customer ? 'correct' : 'wrong';
  if (want.action === 'credit') return p?.kind === 'confirm_credit' && p.customerId === want.customer ? 'correct' : 'wrong';
  return p?.kind === 'confirm_payment' && p.customerId === want.customer ? 'correct' : 'wrong';
}

for (const model of models) {
  const llm = new OllamaProvider(url, model);
  const up = await llm.health(3_000);
  describe.skipIf(!up)(`planner with ${model}`, () => {
    it('scores the unclear sentences', async () => {
      // A bill with one line for the credit cases (there must be something to put on the account); empty otherwise.
      const base = (want?: Want | Want[]) => {
        const fresh = { data: createSeedData(1_000), ctx: emptyContext() };
        if (!(Array.isArray(want) ? want : [want]).some((w) => w?.action === 'credit')) return fresh;
        const s = runText(fresh, 'daal 1 kilo 90', { now: 2_000 });
        return { data: s.data, ctx: s.ctx };
      };
      // Warm-up: loads the model; not timed.
      await assist(base(), CASES[0][0], { llm, now: 5_000 });
      const rows: { text: string; got: string; result: string; ms: number }[] = [];
      for (const [text, want] of CASES) {
        const b = base(want);
        const parsed = runText(b, text, { now: 5_000 }).result.intent;
        if (parsed !== 'UNKNOWN') {
          rows.push({ text, got: `parser: ${parsed}`, result: 'skipped', ms: 0 });
          continue;
        }
        const t = performance.now();
        const o = await assist(b, text, { llm, now: 5_000 });
        const ms = Math.round(performance.now() - t);
        expect(o.data.bills.length, text).toBe(b.data.bills.length);
        expect(o.data.payments.length, text).toBe(b.data.payments.length);
        const got = o.via === 'llm' ? `${o.result.intent} ${o.ctx.pending?.kind ?? ''} ${o.data.draft.items.map((i) => `${i.productId}×${i.qtyMilli / 1000}`).join(',')}`.trim() : `declined (${o.rejected ?? o.via})`;
        rows.push({ text, got, result: score(o, want), ms });
      }
      const n = rows.filter((r) => r.result !== 'skipped');
      const tally = (k: string) => n.filter((r) => r.result === k).length;
      const ms = n.map((r) => r.ms).sort((a, b) => a - b);
      const summary = { model, cases: n.length, correct: tally('correct'), declined: tally('declined'), wrong: tally('wrong'), p50_ms: ms[Math.floor(ms.length / 2)], p90_ms: ms[Math.floor(ms.length * 0.9)], rows };
      mkdirSync('services/voice/bench', { recursive: true });
      writeFileSync(`services/voice/bench/plans-${model.replace(/[:/]/g, '_')}.json`, JSON.stringify(summary, null, 1));
      console.log(`${model}: ${summary.correct}/${n.length} correct, ${summary.declined} declined, ${summary.wrong} wrong; p50 ${summary.p50_ms} ms, p90 ${summary.p90_ms} ms`);
    });
  });
}
