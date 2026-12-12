import { z } from 'zod';
import { emptyContext, executeCommand, runText, type ExecOutput, type ExecState } from '../state/executor';
import type { CommandSource, ParsedItem, PriceKind, ReportMetric, ReportPeriod, Unit, VoiceCommand } from '../types';
import { rupeesToPaise } from '../utils/money';
import { getLexicon } from '../voice/languages';
import { normalize, tokenize } from '../voice/normalizer';
import { foldNumbers } from '../voice/numbers';
import type { ChatMessage, LlmProvider } from './llm';
import type { SemanticIndex } from './embeddings';
import { symptomGlosses } from './symptoms';
import { saysMinus } from '../voice/languages/conversation';
import { findCustomer, getProductDetails, hybridSearchProducts, type CustomerCandidate, type ProductCandidate } from './tools';
import { balanceOf } from '../domain/ledger';
import type { AppData, Lang, Product } from '../types';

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

const UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'piece', 'packet', 'dozen', 'metre', 'strip', 'pair'];
const ACTIONS = ['add_items', 'choose', 'update_qty', 'remove_item', 'apply_discount', 'report_query', 'check_balance', 'record_payment', 'credit_bill', 'create_product', 'none'] as const;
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
  /** A need several products fit ("bukhar ki goli"): the shopkeeper is asked which; nothing is added yet. */
  | { action: 'choose'; productIds: string[]; qty: number | null; unit: Unit | null }
  | { action: 'update_qty'; productId: string; qty: number; unit: Unit | null }
  | { action: 'remove_item'; productId: string }
  | { action: 'apply_discount'; amount: number | null; percent: number | null }
  | { action: 'report_query'; metric: ReportMetric; period: ReportPeriod }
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
  z.object({ action: z.literal('choose'), productIds: z.array(id).min(2).max(4), qty: num, unit: unitSchema }),
  z.object({ action: z.literal('update_qty'), productId: id, qty: z.number().finite().positive(), unit: unitSchema }),
  z.object({ action: z.literal('remove_item'), productId: id }),
  z.object({ action: z.literal('apply_discount'), amount: opt(z.number().finite().nonnegative()), percent: opt(z.number().finite().positive().max(100)) }),
  z.object({
    action: z.literal('report_query'),
    metric: z.enum(['sales', 'cash', 'upi', 'credit', 'repayments', 'outstanding', 'bills']),
    period: z.enum(['today', 'yesterday', 'week', 'month']),
  }),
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
    case 'choose':
      if (p.productIds.some((pid) => !g.productIds.has(pid)) || new Set(p.productIds).size !== p.productIds.length) return { ok: false, reason: 'unknown_product' };
      if (!said(p.qty)) return { ok: false, reason: 'invented_number' };
      return { ok: true, proposal: p };
    case 'update_qty':
      if (!g.productIds.has(p.productId)) return { ok: false, reason: 'unknown_product' };
      if (!said(p.qty)) return { ok: false, reason: 'invented_number' };
      return { ok: true, proposal: p };
    case 'remove_item':
      return g.productIds.has(p.productId) ? { ok: true, proposal: p } : { ok: false, reason: 'unknown_product' };
    case 'apply_discount':
      if (p.amount === null && p.percent === null) return { ok: false, reason: 'bad_value' };
      if (!said(p.amount) || !said(p.percent)) return { ok: false, reason: 'invented_number' };
      return { ok: true, proposal: p };
    case 'report_query':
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
export function toCommand(p: Proposal, text: string, products: ProductCandidate[], customers: CustomerCandidate[], source: CommandSource, confidence?: number, lang: Lang = 'en'): VoiceCommand | null {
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
    case 'choose': {
      // The words said, without numbers, units or command words: "bukhar ki goli". If the shopkeeper
      // answers "pehla, hamesha", these words become this shop's name for the product chosen.
      const lex = getLexicon(lang);
      const name = foldNumbers(tokenize(normalize(text)), lex)
        .filter((t) => t.type === 'word' && !lex.keywordWords.has(t.text))
        .map((t) => t.text)
        .join(' ');
      const [first, ...rest] = p.productIds;
      return {
        ...base,
        intent: 'ADD_ITEM',
        items: [{ ...item({ productId: first, qty: p.qty, unit: p.unit, price: null, priceKind: null }), name, match: { productId: first, score: LLM_PICK_SCORE, alternatives: rest } }],
      };
    }
    case 'update_qty':
      return { ...base, intent: 'UPDATE_QUANTITY', target: item({ productId: p.productId, qty: p.qty, unit: p.unit, price: null, priceKind: null }) };
    case 'remove_item':
      return { ...base, intent: 'REMOVE_ITEM', target: item({ productId: p.productId, qty: null, unit: null, price: null, priceKind: null }) };
    case 'apply_discount':
      return {
        ...base,
        intent: 'APPLY_DISCOUNT',
        ...(p.percent !== null ? { percent: p.percent } : { amountPaise: rupeesToPaise(p.amount!) }),
      };
    case 'report_query':
      return { ...base, intent: 'REPORT_QUERY', metric: p.metric, period: p.period };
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
{"action":"add_items","items":[{"productId":"<id from PRODUCTS>","qty":<number said, or null>,"unit":"kg|g|l|ml|piece|packet|dozen|metre|strip|pair" or null,"price":<rupees said, or null>,"priceKind":"rate"|"total"|null}]}
{"action":"choose","productIds":["<id>","<id>"],"qty":<number said, or null>,"unit":"kg|g|l|ml|piece|packet|dozen|metre|strip|pair" or null}   (the shopkeeper asks for a need, a symptom or a use that 2 to 4 PRODUCTS fit, without saying which: the app asks which one)
{"action":"update_qty","productId":"<id from CURRENT BILL/PRODUCTS>","qty":<number said>,"unit":"kg|g|l|ml|piece|packet|dozen|metre|strip|pair" or null}
{"action":"remove_item","productId":"<id from CURRENT BILL/PRODUCTS>"}
{"action":"apply_discount","amount":<rupees said or null>,"percent":<percent said or null>}
{"action":"report_query","metric":"sales|cash|upi|credit|repayments|outstanding|bills","period":"today|yesterday|week|month"}
{"action":"check_balance","customerId":"<id from CUSTOMERS>"}
{"action":"record_payment","customerId":"<id from CUSTOMERS>","amount":<rupees said>}
{"action":"credit_bill","customerId":"<id from CUSTOMERS>"}   (put the current bill on the customer's account)
{"action":"create_product","name":"<product name>","sellPrice":<number or null>,"costPrice":<number or null>,"unit":"kg|g|l|ml|piece|packet|dozen|metre|strip|pair" or null,"stock":<number or null>}
{"action":"none"}
If the sentence asks for two or three things in order, reply {"action":"plan","steps":[<two or three of the objects above>]}. At most one step may be record_payment or credit_bill, and it must be last.
The shopkeeper may describe a product by its use instead of its name ("kapde dhone wala" = detergent): pick the PRODUCTS entry that fits. If several fit equally ("bukhar ki goli" and three fever tablets), use "choose" with those ids, best first. Use "choose" only when the sentence asks for a product. Words like "same", "wahi", "that one" mean a product on the CURRENT BILL; "unka", "her", "his", "inke" mean the CUSTOMER BEING DISCUSSED.
Rules: use only ids from the lists. Never invent a number: every number must be said in the sentence (number words count), otherwise use null. If unsure, answer {"action":"none"}.`;

export interface Turn {
  heard: string;
  reply: string;
}

/** What the shopkeeper is looking at: the open bill and the customer last talked about. */
export interface TurnContext {
  bill: { productId: string; name: string; qty: number; unit: Unit }[];
  focusCustomer: CustomerCandidate | null;
}

export function buildMessages(text: string, products: ProductCandidate[], customers: CustomerCandidate[], history: Turn[], context?: TurnContext, hints: string[] = []): ChatMessage[] {
  const plist = products.length ? products.map((p) => `- id: ${p.id} | ${p.name}${p.kind ? ` (${p.kind})` : ''} | ${p.pricePaise === null ? 'no price yet' : `₹${p.pricePaise / 100}`} per ${p.unit}`).join('\n') : '(none)';
  const clist = customers.length ? customers.map((c) => `- id: ${c.id} | ${c.name}`).join('\n') : '(none)';
  const recent = history.slice(-6).map((t) => `Shopkeeper: ${t.heard}\nApp: ${t.reply}`).join('\n');
  const bill = context?.bill.length ? `CURRENT BILL:\n${context.bill.map((l) => `- ${l.productId} | ${l.name} | ${l.qty} ${l.unit}`).join('\n')}\n` : '';
  const focus = context?.focusCustomer ? `CUSTOMER BEING DISCUSSED: ${context.focusCustomer.id} | ${context.focusCustomer.name}\n` : '';
  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `PRODUCTS:\n${plist}\nCUSTOMERS:\n${clist}\n${bill}${focus}${recent ? `RECENT:\n${recent}\n` : ''}SENTENCE: ${text}${hints.length ? `\nMEANING OF SOME WORDS: ${hints.join(', ')}` : ''}` },
  ];
}

/** The bill lines and the customer in focus, for the prompt and for "wahi", "unka", "same again". */
export function turnContext(data: AppData, lastCustomerId: string | null): TurnContext {
  const bill = data.draft.items
    .filter((i) => i.productId)
    .map((i) => ({ productId: i.productId!, name: getProductDetails(data, i.productId!)?.name ?? i.name, qty: i.qtyMilli / 1000, unit: i.unit }));
  const c = lastCustomerId ? data.customers.find((x) => x.id === lastCustomerId) : undefined;
  return { bill, focusCustomer: c ? { id: c.id, name: c.name, balancePaise: balanceOf(data.ledger, c.id) } : null };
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
  /** Semantic product search (BGE-M3). Off: exact, fuzzy and learned matching only. */
  semantic?: SemanticIndex | null;
  /** Words describing a product's kind, added to its semantic text. */
  kindsOf?: (p: Product) => string[];
  /**
   * Let the model try before the parser asks which product / which customer.
   * Default off: with it on, the model can change the outcome of a turn the
   * parser understood, which breaks the "identical books with the model on or
   * off" guarantee (tests/assistant.test.ts). Measured in docs/ai/MODEL_EVALUATION.md.
   */
  consultOnQuestion?: boolean;
}

/** Short labels for the prompt (p1…, c1…) and the way back to the real ids. */
export function shortLabels(products: ProductCandidate[], customers: CustomerCandidate[], context: TurnContext) {
  const toShort = new Map<string, string>();
  const toReal = new Map<string, string>();
  const label = (id: string, prefix: 'p' | 'c') => {
    let l = toShort.get(id);
    if (!l) {
      l = `${prefix}${[...toShort.values()].filter((x) => x.startsWith(prefix)).length + 1}`;
      toShort.set(id, l);
      toReal.set(l, id);
    }
    return l;
  };
  const sp = products.map((p) => ({ ...p, id: label(p.id, 'p') }));
  const sc = customers.map((c) => ({ ...c, id: label(c.id, 'c') }));
  const ctx: TurnContext = {
    bill: context.bill.map((l) => ({ ...l, productId: label(l.productId, 'p') })),
    focusCustomer: context.focusCustomer ? { ...context.focusCustomer, id: label(context.focusCustomer.id, 'c') } : null,
  };
  const real = (v: unknown) => (typeof v === 'string' ? (toReal.get(v.trim().toLowerCase()) ?? v) : v);
  const back = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(back);
    if (typeof v !== 'object' || v === null) return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, k === 'productId' || k === 'customerId' ? real(x) : k === 'productIds' && Array.isArray(x) ? x.map(real) : back(x)]),
    );
  };
  return { products: sp, customers: sc, context: ctx, back };
}

/** Parser questions the model may answer instead: never a money confirmation. */
const QUESTIONS: string[] = ['choose_product', 'create_customer', 'confirm_customer'];

/** One turn of the assistant. See the state machine above. */
/** The longest a turn waits for the local AI before the parser's answer is used. */
export const LLM_TURN_LIMIT_MS = 10_000;

export async function assist(state: ExecState, text: string, opts: AssistOptions): Promise<ExecOutput & { via: Via; rejected?: Rejection | 'unavailable' }> {
  const now = opts.now ?? Date.now();
  const det = runText(state, text, { source: opts.source, confidence: opts.confidence, now });
  if (state.ctx.pending || !opts.llm) return { ...det, via: 'parser' };
  // The parser understood, or it would ask a question the model may be able to answer
  // from meaning or context ("which rice?" after "basmati", "who is unke?"). The model
  // gets one try; if its proposal fails validation, the parser's question stands.
  // Preserve the remaining items when the parser has already separated a multi-item order.
  if (det.ctx.pending?.kind === 'choose_product' && det.ctx.pending.queue.length) return { ...det, via: 'parser' };
  const parserAsks = opts.consultOnQuestion === true && !det.result.mutated && det.ctx.pending !== null && QUESTIONS.includes(det.ctx.pending.kind);
  // The parser matched a product but part of the sentence was left over ("tomato ketchup",
  // "white flour for cake"): the model may know the right product, or that there is none.
  // Always consulted: the parser's answer here is a question, never a change to the books.
  const parserDoubts = !det.result.mutated && det.ctx.pending?.kind === 'choose_product' && det.ctx.pending.doubt === true;
  if (det.result.intent !== 'UNKNOWN' && !parserAsks && !parserDoubts) return { ...det, via: 'parser' };
  // "Ramesh ne -100 diye": the parser refused a negative amount. The model never gets a second try at it.
  if (saysMinus(text, normalize(text))) return { ...det, via: 'parser' };
  // Words that are not numbers or keywords: what the retrieval tools search for.
  const words = tokenize(normalize(text));
  // "bukhar ki goli": English glosses of complaints widen the search ("fever tablet"); they never pick.
  const glosses = symptomGlosses(text);
  const query = glosses.length ? `${text} (${glosses.join(', ')})` : text;
  // A stalled model or search must not hold the counter: after LLM_TURN_LIMIT_MS from here (search and model
  // together) the parser's answer stands, whatever the provider does with its own timeout.
  // A spoken clarification is already available. Give a local model a short chance to resolve it.
  const budget = opts.source === 'voice' && (parserDoubts || parserAsks) ? 2_500 : LLM_TURN_LIMIT_MS;
  const ctl = new AbortController();
  opts.signal?.addEventListener('abort', () => ctl.abort());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctl.abort();
      reject(new Error('the local AI took too long'));
    }, budget);
  });
  limit.catch(() => undefined);
  let products: Awaited<ReturnType<typeof hybridSearchProducts>>;
  try {
    products = await Promise.race([hybridSearchProducts(state.data, query, [...words, ...glosses.flatMap((g) => g.split(' '))], { semantic: opts.semantic, kindsOf: opts.kindsOf, signal: ctl.signal }), limit]);
  } catch {
    clearTimeout(timer);
    return { ...det, via: 'basic', rejected: 'unavailable' };
  }
  const context = turnContext(state.data, state.ctx?.lastCustomerId ?? null);
  const found = findCustomer(state.data, words);
  // The customer being discussed is always offered, so "unke naam", "her account" can refer to them.
  const customers = context.focusCustomer && !found.some((c) => c.id === context.focusCustomer!.id) ? [...found, context.focusCustomer] : found;
  // The model sees short labels (p1, c1), not the shop's ids: a 4B model garbles long ids
  // ("prod_161dfb81-…") when copying them. Its answer is mapped back before validation.
  const short = shortLabels(products, customers, context);
  let raw: unknown;
  try {
    raw = short.back(await Promise.race([opts.llm.completeJson(buildMessages(text, short.products, short.customers, opts.history ?? [], short.context, glosses), budget, ctl.signal), limit]));
  } catch {
    clearTimeout(timer);
    return { ...det, via: 'basic', rejected: 'unavailable' };
  }
  clearTimeout(timer);
  const grounding: Grounding = {
    productIds: new Set(products.map((p) => p.id)),
    customerIds: new Set(customers.map((c) => c.id)),
    numbers: utteranceNumbers(text, state.data.settings.lang),
  };
  const v = validatePlan(raw, grounding);
  if (!v.ok) return { ...det, via: 'parser', rejected: v.reason };
  // "something for an upset stomach" answered with three products: one thing was asked for, so
  // the shopkeeper is asked which, instead of adding all three.
  const lex = getLexicon(state.data.settings.lang);
  const listed = /,/.test(text) || tokenize(normalize(text)).some((w) => lex.keywords.separator.includes(w));
  const steps: Proposal[] = v.steps.map((p) =>
    p.action === 'add_items' && !listed && p.items.length >= 2 && p.items.length <= 4 && p.items.every((i) => i.qty === null && i.price === null)
      ? { action: 'choose', productIds: p.items.map((i) => i.productId), qty: null, unit: null }
      : p,
  );
  // The quantity or amount the parser heard ("sava kilo", "50 ka") is kept: the model only chooses the product.
  const heard = det.ctx.pending?.kind === 'choose_product' ? det.ctx.pending.parsed : null;
  if (heard) {
    const [pick] = steps;
    if (steps.length !== 1) return { ...det, via: 'parser' };
    const qty = heard.qtyMilli === null ? null : heard.qtyMilli / 1000;
    if (pick.action === 'add_items' && pick.items.length === 1) {
      pick.items[0] = {
        ...pick.items[0], qty, unit: heard.unit,
        price: heard.pricePaise === null ? null : heard.pricePaise / 100,
        priceKind: heard.priceKind,
      };
    } else if (pick.action === 'choose' && heard.pricePaise === null) {
      pick.qty = qty;
      pick.unit = heard.unit;
    } else {
      return { ...det, via: 'parser' };
    }
  }
  const cmds = steps.map((p) => toCommand(p, text, products, customers, opts.source ?? 'text', opts.confidence, state.data.settings.lang));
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
