import { z } from 'zod';
import { emptyContext, executeCommand, runText, type ExecOutput, type ExecState } from '../state/executor';
import type { CommandSource, ParsedItem, PriceKind, Unit, VoiceCommand } from '../types';
import { rupeesToPaise } from '../utils/money';
import { getLexicon } from '../voice/languages';
import { normalize, tokenize } from '../voice/normalizer';
import { foldNumbers } from '../voice/numbers';
import type { ChatMessage, LlmProvider } from './llm';
import { findCustomer, searchProducts, type CustomerCandidate, type ProductCandidate } from './tools';

/**
 * The assistant, as a small state machine:
 *
 *   heard ─► parser ─► (understood, or answers the open question) ─► executor
 *              │
 *              └─ unknown, nothing pending, local AI on ─► retrieve ≤5 products and ≤3 customers
 *                    ─► LLM proposes one action as JSON ─► validate (ids from the list only,
 *                       every number said in the sentence) ─► same executor command
 *
 * The open question (PendingAction) is the conversation state, and only the
 * executor moves it; the LLM never confirms money, never saves a bill, never
 * removes anything and never sees a shop id. A product it picks is added highlighted for the
 * shopkeeper to check. If the LLM is off, slow or wrong, the parser's answer
 * stands ("basic mode"), so books are identical with the LLM on or off for
 * everything the parser understands.
 */

const UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'piece', 'packet', 'dozen'];
const ACTIONS = ['add_items', 'check_balance', 'record_payment', 'credit_bill', 'create_product', 'none'] as const;
const MAX_STEPS = 3;
const MONEY: Action[] = ['record_payment', 'credit_bill'];
type Action = (typeof ACTIONS)[number];
/** Score given to a product the LLM picked: below "confident", so the line is highlighted to check. */
const LLM_PICK_SCORE = 0.7;

export interface ProposedItem {
  productId: string;
  qty: number | null;
  unit: Unit | null;
  price: number | null;
  priceKind: PriceKind | null;
}

export type Proposal =
  | { action: 'add_items'; items: ProposedItem[] }
  | { action: 'check_balance'; customerId: string }
  | { action: 'record_payment'; customerId: string; amount: number }
  | { action: 'credit_bill'; customerId: string }
  | { action: 'create_product'; name: string; sellPrice: number | null; costPrice: number | null; unit: Unit | null; stock: number | null }
  | { action: 'none' };

export type Rejection = 'bad_plan' | 'not_json' | 'unknown_action' | 'unknown_product' | 'unknown_customer' | 'invented_number' | 'bad_value' | 'nothing';

export interface Grounding {
  productIds: Set<string>;
  customerIds: Set<string>;
  /** Every number said in the sentence (digits and number words). */
  numbers: number[];
}

/** Numbers in an utterance, as the parser reads them ("do kilo", "₹45", "dedh"). */
export function utteranceNumbers(text: string, lang: Parameters<typeof getLexicon>[0]): number[] {
  return foldNumbers(tokenize(normalize(text)), getLexicon(lang))
    .filter((t) => t.type === 'num')
    .map((t) => (t as { value: number }).value);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// The shape of each proposal. Models often send null, "" or omit a field; all three mean "not said".
const opt = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === undefined || v === '' ? null : v), t.nullable());
const num = opt(z.number().finite());
const unitSchema = opt(z.enum(UNITS as [Unit, ...Unit[]]));
const id = z.string().min(1).max(80);
const itemSchema = z.object({
  productId: id,
  qty: opt(z.number().finite().positive()),
  unit: unitSchema,
  price: opt(z.number().finite().nonnegative()),
  priceKind: z.preprocess((v) => (v === 'rate' || v === 'total' ? v : null), z.enum(['rate', 'total']).nullable()),
});
export const ProposalSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add_items'), items: z.array(itemSchema).min(1).max(10) }),
  z.object({ action: z.literal('check_balance'), customerId: id }),
  z.object({ action: z.literal('credit_bill'), customerId: id }),
  z.object({ action: z.literal('record_payment'), customerId: id, amount: z.number().finite() }),
  z.object({
    action: z.literal('create_product'),
    name: z.string().trim().min(2).transform((n) => n.slice(0, 60)),
    sellPrice: num,
    costPrice: num,
    unit: unitSchema,
    stock: num,
  }),
  z.object({ action: z.literal('none') }),
]);

/**
 * Check an LLM proposal: first its shape (zod), then its grounding. Any id
 * not offered, or any number not in the sentence, rejects the whole proposal.
 */
export function validateProposal(raw: unknown, g: Grounding): { ok: true; proposal: Proposal } | { ok: false; reason: Rejection } {
  if (!isObj(raw)) return { ok: false, reason: 'not_json' };
  if (!ACTIONS.includes(raw.action as Action)) return { ok: false, reason: 'unknown_action' };
  if (raw.action === 'record_payment' && (raw.amount === undefined || raw.amount === null)) return { ok: false, reason: 'invented_number' };
  const parsed = ProposalSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'bad_value' };
  const p = parsed.data as Proposal;
  const said = (v: number | null) => v === null || g.numbers.some((n) => Math.abs(n - v) < 1e-9);
  switch (p.action) {
    case 'none':
      return { ok: false, reason: 'nothing' };
    case 'add_items':
      if (p.items.some((it) => !g.productIds.has(it.productId))) return { ok: false, reason: 'unknown_product' };
      if (p.items.some((it) => !said(it.qty) || !said(it.price))) return { ok: false, reason: 'invented_number' };
      return { ok: true, proposal: p };
    case 'check_balance':
    case 'credit_bill':
      return g.customerIds.has(p.customerId) ? { ok: true, proposal: p } : { ok: false, reason: 'unknown_customer' };
    case 'record_payment':
      if (!g.customerIds.has(p.customerId)) return { ok: false, reason: 'unknown_customer' };
      if (!said(p.amount)) return { ok: false, reason: 'invented_number' };
      if (p.amount <= 0) return { ok: false, reason: 'bad_value' };
      return { ok: true, proposal: p };
    case 'create_product':
      if (!said(p.sellPrice) || !said(p.costPrice) || !said(p.stock)) return { ok: false, reason: 'invented_number' };
      return { ok: true, proposal: p };
  }
}

/**
 * A plan is a single proposal or {"action":"plan","steps":[…]}: two or three
 * proposals run in order. Every step is validated on its own; at most one
 * moves money, and only as the last step, so it is the last thing asked.
 */
export function validatePlan(raw: unknown, g: Grounding): { ok: true; steps: Proposal[] } | { ok: false; reason: Rejection } {
  if (!isObj(raw) || raw.action !== 'plan') {
    const v = validateProposal(raw, g);
    return v.ok ? { ok: true, steps: [v.proposal] } : v;
  }
  if (!Array.isArray(raw.steps) || raw.steps.length < 1 || raw.steps.length > MAX_STEPS) return { ok: false, reason: 'bad_plan' };
  const steps: Proposal[] = [];
  for (const step of raw.steps) {
    const v = validateProposal(step, g);
    if (!v.ok) return v;
    steps.push(v.proposal);
  }
  const money = steps.map((p, i) => (MONEY.includes(p.action) ? i : -1)).filter((i) => i >= 0);
  if (money.length > 1 || (money.length === 1 && money[0] !== steps.length - 1)) return { ok: false, reason: 'bad_plan' };
  return { ok: true, steps };
}

/** Turn a validated proposal into the same command the parser would have produced. */
export function toCommand(p: Proposal, text: string, products: ProductCandidate[], customers: CustomerCandidate[], source: CommandSource, confidence?: number): VoiceCommand | null {
  const base = { raw: text, normalized: normalize(text), source, confidence } as const;
  const item = (it: ProposedItem): ParsedItem => ({
    raw: text,
    name: products.find((c) => c.id === it.productId)?.name ?? '',
    match: { productId: it.productId, score: LLM_PICK_SCORE, alternatives: [] },
    qtyMilli: it.qty === null ? null : Math.round(it.qty * 1000),
    unit: it.unit,
    pricePaise: it.price === null ? null : rupeesToPaise(it.price),
    priceKind: it.priceKind,
  });
  const cust = (id: string) => {
    const c = customers.find((x) => x.id === id)!;
    return { name: c.name, customerId: c.id, score: 1 };
  };
  switch (p.action) {
    case 'add_items':
      return { ...base, intent: p.items.length > 1 ? 'ADD_MULTIPLE_ITEMS' : 'ADD_ITEM', items: p.items.map(item) };
    case 'check_balance':
      return { ...base, intent: 'CHECK_BALANCE', customer: cust(p.customerId) };
    case 'record_payment':
      return { ...base, intent: 'RECORD_PAYMENT', customer: cust(p.customerId), amountPaise: rupeesToPaise(p.amount) };
    case 'credit_bill':
      return { ...base, intent: 'SAVE_CREDIT_BILL', customer: cust(p.customerId) };
    case 'create_product':
      return {
        ...base,
        intent: 'CREATE_PRODUCT',
        newProduct: {
          name: p.name.replace(/(^|\s)(\p{Ll})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase()),
          unit: p.unit,
          sellPaise: p.sellPrice === null ? null : rupeesToPaise(p.sellPrice),
          costPaise: p.costPrice === null ? null : rupeesToPaise(p.costPrice),
          stockMilli: p.stock === null ? null : Math.round(p.stock * 1000),
        },
      };
    default:
      return null;
  }
}

const SYSTEM = `You help a billing app for an Indian shop understand ONE sentence from the shopkeeper (Hindi, Telugu, Tamil, Marathi, Bengali or English, often mixed).
Reply with exactly one JSON object and nothing else. Allowed:
{"action":"add_items","items":[{"productId":"<id from PRODUCTS>","qty":<number said, or null>,"unit":"kg|g|l|ml|piece|packet|dozen" or null,"price":<rupees said, or null>,"priceKind":"rate"|"total"|null}]}
{"action":"check_balance","customerId":"<id from CUSTOMERS>"}
{"action":"record_payment","customerId":"<id from CUSTOMERS>","amount":<rupees said>}
{"action":"credit_bill","customerId":"<id from CUSTOMERS>"}   (put the current bill on the customer's account)
{"action":"create_product","name":"<product name>","sellPrice":<number or null>,"costPrice":<number or null>,"unit":"kg|g|l|ml|piece|packet|dozen" or null,"stock":<number or null>}
{"action":"none"}
If the sentence asks for two or three things in order, reply {"action":"plan","steps":[<two or three of the objects above>]}. At most one step may be record_payment or credit_bill, and it must be last.
Rules: use only ids from the lists. Never invent a number: every number must be said in the sentence (number words count), otherwise use null. If unsure, answer {"action":"none"}.`;

export interface Turn {
  heard: string;
  reply: string;
}

export function buildMessages(text: string, products: ProductCandidate[], customers: CustomerCandidate[], history: Turn[]): ChatMessage[] {
  const plist = products.length ? products.map((p) => `- id: ${p.id} | ${p.name} | ${p.pricePaise === null ? 'no price yet' : `₹${p.pricePaise / 100}`} per ${p.unit}`).join('\n') : '(none)';
  const clist = customers.length ? customers.map((c) => `- id: ${c.id} | ${c.name}`).join('\n') : '(none)';
  const recent = history.slice(-6).map((t) => `Shopkeeper: ${t.heard}\nApp: ${t.reply}`).join('\n');
  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `PRODUCTS:\n${plist}\nCUSTOMERS:\n${clist}\n${recent ? `RECENT:\n${recent}\n` : ''}SENTENCE: ${text}` },
  ];
}

export type Via = 'parser' | 'llm' | 'basic';

export interface AssistOptions {
  llm: LlmProvider | null;
  source?: CommandSource;
  confidence?: number;
  history?: Turn[];
  now?: number;
  /** Aborted when a newer turn starts; the model call stops at once. */
  signal?: AbortSignal;
}

/** One turn of the assistant. See the state machine above. */
export async function assist(state: ExecState, text: string, opts: AssistOptions): Promise<ExecOutput & { via: Via; rejected?: Rejection | 'unavailable' }> {
  const now = opts.now ?? Date.now();
  const det = runText(state, text, { source: opts.source, confidence: opts.confidence, now });
  if (det.result.intent !== 'UNKNOWN' || state.ctx.pending || !opts.llm) return { ...det, via: 'parser' };
  // Words that are not numbers or keywords: what the retrieval tools search for.
  const words = tokenize(normalize(text));
  const products = searchProducts(state.data, words);
  const customers = findCustomer(state.data, words);
  let raw: unknown;
  try {
    raw = await opts.llm.completeJson(buildMessages(text, products, customers, opts.history ?? []), undefined, opts.signal);
  } catch {
    return { ...det, via: 'basic', rejected: 'unavailable' };
  }
  const grounding: Grounding = {
    productIds: new Set(products.map((p) => p.id)),
    customerIds: new Set(customers.map((c) => c.id)),
    numbers: utteranceNumbers(text, state.data.settings.lang),
  };
  const v = validatePlan(raw, grounding);
  if (!v.ok) return { ...det, via: 'parser', rejected: v.reason };
  const cmds = v.steps.map((p) => toCommand(p, text, products, customers, opts.source ?? 'text', opts.confidence));
  if (cmds.some((c) => !c)) return { ...det, via: 'parser', rejected: 'nothing' };
  // Run the steps in order through the executor, exactly as if each were said.
  // Stop at the first step that asks something or fails: what follows waits for the answer.
  let cur: ExecState = { data: state.data, ctx: state.ctx ?? emptyContext() };
  let out: ExecOutput | null = null;
  const said: string[] = [];
  let mutated = false;
  for (const cmd of cmds as VoiceCommand[]) {
    out = executeCommand(cur, cmd, now);
    cur = { data: out.data, ctx: out.ctx };
    said.push(out.result.message);
    mutated ||= out.result.mutated;
    if (out.ctx.pending || out.result.tone === 'question' || out.result.tone === 'error' || out.result.tone === 'warning') break;
  }
  const last = out!;
  return { ...last, result: { ...last.result, message: said.join(' '), mutated: mutated || last.result.mutated }, via: 'llm' };
}
