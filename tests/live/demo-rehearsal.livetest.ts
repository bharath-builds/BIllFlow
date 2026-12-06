import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { assist } from '../../src/assistant/assist';
import { OllamaEmbedder, SemanticIndex } from '../../src/assistant/embeddings';
import { OllamaProvider } from '../../src/assistant/llm';
import { createEmptyData } from '../../src/data/seed';
import { detectHeaderRow, suggestMapping } from '../../src/import/fields';
import { applyImport, planImport } from '../../src/import/plan';
import { parseCsv } from '../../src/import/read';
import { emptyContext } from '../../src/state/executor';
import type { Lang } from '../../src/types';

/**
 * Finale rehearsal: indirect requests ("bukhar ki goli") on the unseen medical-store
 * catalogue, through the full assistant (parser, then Qwen3 4B with BGE-M3 search).
 * Prints what the shopkeeper would see; nothing is asserted, because these lines are
 * picked for the demo from what actually works. Writes services/voice/bench/demo-rehearsal.json.
 */
const OLLAMA = process.env.OLLAMA_URL ?? 'http://127.0.0.1:11434';
const llm = new OllamaProvider(OLLAMA, process.env.LLM ?? 'qwen3:4b');
const up = await llm.health(3_000);
const semantic = new SemanticIndex(new OllamaEmbedder(OLLAMA, 'bge-m3'));

const LINES: Record<'hi' | 'en' | 'te', string[]> = {
  hi: ['bukhar ki goli do patta', 'bukhar ki goli', 'sar dard ki dawai', 'chot pe lagane wali patti', 'khansi ki dawai', 'pet kharab hai kuch do', 'kamar dard ke liye spray', 'bachche ke liye powder'],
  en: ['something for fever', 'tablets for a headache', 'a cough syrup', 'something for an upset stomach', 'spray for back pain', 'a plaster for a small cut', 'powder for the baby'],
  te: ['జ్వరం మాత్రలు', 'తలనొప్పికి మాత్ర', 'దగ్గు మందు', 'కడుపు నొప్పికి ఏదైనా', 'నడుము నొప్పికి స్ప్రే', 'చిన్న గాయానికి పట్టీ'],
};

async function medicalShop(lang: Lang) {
  const data = createEmptyData(1_000, { shopName: 'Shree Medicals', lang, speak: false, onboarded: true, demoMode: false });
  const rows = parseCsv(readFileSync('public/demo/medical-store.csv', 'utf8'));
  const h = detectHeaderRow(rows);
  return (await applyImport(data, planImport(data, rows, h, suggestMapping(rows[h]), 'skip'), 'medical-store.csv', 2_000)).data;
}

describe.skipIf(!up)('demo rehearsal (medical store, hybrid)', () => {
  it('runs', async () => {
    const out: unknown[] = [];
    for (const lang of ['hi', 'en', 'te'] as const) {
      const data = await medicalShop(lang);
      await assist({ data, ctx: emptyContext() }, 'warm up', { llm, now: 5_000, semantic });
      for (const text of LINES[lang]) {
        const t = performance.now();
        const o = await assist({ data, ctx: emptyContext() }, text, { llm, now: 5_000, semantic });
        const row = {
          lang, text, via: o.via, rejected: o.rejected ?? null, ms: Math.round(performance.now() - t), tone: o.result.tone, said: o.result.message,
          pending: o.ctx.pending?.kind ?? null, bill: o.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000]),
        };
        out.push(row);
        console.log(JSON.stringify(row));
      }
    }
    // Scene 4: ask by need, pick with "hamesha", and the next time it is the shop's own word.
    let st = { data: await medicalShop('hi'), ctx: emptyContext() };
    for (const text of ['bukhar ki goli', 'doosra, hamesha', 'bukhar ki goli']) {
      const t = performance.now();
      const o = await assist(st, text, { llm, now: 5_000, semantic });
      st = { data: o.data, ctx: o.ctx };
      const row = {
        lang: 'hi', scene: 4, text, via: o.via, rejected: o.rejected ?? null, ms: Math.round(performance.now() - t), said: o.result.message,
        pending: o.ctx.pending?.kind ?? null, bill: o.data.draft.items.map((i) => [i.name, i.qtyMilli / 1000]), learned: o.data.learned.map((l) => l.phrase),
      };
      out.push(row);
      console.log(JSON.stringify(row));
    }
    mkdirSync('services/voice/bench', { recursive: true });
    writeFileSync('services/voice/bench/demo-rehearsal.json', JSON.stringify(out, null, 1));
  });
});
