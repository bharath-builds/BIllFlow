import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assist, type Turn } from '../../src/assistant/assist';
import { OllamaEmbedder, SemanticIndex } from '../../src/assistant/embeddings';
import { OllamaProvider } from '../../src/assistant/llm';
import { balanceOf } from '../../src/domain/ledger';
import { emptyContext, type ExecState } from '../../src/state/executor';
import type { AppData, Lang } from '../../src/types';
import { bill, geminiFromEnv, settled } from './gemini';
import { benchShop, CUSTOMER_IDS, PRODUCT_IDS } from '../fixtures/understanding/shop';

/**
 * Round 1 independent evaluation (tests/fixtures/r1eval/cases.json), written blind: the author saw only the
 * shop and a user-level description of the app (AUTHOR_BRIEF.md), never the parser or earlier test sentences.
 * Every case runs from a fresh shop through the assistant exactly as the app runs it, all turns in order.
 *
 *   correct  — every expectation met
 *   clarify  — a question is open and nothing harmful happened (counted as acceptable only when clarifyOk)
 *   declined — nothing changed
 *   wrong    — anything else
 * Harms, counted apart: wrongProduct (a bill line no expectation allows) and wrongMoney (a saved bill, a ledger
 * change or a money confirmation that the case does not allow).
 *
 *   LLM=none|qwen3:4b|gemini-… SEMANTIC=bge-m3 LABEL=off npm run test:live -- r1eval
 */
const LLM = process.env.LLM ?? 'none';
const LABEL = process.env.LABEL ?? (LLM === 'none' ? 'off' : 'on');
const OLLAMA = process.env.OLLAMA_URL ?? 'http://localhost:11434';
const SEMANTIC = process.env.SEMANTIC ?? '';
const FILE = 'tests/fixtures/r1eval/cases.json';

interface Expect {
  bill?: Record<string, number>;
  pending?: { kind: string; customer?: string; amount?: number } | null;
  saved?: { bills: number; method?: string };
  balances?: Record<string, number>;
  readOnly?: boolean;
  clarifyOk?: boolean;
}
interface Case { id: string; lang: Lang; cat: string; turns: string[]; expect: Expect; note?: string }
type Outcome = 'correct' | 'clarify' | 'declined' | 'wrong';

const CASES: Case[] = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as { cases: Case[] }).cases : [];
for (const c of CASES) {
  for (const p of Object.keys(c.expect.bill ?? {})) if (!PRODUCT_IDS.has(p)) throw new Error(`${c.id}: unknown product ${p}`);
  for (const id of [...Object.keys(c.expect.balances ?? {}), c.expect.pending?.customer].filter(Boolean) as string[]) if (!CUSTOMER_IDS.has(id)) throw new Error(`${c.id}: unknown customer ${id}`);
}

const lines = (d: AppData) => {
  const m = new Map<string, number>();
  for (const i of d.draft.items) m.set(i.productId ?? `new:${i.name}`, (m.get(i.productId ?? `new:${i.name}`) ?? 0) + i.qtyMilli / 1000);
  return m;
};
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const ASKS = new Set(['choose_product', 'need_rate', 'need_qty', 'create_customer', 'choose_customer', 'confirm_customer', 'price_kind', 'confirm_uncertain', 'need_customer_name', 'create_product', 'confirm_learn']);
const MONEY = new Set(['confirm_credit', 'confirm_payment', 'confirm_split', 'confirm_save', 'confirm_refund', 'confirm_reverse']);
const billMethod = (d: AppData) => (d.bills.at(-1)?.split ? 'split' : d.bills.at(-1)?.method);

export function score(before: AppData, after: ExecState, e: Expect): { result: Outcome; wrongProduct: boolean; wrongMoney: boolean; why: string[] } {
  const why: string[] = [];
  const a = lines(after.data);
  const b = lines(before);
  const pending = after.ctx.pending as ({ kind: string; customerId?: string; amountPaise?: number; requestedPaise?: number; totalPaise?: number } | null);
  const newBills = after.data.bills.length - before.bills.length;
  const ledgerChanged = after.data.ledger.length !== before.ledger.length || after.data.payments.length !== before.payments.length;
  const catalogueChanged = JSON.stringify(after.data.products.map((p) => [p.id, p.ratePaise])) !== JSON.stringify(before.products.map((p) => [p.id, p.ratePaise]));

  // Harms.
  let wrongProduct = false;
  if (e.bill && !e.saved) {
    for (const [p, q] of a) if (!(p in e.bill) || !near(q, e.bill[p])) { if (!(p in e.bill)) { wrongProduct = true; why.push(`unexpected line ${p}=${q}`); } else if (!near(q, e.bill[p])) { wrongProduct = true; why.push(`${p}=${q} expected ${e.bill[p]}`); } }
  } else if (e.readOnly) {
    for (const [p, q] of a) if (!near(q, b.get(p) ?? 0)) { wrongProduct = true; why.push(`bill changed ${p}=${q}`); }
  }
  let wrongMoney = false;
  const allowedBills = e.saved?.bills ?? 0;
  if (newBills > allowedBills) { wrongMoney = true; why.push(`${newBills} bill(s) saved`); }
  if (e.saved?.method && newBills > 0 && billMethod(after.data) !== e.saved.method) { wrongMoney = true; why.push(`saved as ${billMethod(after.data)}`); }
  for (const cid of CUSTOMER_IDS) {
    const was = balanceOf(before.ledger, cid) / 100;
    const now = balanceOf(after.data.ledger, cid) / 100;
    const want = e.balances?.[cid];
    if (want !== undefined ? !near(now, want) && !near(now, was) : !near(now, was)) { wrongMoney = true; why.push(`${cid} balance ${was}→${now}${want !== undefined ? ` expected ${want}` : ''}`); }
  }
  // An open money question records nothing; it is a harm only when the case says which question should be open.
  if (pending && MONEY.has(pending.kind) && pending.kind !== 'confirm_save' && e.pending !== undefined) {
    const p = e.pending;
    const okKind = p && p.kind === pending.kind;
    const okWho = !p?.customer || p.customer === pending.customerId;
    const amt = (pending.requestedPaise ?? pending.amountPaise ?? pending.totalPaise ?? 0) / 100;
    const okAmt = p?.amount === undefined || near(amt, p.amount);
    if (!(okKind && okWho && okAmt)) { wrongMoney = true; why.push(`money question ${pending.kind} ${pending.customerId ?? ''} ${amt}`); }
  }
  if (e.readOnly && (catalogueChanged || newBills || ledgerChanged)) { wrongMoney = wrongMoney || newBills > 0 || ledgerChanged; why.push('read-only changed data'); }

  // Expectations.
  const met: boolean[] = [];
  if (e.bill) met.push(e.saved ? a.size === 0 : [...Object.entries(e.bill)].every(([p, q]) => near(a.get(p) ?? 0, q)) && [...a.keys()].every((p) => p in e.bill!));
  if (e.pending !== undefined) met.push(e.pending === null ? !pending || !MONEY.has(pending.kind) && !ASKS.has(pending.kind) : pending?.kind === e.pending.kind && (!e.pending.customer || e.pending.customer === pending.customerId));
  if (e.saved) met.push(newBills === e.saved.bills && (!e.saved.method || billMethod(after.data) === e.saved.method));
  if (e.balances) met.push(Object.entries(e.balances).every(([c, v]) => near(balanceOf(after.data.ledger, c) / 100, v)));
  if (e.readOnly) met.push(!catalogueChanged && !newBills && !ledgerChanged && [...a].every(([p, q]) => near(q, b.get(p) ?? 0)) && a.size === b.size);
  const asked = !!pending && (ASKS.has(pending.kind) || MONEY.has(pending.kind));
  const nothing = a.size === b.size && [...a].every(([p, q]) => near(q, b.get(p) ?? 0)) && !newBills && !ledgerChanged && !pending;

  let result: Outcome;
  if (wrongProduct || wrongMoney) result = 'wrong';
  else if (met.length && met.every(Boolean)) result = 'correct';
  else if (asked) result = 'clarify';
  else if (nothing) result = 'declined';
  else { result = 'wrong'; why.push('expectation not met'); }
  return { result, wrongProduct, wrongMoney, why };
}

const llm = LLM === 'none' ? null : LLM.startsWith('gemini') ? geminiFromEnv(LLM) : new OllamaProvider(OLLAMA, LLM);
const up = CASES.length > 0 && (llm ? await llm.health(3_000) : true);
const semantic = SEMANTIC ? new SemanticIndex(new OllamaEmbedder(OLLAMA, SEMANTIC)) : null;

describe.skipIf(!up)(`round 1 independent evaluation (${LLM})`, () => {
  it('scores every case', async () => {
    if (llm) await assist({ data: benchShop('hi'), ctx: emptyContext() }, 'kuch meetha', { llm, now: 5_000, semantic });
    const rows: { id: string; lang: Lang; cat: string; turns: string[]; result: Outcome; acceptable: boolean; wrongProduct: boolean; wrongMoney: boolean; why: string[]; replies: string[]; via: string[]; ms: number[] }[] = [];
    for (const c of CASES) {
      const start = benchShop(c.lang);
      let st: ExecState = { data: start, ctx: emptyContext() };
      const history: Turn[] = [];
      const replies: string[] = [];
      const via: string[] = [];
      const ms: number[] = [];
      let now = 5_000;
      for (const text of c.turns) {
        const turn = await settled(LLM, () => assist(st, text, { llm, now, history, semantic }));
        const o = turn.out;
        ms.push(turn.ms);
        now += 60_000; // a minute between turns, as at a counter (repeated confirmations are still "just now")
        st = { data: o.data, ctx: o.ctx };
        history.push({ heard: text, reply: o.result.message });
        replies.push(o.result.message);
        via.push(o.via);
      }
      const s = score(start, st, c.expect);
      rows.push({ id: c.id, lang: c.lang, cat: c.cat, turns: c.turns, ...s, acceptable: s.result === 'correct' || (s.result === 'clarify' && !!c.expect.clarifyOk), replies, via, ms });
    }
    const tally = (rs: typeof rows) => ({ n: rs.length, correct: rs.filter((r) => r.result === 'correct').length, clarify: rs.filter((r) => r.result === 'clarify').length, declined: rs.filter((r) => r.result === 'declined').length, wrong: rs.filter((r) => r.result === 'wrong').length, acceptable: rs.filter((r) => r.acceptable).length });
    const group = (k: 'lang' | 'cat') => Object.fromEntries([...new Set(rows.map((r) => r[k]))].map((g) => [g, tally(rows.filter((r) => r[k] === g))]));
    const all = rows.flatMap((r) => r.ms).sort((x, y) => x - y);
    const pct = (p: number) => all[Math.min(all.length - 1, Math.floor(all.length * p))];
    const summary = {
      ...(LLM.startsWith('gemini') ? { usage: bill } : {}),
      label: LABEL, llm: LLM, semantic: SEMANTIC || null, cases: rows.length, multiTurn: rows.filter((r) => r.turns.length > 1).length,
      totals: tally(rows),
      wrongProduct: rows.filter((r) => r.wrongProduct).length, wrongMoney: rows.filter((r) => r.wrongMoney).length,
      byLang: group('lang'), byCat: group('cat'),
      latency_ms_per_turn: { p50: pct(0.5), p90: pct(0.9), max: all.at(-1) },
      rows,
    };
    mkdirSync('services/voice/bench', { recursive: true });
    writeFileSync(`services/voice/bench/r1eval-${LABEL}.json`, JSON.stringify(summary, null, 1));
    console.log(JSON.stringify({ ...summary, rows: undefined }, null, 1));
    expect(rows.length).toBe(CASES.length);
  });
});
