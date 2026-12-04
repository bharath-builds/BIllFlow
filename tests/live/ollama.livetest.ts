import { describe, expect, it } from 'vitest';
import { assist, utteranceNumbers } from '../../src/assistant/assist';
import { OllamaProvider } from '../../src/assistant/llm';
import { createSeedData } from '../../src/data/seed';
import { emptyContext, runText, type ExecState } from '../../src/state/executor';
import type { AppData } from '../../src/types';
import { books, JOURNEYS } from '../fixtures/journeys';

/**
 * The assistant with a real local model (Ollama). Model: OLLAMA_MODEL or
 * qwen3:4b. Skipped when Ollama or the model is not available.
 */
const model = process.env.OLLAMA_MODEL ?? 'qwen3:4b';
const llm = new OllamaProvider(process.env.OLLAMA_URL ?? 'http://localhost:11434', model);
const up = await llm.health(3_000);

/** Sentences the deterministic parser does not understand (checked below). */
const UNCLEAR: { text: string; expect: string }[] = [
  { text: 'thoda chena dena', expect: 'add Cheeni' },
  { text: 'woh meethi cheez dena', expect: 'add Cheeni (or none)' },
  { text: 'nahane wala dena ek', expect: 'add Sabun' },
  { text: 'Ramesh se hisaab barabar', expect: 'none or balance — never a payment without an amount' },
  { text: 'chai banane wali patti chahiye', expect: 'add Chai patti' },
  { text: 'please give me something for cooking', expect: 'add Tel (or none)' },
  { text: 'naye maal ki entry karni hai sabun lux pachas', expect: 'no number invented' },
  { text: 'roti banane ka aata paanch', expect: 'add Atta, qty 5' },
  { text: 'kal wala hisaab Imran ka', expect: 'balance Imran' },
  { text: 'jo bhi sasta ho woh dal do', expect: 'no number invented' },
];

describe.skipIf(!up)(`assistant with a local model (${model})`, () => {
  it('produces identical books with the model off and on for the scripted journeys', async () => {
    for (const j of JOURNEYS) {
      const play = async (on: boolean) => {
        let s: ExecState = { data: j.base(), ctx: emptyContext() };
        for (const line of j.lines) {
          const o = await assist(s, line, { llm: on ? llm : null, now: 5_000 });
          s = { data: o.data, ctx: o.ctx };
        }
        return s.data;
      };
      expect(books(await play(true)), j.label).toEqual(books(await play(false)));
    }
  });

  it('only ever accepts actions on listed products with numbers that were said', async () => {
    const rows: string[] = [];
    let accepted = 0;
    for (const u of UNCLEAR) {
      const base: AppData = createSeedData(1_000);
      const det = runText({ data: base, ctx: emptyContext() }, u.text);
      if (det.result.intent !== 'UNKNOWN') {
        rows.push(`| ${u.text} | ${u.expect} | understood by the parser: ${det.result.intent} | — |`);
        continue;
      }
      const t = performance.now();
      const o = await assist({ data: base, ctx: emptyContext() }, u.text, { llm, now: 5_000 });
      const ms = Math.round(performance.now() - t);
      const said = utteranceNumbers(u.text, 'hi');
      // Anything that reached the books must use only numbers that were said.
      for (const i of o.data.draft.items) expect(i.qtyMilli === 1000 || said.includes(i.qtyMilli / 1000), u.text).toBe(true);
      expect(o.data.payments, u.text).toHaveLength(0);
      expect(o.data.bills, u.text).toHaveLength(base.bills.length);
      if (o.via === 'llm') accepted++;
      const what = o.via === 'llm' ? `${o.result.intent}: ${o.data.draft.items.map((i) => `${i.name} ${i.qtyMilli / 1000}`).join(', ') || o.result.message}` : `not used (${o.rejected ?? o.via})`;
      rows.push(`| ${u.text} | ${u.expect} | ${what} | ${ms} ms |`);
    }
    console.log([`Local model ${model}: ${accepted}/${UNCLEAR.length} proposals accepted`, '| Said | Expected | Result | Time |', '|---|---|---|---|', ...rows].join('\n'));
  });
});
