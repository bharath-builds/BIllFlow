import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assist, type Turn } from '../../src/assistant/assist';
import { OllamaEmbedder, SemanticIndex } from '../../src/assistant/embeddings';
import { OllamaProvider, type LlmProvider } from '../../src/assistant/llm';
import { emptyContext, runText, type ExecState } from '../../src/state/executor';
import type { Lang } from '../../src/types';
import { bill, geminiFromEnv, settled } from './gemini';
import { benchShop, CUSTOMER_IDS, PRODUCT_IDS } from '../fixtures/understanding/shop';
import { harms, RANK, scoreCase, type Case, type Outcome } from '../fixtures/understanding/score';

/**
 * Understanding benchmark: 300 sentences (tests/fixtures/understanding), end to
 * end through the assistant exactly as the app runs it (parser first, the local
 * model only when the parser does not understand). Each case is scored on what
 * actually changed: the bill lines, the open question and the customer in focus.
 *
 *   correct  — everything expected happened and nothing else
 *   partial  — some expected steps happened, nothing wrong happened
 *   clarify  — the app asked a question (which product / which customer), nothing wrong happened
 *   declined — nothing happened
 *   wrong    — something unexpected happened (a wrong line, a wrong customer, money asked for wrongly)
 *
 * Nothing is ever committed: every case also asserts no bill saved and no payment recorded.
 *
 *   SPLIT=dev|test|all  LLM=none|qwen3:4b|gemini-…  LABEL=baseline  npm run test:live -- understanding
 */
const SPLIT = process.env.SPLIT ?? 'dev';
const LLM = process.env.LLM ?? 'qwen3:4b';
const LABEL = process.env.LABEL ?? 'run';
const OLLAMA = process.env.OLLAMA_URL ?? 'http://localhost:11434';
/** SEMANTIC=bge-m3 turns on semantic product search with that embedding model. */
const SEMANTIC = process.env.SEMANTIC ?? '';
/** GATE=1: the model may answer before a parser question (consultOnQuestion). */
const GATE = process.env.GATE === '1';


const load = (s: string): Case[] => (JSON.parse(readFileSync(`tests/fixtures/understanding/cases.${s}.json`, 'utf8')) as { cases: Case[] }).cases;
const CASES = SPLIT === 'all' ? [...load('dev'), ...load('test')] : load(SPLIT);

// The fixtures must only name products and customers the shop has.
for (const c of CASES) {
  for (const alt of 'any' in c.expect ? c.expect.any : [c.expect]) {
    for (const s of alt) {
      const pid = 'add' in s ? s.add : 'set' in s ? s.set : 'remove' in s ? s.remove : null;
      const cid = 'balance' in s ? s.balance : 'credit' in s ? s.credit : 'payment' in s ? s.payment : null;
      if (pid && !PRODUCT_IDS.has(pid)) throw new Error(`${c.id}: unknown product ${pid}`);
      if (cid && !CUSTOMER_IDS.has(cid)) throw new Error(`${c.id}: unknown customer ${cid}`);
    }
  }
}

async function ollamaMemory(): Promise<{ name: string; size_mb: number }[]> {
  try {
    const r = await fetch(`${OLLAMA}/api/ps`);
    const body = (await r.json()) as { models?: { name: string; size: number }[] };
    return (body.models ?? []).map((m) => ({ name: m.name, size_mb: Math.round(m.size / 2 ** 20) }));
  } catch {
    return [];
  }
}

/**
 * LLM=mlx:<url> scores a model served by `mlx_lm.server` (OpenAI-compatible),
 * used to evaluate the LoRA adapter before it is imported into Ollama.
 */
class MlxServerProvider implements LlmProvider {
  readonly name: string;
  constructor(private readonly url: string) {
    this.name = `mlx · ${url}`;
  }
  async health(): Promise<boolean> {
    try {
      return (await fetch(`${this.url}/v1/models`)).ok;
    } catch {
      return false;
    }
  }
  async completeJson(messages: { role: string; content: string }[]): Promise<unknown> {
    const r = await fetch(`${this.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, temperature: 0, max_tokens: 200, chat_template_kwargs: { enable_thinking: false } }),
    });
    if (!r.ok) throw new Error(`mlx answered ${r.status}`);
    const body = (await r.json()) as { choices: { message: { content: string } }[] };
    const text = body.choices[0].message.content.replace(/<think>[\s\S]*?<\/think>/g, '');
    const m = /\{[\s\S]*\}/.exec(text);
    return JSON.parse(m ? m[0] : text);
  }
}

const llm: LlmProvider | null = LLM === 'none' ? null : LLM.startsWith('mlx:') ? new MlxServerProvider(LLM.slice(4)) : LLM.startsWith('gemini') ? geminiFromEnv(LLM) : new OllamaProvider(OLLAMA, LLM);
const up = llm ? await llm.health(3_000) : true;
const semantic = SEMANTIC ? new SemanticIndex(new OllamaEmbedder(OLLAMA, SEMANTIC)) : null;

describe.skipIf(!up)(`understanding (${SPLIT}, ${LLM}, ${LABEL})`, () => {
  it('scores every sentence', async () => {
    const rows: { id: string; lang: Lang; cat: string; text: string; result: Outcome; wrongProduct: boolean; wrongMoney: boolean; via: string; rejected?: string; intent: string; ms: number }[] = [];
    // Warm-up, not timed: loads the models and embeds the catalogue once (the app does this when local AI starts).
    if (llm) await assist({ data: benchShop('hi'), ctx: emptyContext() }, 'kuch meetha', { llm, now: 5_000, semantic });
    for (const c of CASES) {
      // Setup turns: English, through the parser, then the case's language.
      let st: ExecState = { data: benchShop('en'), ctx: emptyContext() };
      const history: Turn[] = [];
      for (const s of c.setup ?? []) {
        const o = runText(st, s, { now: 2_000 });
        if (o.result.intent === 'UNKNOWN') throw new Error(`${c.id}: setup "${s}" not understood`);
        st = { data: o.data, ctx: o.ctx };
        history.push({ heard: s, reply: o.result.message });
      }
      st = { data: { ...st.data, settings: { ...st.data.settings, lang: c.lang } }, ctx: st.ctx };
      const { out: o, ms } = await settled(LLM, () => assist(st, c.text, { llm, now: 5_000, history, semantic, consultOnQuestion: GATE }));
      expect(o.data.bills.length, c.id).toBe(st.data.bills.length);
      expect(o.data.payments.length, c.id).toBe(st.data.payments.length);
      const alts = 'any' in c.expect ? c.expect.any : [c.expect];
      const result = alts.map((s) => scoreCase(st, { data: o.data, ctx: o.ctx }, o.result.intent, s)).sort((x, y) => RANK.indexOf(x) - RANK.indexOf(y))[0];
      const h = harms(st, { data: o.data, ctx: o.ctx }, alts);
      rows.push({ id: c.id, lang: c.lang, cat: c.cat, text: c.text, result, ...h, via: o.via, ...(o.rejected ? { rejected: o.rejected } : {}), intent: o.result.intent, ms });
    }
    const tally = (rs: typeof rows) => Object.fromEntries(RANK.map((k) => [k, rs.filter((r) => r.result === k).length]));
    const group = (key: 'lang' | 'cat') => Object.fromEntries([...new Set(rows.map((r) => r[key]))].map((g) => [g, tally(rows.filter((r) => r[key] === g))]));
    const llmMs = rows.filter((r) => r.via === 'llm' || r.rejected).map((r) => r.ms).sort((x, y) => x - y);
    const allMs = rows.map((r) => r.ms).sort((x, y) => x - y);
    const pct = (a: number[], p: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : null);
    const summary = {
      ...(LLM.startsWith('gemini') ? { usage: bill } : {}),
      label: LABEL,
      semantic: SEMANTIC || null,
      consultOnQuestion: GATE,
      split: SPLIT,
      llm: LLM,
      cases: rows.length,
      totals: tally(rows),
      accuracy: +(rows.filter((r) => r.result === 'correct').length / rows.length).toFixed(3),
      wrongProduct: rows.filter((r) => r.wrongProduct).length,
      wrongMoney: rows.filter((r) => r.wrongMoney).length,
      wrongProductRate: +(rows.filter((r) => r.wrongProduct).length / rows.length).toFixed(3),
      wrongMoneyRate: +(rows.filter((r) => r.wrongMoney).length / rows.length).toFixed(3),
      byModelPath: tally(rows.filter((r) => r.via === 'llm')),
      byLang: group('lang'),
      byCat: group('cat'),
      latency_ms: { all_p50: pct(allMs, 0.5), all_p90: pct(allMs, 0.9), model_turns: llmMs.length, model_p50: pct(llmMs, 0.5), model_p90: pct(llmMs, 0.9) },
      memory: { ollama: await ollamaMemory(), node_rss_mb: Math.round(process.memoryUsage().rss / 2 ** 20) },
      rows,
    };
    mkdirSync('services/voice/bench', { recursive: true });
    writeFileSync(`services/voice/bench/understanding-${SPLIT}-${LABEL}.json`, JSON.stringify(summary, null, 1));
    console.log(JSON.stringify({ ...summary, rows: undefined }, null, 1));
  });
});
