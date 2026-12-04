import { isCreateProduct, parseNewProduct } from '../assistant/productCreation';
import { activeLearned } from '../domain/learning';
import type {
  CommandSource,
  Customer,
  CustomerRef,
  Intent,
  Lang,
  LearnedItem,
  ParsedItem,
  PriceKind,
  Product,
  ProductMatch,
  Unit,
  VoiceCommand,
} from '../types';
import { rupeesToPaise } from '../utils/money';
import { getLexicon, type KeywordGroup, type Lexicon } from './languages';
import { ngrams, phoneticKey, rankCandidates, type FuzzyCandidate } from './matcher';
import { containsPhrase, findPhrase, normalize, stripPhrase, tokenize } from './normalizer';
import { foldNumbers, type Token } from './numbers';

export interface ParseContext {
  lang: Lang;
  products: Product[];
  customers: Customer[];
  source?: CommandSource;
  confidence?: number;
  /** Names, nicknames and units learned for this shop. */
  learned?: LearnedItem[];
  /** How many bills each product has been sold on; orders equal matches. */
  sales?: Map<string, number>;
}

/** Extra knowledge for matching: what this shop taught the assistant, and what it sells most. */
export interface MatchOptions {
  learned?: LearnedItem[];
  sales?: Map<string, number>;
}

/** Product match thresholds. Below MIN the word is not treated as that product. */
export const MATCH_MIN = 0.6;
export const MATCH_CONFIDENT = 0.8;
const CUSTOMER_MIN = 0.75;
/** Below CUSTOMER_MIN but at least this close: ask "Do you mean …?" instead of offering a new customer. */
export const CUSTOMER_SUGGEST = 0.65;
const AMBIGUITY_GAP = 0.08;

/** Particles that link a unit to a rate: "kilo ka 90", "kilo ki 90". */
const RATE_LINKERS = new Set(['ka', 'ki', 'ke', 'का', 'की', 'के', 'per', 'er', 'এর', 'కి', 'చొప్పున', 'க்கு', 'che', 'चे', 'ला']);
/** Paid by UPI (any app). Brand names are the same in every language. */
export const UPI_WORDS = ['upi', 'online', 'phonepe', 'phone pe', 'gpay', 'google pay', 'paytm', 'qr', 'यूपीआई', 'ऑनलाइन', 'యూపీఐ', 'யுபிஐ', 'ইউপিআই',
  // with case endings: Marathi -ने/-वर, Telugu -తో/-లో, Tamil -இல், Bengali -তে/-এ
  'यूपीआय', 'यूपीआयने', 'यूपीआयवर', 'यूपीआईसे', 'యూపీఐతో', 'యూపీఐలో', 'யுபிஐயில்', 'யுபிஐல', 'ইউপিআইতে', 'ইউপিআইয়ে'];
const PERCENT_WORDS = new Set(['percent', 'pratishat', 'प्रतिशत', 'परसेंट', 'శాతం', 'சதவீதம்', 'टक्के', 'শতাংশ']);
const NEUTRAL_REPLY_WORDS = new Set(['kar', 'do', 'karo', 'please', 'ji', 'ok', 'okay', 'save', 'bhai', 'wahi', 'vahi', 'that', 'one', 'हाँ', 'जी', 'दो', 'कर', 'करो', 'वही', ',']);

/**
 * Product retrieval, in levels:
 *   L1 exact     — the words are a name the product has ("chawal", "चावल").
 *   L2 normalised — same phonetic key across scripts and spellings ("chaaval").
 *   L3 word      — one word of a product's name ("rice" in "Sona Masoori Rice").
 *   L3 fuzzy     — close phonetic match (mis-heard or mis-spelt).
 * Names the shop typed always win over generated regional names; names the
 * shop taught the assistant ("small rice") count as names it typed. When two or
 * more products fit equally well, all are returned so the assistant can ask
 * which one (the one this shop sells most first); a shared name never silently
 * picks one product.
 */
export interface ProductIndex {
  exact: Map<string, string[]>;
  phonetic: Map<string, string[]>;
  words: Map<string, string[]>;
  candidates: FuzzyCandidate<string>[];
}

const WORD_SCORE = 0.85;
/** Fewest letters for a single name word to identify a product on its own. */
const WORD_MIN = 3;

const lower = (s: string) => s.normalize('NFC').toLowerCase().trim();
const indexCache = new WeakMap<Product[], WeakMap<LearnedItem[], ProductIndex>>();
const NO_LEARNED: LearnedItem[] = [];

function push(map: Map<string, string[]>, key: string, id: string) {
  if (!key) return;
  const list = map.get(key);
  if (!list) map.set(key, [id]);
  else if (!list.includes(id)) list.push(id);
}

/** Build (or reuse) the lookup index for a product list and what the shop taught. */
export function productIndex(products: Product[], learnedAll?: LearnedItem[]): ProductIndex {
  const learned = activeLearned(learnedAll);
  const learnedKey = learned.length ? learned : NO_LEARNED;
  let byLearned = indexCache.get(products);
  const cached = byLearned?.get(learnedKey);
  if (cached) return cached;
  const taught = new Map<string, string[]>();
  for (const l of learned) if (l.kind === 'product_name') taught.set(l.targetId, [...(taught.get(l.targetId) ?? []), l.phrase]);
  const exact = new Map<string, string[]>();
  const phonetic = new Map<string, string[]>();
  const autoExact = new Map<string, string[]>();
  const autoPhonetic = new Map<string, string[]>();
  const words = new Map<string, string[]>();
  const candidates: FuzzyCandidate<string>[] = [];
  for (const p of products) {
    const own = [p.name, ...Object.values(p.names), ...p.aliases, ...(taught.get(p.id) ?? [])].filter((x): x is string => Boolean(x));
    const auto = p.autoAliases ?? [];
    const keys = new Set<string>();
    for (const n of own) {
      push(exact, lower(n), p.id);
      const k = phoneticKey(n);
      push(phonetic, k, p.id);
      if (k) keys.add(k);
    }
    for (const n of auto) {
      push(autoExact, lower(n), p.id);
      const k = phoneticKey(n);
      push(autoPhonetic, k, p.id);
      if (k) keys.add(k);
    }
    for (const n of [p.name, ...Object.values(p.names)]) {
      if (!n) continue;
      const parts = lower(n).split(/[^\p{L}\p{M}\p{Nd}]+/u).filter(Boolean);
      if (parts.length < 2) continue;
      for (const w of parts) {
        const k = phoneticKey(w);
        if (k.length >= WORD_MIN) push(words, k, p.id);
      }
    }
    candidates.push({ value: p.id, keys: [...keys] });
  }
  // A generated name only counts where the shop has not used that name for a product itself.
  for (const [k, ids] of autoExact) if (!exact.has(k) && !phonetic.has(phoneticKey(k))) for (const id of ids) push(exact, k, id);
  for (const [k, ids] of autoPhonetic) if (!phonetic.has(k)) for (const id of ids) push(phonetic, k, id);
  const index = { exact, phonetic, words, candidates };
  if (!byLearned) indexCache.set(products, (byLearned = new WeakMap()));
  byLearned.set(learnedKey, index);
  return index;
}

/** Scores this close count as equal; equal matches are ordered by how often the shop sells each. */
const TIE = 0.0005;

/** Match product words (possibly several) against the catalogue. */
export function matchProduct(words: string[], products: Product[], opts: MatchOptions = {}): ProductMatch & { matchedText: string } {
  const index = productIndex(products, opts.learned);
  const scores = new Map<string, number>();
  const texts = new Map<string, string>();
  for (const gram of ngrams(words, 3)) {
    const n = gram.end - gram.start;
    const key = phoneticKey(gram.text);
    let ranked: { value: string; score: number }[];
    const hit = index.exact.get(lower(gram.text)) ?? (key ? index.phonetic.get(key) : undefined);
    if (hit) ranked = hit.map((value) => ({ value, score: 1 }));
    else {
      ranked = rankCandidates(gram.text, index.candidates);
      const byWord = n === 1 && key.length >= WORD_MIN ? index.words.get(key) : undefined;
      if (byWord) {
        const top = new Map(ranked.map((r) => [r.value, r.score]));
        for (const id of byWord) top.set(id, Math.max(top.get(id) ?? 0, WORD_SCORE));
        ranked = [...top].map(([value, score]) => ({ value, score }));
      }
    }
    for (const r of ranked) {
      // Prefer longer n-grams slightly when scores tie ("chai patti" over "chai").
      const adjusted = r.score + (n - 1) * 0.001;
      if ((scores.get(r.value) ?? 0) < adjusted) {
        scores.set(r.value, adjusted);
        texts.set(r.value, gram.text);
      }
    }
  }
  const sold = (id: string) => opts.sales?.get(id) ?? 0;
  // Best score first; equal scores by how often the shop sells the product (stable otherwise).
  const ranked = [...scores.entries()].sort((a, b) => (Math.abs(a[1] - b[1]) < TIE ? sold(b[0]) - sold(a[0]) : b[1] - a[1]));
  const head = ranked[0];
  if (!head || head[1] < MATCH_MIN) return { productId: null, score: head?.[1] ?? 0, alternatives: [], matchedText: '' };
  const topScore = Math.max(...ranked.filter(([, s]) => Math.abs(s - head[1]) < TIE).map(([, s]) => s));
  // An exact name only competes with other exact names of the same length; a near match with anything close.
  const close = (s: number) => (topScore >= 1 ? topScore - s < TIE : s >= MATCH_MIN && topScore - s <= AMBIGUITY_GAP);
  const alternatives = ranked.slice(1).filter(([, s]) => close(s)).map(([id]) => id);
  return { productId: head[0], score: Math.min(1, head[1]), alternatives, matchedText: texts.get(head[0]) ?? '' };
}

type Matcher = (words: string[]) => ReturnType<typeof matchProduct>;

function isStopWord(word: string, lex: Lexicon): boolean {
  return lex.keywordWords.has(word) || PERCENT_WORDS.has(word);
}

/** Parse one item segment ("daal 2 kilo 180", "tel 1 litre 140 rupaye"). */
function parseSegment(tokens: Token[], lex: Lexicon, match: Matcher, segmentHasRateWord: boolean, segmentHasTotalWord: boolean): ParsedItem {
  const nameWords: string[] = [];
  let qty: number | null = null;
  let unit: Unit | null = null;
  let price: number | null = null;
  let priceKind: PriceKind | null = null;
  let bareUnit: Unit | null = null;
  const leftovers: number[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    const prev = tokens[i - 1];
    if (t.type === 'word') {
      if (!isStopWord(t.text, lex)) nameWords.push(t.text);
      continue;
    }
    if (t.type === 'unit') {
      if (!bareUnit) bareUnit = t.unit;
      continue;
    }
    if (t.type !== 'num') continue;
    const value = t.value;
    // "rupaye 180" (from ₹180) or "rs 180"
    const priceBefore = prev?.type === 'cur';
    if (next?.type === 'unit' && !priceBefore) {
      if (qty === null) {
        qty = value;
        unit = next.unit;
        i++;
      } else {
        // A second "N unit" reads as "90 kilo" style rate only with a linker; treat as leftover.
        leftovers.push(value);
      }
      continue;
    }
    if (next?.type === 'cur' || priceBefore) {
      price = value;
      let j = priceBefore ? i + 1 : i + 2;
      if (tokens[j]?.type === 'per') {
        priceKind = 'rate';
        j++;
      }
      if (tokens[j]?.type === 'unit') {
        priceKind = 'rate';
        j++;
      }
      i = j - 1;
      continue;
    }
    if (next?.type === 'per') {
      price = value;
      priceKind = 'rate';
      i += tokens[i + 2]?.type === 'unit' ? 2 : 1;
      continue;
    }
    if (prev?.type === 'word' && RATE_LINKERS.has(prev.text) && tokens[i - 2]?.type === 'unit') {
      price = value;
      priceKind = 'rate';
      continue;
    }
    if (prev?.type === 'per' && tokens[i - 2]?.type === 'unit') {
      price = value;
      priceKind = 'rate';
      continue;
    }
    leftovers.push(value);
  }

  // "daal ka rate 100": with a rate word and no quantity, a lone number is the price.
  if (segmentHasRateWord && qty === null && price === null && leftovers.length === 1 && !bareUnit) {
    price = leftovers.pop()!;
    priceKind = 'rate';
  }
  for (const v of leftovers) {
    if (qty === null && price === null) qty = v;
    else if (price === null) price = v;
  }
  if (qty === null && bareUnit) qty = 1;
  if (unit === null && bareUnit) unit = bareUnit;
  if (price !== null && priceKind === null) {
    if (segmentHasRateWord) priceKind = 'rate';
    else if (segmentHasTotalWord) priceKind = 'total';
  }

  const m = match(nameWords);
  return {
    raw: tokens.map((t) => t.text).join(' '),
    name: nameWords.join(' '),
    match: { productId: m.productId, score: m.score, alternatives: m.alternatives },
    qtyMilli: qty === null ? null : Math.round(qty * 1000),
    unit,
    pricePaise: price === null ? null : rupeesToPaise(price),
    priceKind,
  };
}

/** Split an utterance into item segments by commas, "aur/and", and implicit boundaries. */
function splitSegments(tokens: Token[], lex: Lexicon): Token[][] {
  const separators = new Set(lex.keywords.separator);
  const segments: Token[][] = [];
  let current: Token[] = [];
  let hasName = false;
  let numCount = 0;
  const flush = () => {
    if (current.length) segments.push(current);
    current = [];
    hasName = false;
    numCount = 0;
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'sep' || (t.type === 'word' && separators.has(t.text))) {
      flush();
      continue;
    }
    const isName = t.type === 'word' && !isStopWord(t.text, lex);
    const prev = tokens[i - 1];
    if (isName && hasName && numCount > 0 && prev?.type !== 'word') flush();
    current.push(t);
    if (isName) hasName = true;
    if (t.type === 'num') numCount++;
  }
  flush();
  return segments;
}

function parseItems(tokens: Token[], lex: Lexicon, match: Matcher, normalized: string): ParsedItem[] {
  const rateWord = findPhrase(normalized, lex.keywords.rateWord) !== null;
  const totalWord = findPhrase(normalized, lex.keywords.totalWord) !== null;
  // A fragment with no product words ("…, kilo ka 90") belongs to the previous item.
  const merged: Token[][] = [];
  for (const seg of splitSegments(tokens, lex)) {
    const named = seg.some((t) => t.type === 'word' && !isStopWord(t.text, lex));
    if (!named && merged.length) merged[merged.length - 1] = [...merged[merged.length - 1], ...seg];
    else merged.push(seg);
  }
  return merged
    .map((seg) => parseSegment(seg, lex, match, rateWord, totalWord))
    .filter((it) => {
      const hasNumbers = it.qtyMilli !== null || it.pricePaise !== null;
      // A lone word that only loosely resembles a product is not an order.
      if (it.match.productId) return hasNumbers || it.match.score >= MATCH_CONFIDENT;
      return Boolean(it.name) && hasNumbers;
    });
}

/** Words that could be a person's name (not keywords, numbers, units, or products). */
function nameCandidateWords(tokens: Token[], lex: Lexicon, match: Matcher): string[] {
  const words: string[] = [];
  for (const t of tokens) {
    if (t.type !== 'word' || isStopWord(t.text, lex)) continue;
    const pm = match([t.text]);
    if (pm.productId && pm.score >= 0.9) continue;
    words.push(t.text);
  }
  return words;
}

function titleCase(s: string): string {
  return s.replace(/(^|\s)(\p{Ll})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase());
}

export function resolveCustomer(tokens: Token[], lex: Lexicon, match: Matcher, customers: Customer[], learned?: LearnedItem[]): CustomerRef | undefined {
  const words = nameCandidateWords(tokens, lex, match);
  if (!words.length) return undefined;
  const nicknames = new Map<string, string[]>();
  for (const l of activeLearned(learned)) if (l.kind === 'customer_nickname') nicknames.set(l.targetId, [...(nicknames.get(l.targetId) ?? []), phoneticKey(l.phrase)]);
  const candidates: FuzzyCandidate<string>[] = customers.map((c) => ({
    value: c.id,
    keys: [phoneticKey(c.name), ...c.name.split(' ').map(phoneticKey), ...(nicknames.get(c.id) ?? [])],
  }));
  let best: { id: string; score: number; text: string } | null = null;
  for (const gram of ngrams(words, 2)) {
    const ranked = rankCandidates(gram.text, candidates);
    if (ranked[0] && (!best || ranked[0].score > best.score)) best = { id: ranked[0].value, score: ranked[0].score, text: gram.text };
  }
  if (best && best.score >= CUSTOMER_MIN) {
    const c = customers.find((x) => x.id === best!.id)!;
    return { name: c.name, customerId: c.id, score: best.score };
  }
  const heard = best && best.score >= CUSTOMER_SUGGEST ? best.text : words.slice(0, 3).join(' ');
  return {
    name: titleCase(heard),
    customerId: null,
    score: best?.score ?? 0,
    ...(best && best.score >= CUSTOMER_SUGGEST ? { suggestedId: best.id } : {}),
  };
}

function firstAmount(tokens: Token[]): number | null {
  // Prefer a number adjacent to a currency word.
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'num' && (tokens[i + 1]?.type === 'cur' || tokens[i - 1]?.type === 'cur')) return t.value;
  }
  const n = tokens.find((t) => t.type === 'num');
  return n && n.type === 'num' ? n.value : null;
}

function isWholeReply(words: string[], phrases: string[], lex: Lexicon): boolean {
  let rest = words.join(' ');
  let matched = false;
  for (const p of phrases) {
    while (containsPhrase(rest, p)) {
      rest = stripPhrase(rest, p);
      matched = true;
    }
  }
  if (!matched) return false;
  return rest.split(' ').filter(Boolean).every((w) => NEUTRAL_REPLY_WORDS.has(w) || lex.keywords.filler.includes(w));
}

function extractPhone(normalized: string): string | undefined {
  const m = normalized.replace(/\s+/g, ' ').match(/(?:\+?91[\s-]?)?([6-9]\d{9})\b/);
  return m ? m[1] : undefined;
}

/**
 * Turn an utterance into a structured command. Pure and deterministic: the
 * same text with the same catalogue always yields the same command.
 */
export function parseCommand(raw: string, ctx: ParseContext): VoiceCommand {
  const lex = getLexicon(ctx.lang);
  // "haan, yaad rakho" / "basmati, always": the remember words are noted, then read as the rest of the reply.
  let normalized = normalize(raw);
  let remember = false;
  for (let p = findPhrase(normalized, lex.keywords.remember); p !== null; p = findPhrase(normalized, lex.keywords.remember)) {
    normalized = stripPhrase(normalized, p);
    remember = true;
  }
  const words = tokenize(normalized);
  const tokens = foldNumbers(words, lex);
  const base = { raw, normalized, source: ctx.source ?? 'text', confidence: ctx.confidence, ...(remember ? { remember: true } : {}) } as const;
  const match: Matcher = (w) => matchProduct(w, ctx.products, { learned: ctx.learned, sales: ctx.sales });
  const make = (intent: Intent, extra: Partial<VoiceCommand> = {}): VoiceCommand => ({ ...base, intent, ...extra });
  const has = (g: KeywordGroup) => findPhrase(normalized, lex.keywords[g]) !== null;
  const amountRupees = firstAmount(tokens);
  const amountPaise = amountRupees === null ? undefined : rupeesToPaise(amountRupees);

  if (!words.length) return make(remember ? 'CONFIRM' : 'UNKNOWN');
  if (isWholeReply(words, lex.keywords.confirm, lex)) return make('CONFIRM');
  if (isWholeReply(words, lex.keywords.cancel, lex)) return make('CANCEL');
  if (has('undo')) return make('UNDO');
  if (has('help')) return make('HELP');

  const customer = () => resolveCustomer(tokens, lex, match, ctx.customers, ctx.learned);

  const createPhrase = isCreateProduct(normalized);
  if (createPhrase) {
    const rest = foldNumbers(tokenize(stripPhrase(normalized, createPhrase)), lex);
    return make('CREATE_PRODUCT', { newProduct: parseNewProduct(rest, lex) });
  }

  if (has('createCustomer')) {
    const phrase = findPhrase(normalized, lex.keywords.createCustomer)!;
    const rest = stripPhrase(normalized, phrase);
    const restTokens = foldNumbers(tokenize(rest), lex).filter((t) => !(t.type === 'num' && String(t.value).length >= 10));
    const words2 = restTokens.filter((t) => t.type === 'word' && !isStopWord(t.text, lex)).map((t) => t.text);
    return make('CREATE_CUSTOMER', {
      customer: words2.length ? { name: titleCase(words2.join(' ')), customerId: null, score: 0 } : undefined,
      phone: extractPhone(normalized),
    });
  }
  if (has('reminder')) return make('GENERATE_REMINDER', { customer: customer() });
  if (has('balance')) return make('CHECK_BALANCE', { customer: customer() });
  if (has('summary')) return make('DAILY_SUMMARY');
  if (findPhrase(normalized, UPI_WORDS) && !has('credit')) {
    // "Ramesh ne UPI se 200 diye" is a payment; "UPI", "PhonePe se" alone pay the open bill.
    if (has('payment')) {
      const c = customer();
      if (c?.customerId) return make('RECORD_PAYMENT', { customer: c, amountPaise });
    }
    return make('SAVE_UPI_BILL');
  }
  if (has('payment')) {
    const c = customer();
    if (c) return make('RECORD_PAYMENT', { customer: c, amountPaise });
  }
  if (has('credit')) return make('SAVE_CREDIT_BILL', { customer: customer() });
  if (has('cash')) return make('SAVE_CASH_BILL');
  if (has('clear')) return make('CLEAR_BILL');
  if (has('removeDiscount')) return make('REMOVE_DISCOUNT');

  const items = parseItems(tokens, lex, match, normalized);
  const productItems = items.filter((i) => i.match.productId);

  if (has('discount') && !productItems.length) {
    const pctIdx = tokens.findIndex((t) => t.type === 'word' && PERCENT_WORDS.has(t.text));
    const pctTok = pctIdx > 0 ? tokens[pctIdx - 1] : undefined;
    if (pctTok?.type === 'num') return make('APPLY_DISCOUNT', { percent: pctTok.value });
    if (amountPaise !== undefined) return make('APPLY_DISCOUNT', { amountPaise });
  }
  if (has('remove')) {
    return make('REMOVE_ITEM', { target: productItems[0] ?? items[0] });
  }
  const isUpdate = has('update') || has('rateWord');
  if (isUpdate && productItems.length === 1) {
    const target = productItems[0];
    if (target.pricePaise !== null && (target.priceKind === 'rate' || has('rateWord')) && target.qtyMilli === null) {
      return make('UPDATE_PRICE', { target: { ...target, priceKind: 'rate' }, amountPaise: target.pricePaise });
    }
    if (target.pricePaise !== null && has('rateWord')) {
      return make('UPDATE_PRICE', { target: { ...target, priceKind: 'rate' }, amountPaise: target.pricePaise });
    }
    if (target.qtyMilli !== null) return make('UPDATE_QUANTITY', { target });
  }
  if (items.length) return make(items.length > 1 ? 'ADD_MULTIPLE_ITEMS' : 'ADD_ITEM', { items });
  // Only the total word ("total", "total kitna hua", "what is the total"), no number: the bill's total.
  if (has('totalWord') && amountPaise === undefined) return make('BILL_TOTAL');

  // Nothing recognisable. Keep any number so a pending question ("rate kya hai?") can use it.
  const priceKind: PriceKind | undefined = has('totalWord')
    ? 'total'
    : tokens.some((t) => t.type === 'per' || t.type === 'unit') || has('rateWord')
      ? 'rate'
      : undefined;
  return make('UNKNOWN', { amountPaise, priceKind });
}

/** Ordinal/choice replies: "pehla", "doosra", "first", "1". Returns a zero-based index. */
export function parseChoiceIndex(normalized: string): number | null {
  const choices = [
    ['pehla', 'pehle', 'pahla', 'first', '1', 'ek', 'पहला', 'మొదటి', 'మొదటిది', 'முதல்', 'முதலாவது', 'पहिला', 'প্রথম', 'প্রথমটা', 'modati'],
    ['doosra', 'dusra', 'second', '2', 'दूसरा', 'రెండవ', 'రెండోది', 'இரண்டாவது', 'दुसरा', 'দ্বিতীয়', 'দ্বিতীয়টা', 'rendava'],
    ['teesra', 'tisra', 'third', '3', 'तीसरा', 'మూడవ', 'మూడోది', 'மூன்றாவது', 'तिसरा', 'তৃতীয়', 'moodava'],
    ['chautha', 'chotha', 'fourth', '4', 'चौथा', 'నాలుగవ', 'నాలుగోది', 'நான்காவது', 'चौथा', 'চতুর্থ', 'nalugava'],
  ];
  const w = ` ${normalized} `;
  for (let i = 0; i < choices.length; i++) if (choices[i].some((x) => w.includes(` ${x} `))) return i;
  return null;
}
