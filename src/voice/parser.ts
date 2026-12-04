import type {
  CommandSource,
  Customer,
  CustomerRef,
  Intent,
  Lang,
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
}

/** Product match thresholds. Below MIN the word is not treated as that product. */
export const MATCH_MIN = 0.6;
export const MATCH_CONFIDENT = 0.8;
const CUSTOMER_MIN = 0.75;
const AMBIGUITY_GAP = 0.08;

/** Particles that link a unit to a rate: "kilo ka 90", "kilo ki 90". */
const RATE_LINKERS = new Set(['ka', 'ki', 'ke', 'का', 'की', 'के', 'per', 'er', 'এর', 'కి', 'చొప్పున', 'க்கு', 'che', 'चे', 'ला']);
const PERCENT_WORDS = new Set(['percent', 'pratishat', 'प्रतिशत', 'परसेंट', 'శాతం', 'சதவீதம்', 'टक्के', 'শতাংশ']);
const NEUTRAL_REPLY_WORDS = new Set(['kar', 'do', 'karo', 'please', 'ji', 'ok', 'okay', 'save', 'bhai', 'हाँ', 'जी', 'दो', 'कर', 'करो', ',']);

/**
 * Product retrieval, in levels:
 *   L1 exact     — the words are a name the product has ("chawal", "चावल").
 *   L2 normalised — same phonetic key across scripts and spellings ("chaaval").
 *   L3 word      — one word of a product's name ("rice" in "Sona Masoori Rice").
 *   L3 fuzzy     — close phonetic match (mis-heard or mis-spelt).
 * Names the shop typed always win over generated regional names. When two or
 * more products fit equally well, all are returned so the assistant can ask
 * which one; a shared name never silently picks one product.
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
const indexCache = new WeakMap<Product[], ProductIndex>();

function push(map: Map<string, string[]>, key: string, id: string) {
  if (!key) return;
  const list = map.get(key);
  if (!list) map.set(key, [id]);
  else if (!list.includes(id)) list.push(id);
}

/** Build (or reuse) the lookup index for a product list. */
export function productIndex(products: Product[]): ProductIndex {
  const cached = indexCache.get(products);
  if (cached) return cached;
  const exact = new Map<string, string[]>();
  const phonetic = new Map<string, string[]>();
  const autoExact = new Map<string, string[]>();
  const autoPhonetic = new Map<string, string[]>();
  const words = new Map<string, string[]>();
  const candidates: FuzzyCandidate<string>[] = [];
  for (const p of products) {
    const own = [p.name, ...Object.values(p.names), ...p.aliases].filter((x): x is string => Boolean(x));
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
  indexCache.set(products, index);
  return index;
}

/** Match product words (possibly several) against the catalogue. */
export function matchProduct(words: string[], products: Product[]): ProductMatch & { matchedText: string } {
  const index = productIndex(products);
  let best: { id: string; score: number; text: string } | null = null;
  const scores = new Map<string, number>();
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
      if ((scores.get(r.value) ?? 0) < adjusted) scores.set(r.value, adjusted);
      if (!best || adjusted > best.score) best = { id: r.value, score: adjusted, text: gram.text };
    }
  }
  if (!best || best.score < MATCH_MIN) return { productId: null, score: best?.score ?? 0, alternatives: [], matchedText: '' };
  const top = best;
  // An exact name only competes with other exact names of the same length; a near match with anything close.
  const close = (s: number) => (top.score >= 1 ? top.score - s < 0.0005 : s >= MATCH_MIN && top.score - s <= AMBIGUITY_GAP);
  const alternatives = [...scores.entries()]
    .filter(([id, s]) => id !== top.id && close(s))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
  return { productId: top.id, score: Math.min(1, top.score), alternatives, matchedText: top.text };
}

function isStopWord(word: string, lex: Lexicon): boolean {
  return lex.keywordWords.has(word) || PERCENT_WORDS.has(word);
}

/** Parse one item segment ("daal 2 kilo 180", "tel 1 litre 140 rupaye"). */
function parseSegment(tokens: Token[], lex: Lexicon, products: Product[], segmentHasRateWord: boolean, segmentHasTotalWord: boolean): ParsedItem {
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

  const match = matchProduct(nameWords, products);
  return {
    raw: tokens.map((t) => t.text).join(' '),
    name: nameWords.join(' '),
    match: { productId: match.productId, score: match.score, alternatives: match.alternatives },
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

function parseItems(tokens: Token[], lex: Lexicon, products: Product[], normalized: string): ParsedItem[] {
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
    .map((seg) => parseSegment(seg, lex, products, rateWord, totalWord))
    .filter((it) => {
      const hasNumbers = it.qtyMilli !== null || it.pricePaise !== null;
      // A lone word that only loosely resembles a product is not an order.
      if (it.match.productId) return hasNumbers || it.match.score >= MATCH_CONFIDENT;
      return Boolean(it.name) && hasNumbers;
    });
}

/** Words that could be a person's name (not keywords, numbers, units, or products). */
function nameCandidateWords(tokens: Token[], lex: Lexicon, products: Product[]): string[] {
  const words: string[] = [];
  for (const t of tokens) {
    if (t.type !== 'word' || isStopWord(t.text, lex)) continue;
    const pm = matchProduct([t.text], products);
    if (pm.productId && pm.score >= 0.9) continue;
    words.push(t.text);
  }
  return words;
}

function titleCase(s: string): string {
  return s.replace(/(^|\s)(\p{Ll})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase());
}

export function resolveCustomer(tokens: Token[], lex: Lexicon, products: Product[], customers: Customer[]): CustomerRef | undefined {
  const words = nameCandidateWords(tokens, lex, products);
  if (!words.length) return undefined;
  const candidates: FuzzyCandidate<string>[] = customers.map((c) => ({ value: c.id, keys: [phoneticKey(c.name), ...c.name.split(' ').map(phoneticKey)] }));
  let best: { id: string; score: number; text: string } | null = null;
  for (const gram of ngrams(words, 2)) {
    const ranked = rankCandidates(gram.text, candidates);
    if (ranked[0] && (!best || ranked[0].score > best.score)) best = { id: ranked[0].value, score: ranked[0].score, text: gram.text };
  }
  if (best && best.score >= CUSTOMER_MIN) {
    const c = customers.find((x) => x.id === best!.id)!;
    return { name: c.name, customerId: c.id, score: best.score };
  }
  return { name: titleCase(words.slice(0, 3).join(' ')), customerId: null, score: best?.score ?? 0 };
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
  const normalized = normalize(raw);
  const words = tokenize(normalized);
  const tokens = foldNumbers(words, lex);
  const base = { raw, normalized, source: ctx.source ?? 'text', confidence: ctx.confidence } as const;
  const make = (intent: Intent, extra: Partial<VoiceCommand> = {}): VoiceCommand => ({ ...base, intent, ...extra });
  const has = (g: KeywordGroup) => findPhrase(normalized, lex.keywords[g]) !== null;
  const amountRupees = firstAmount(tokens);
  const amountPaise = amountRupees === null ? undefined : rupeesToPaise(amountRupees);

  if (!words.length) return make('UNKNOWN');
  if (isWholeReply(words, lex.keywords.confirm, lex)) return make('CONFIRM');
  if (isWholeReply(words, lex.keywords.cancel, lex)) return make('CANCEL');
  if (has('undo')) return make('UNDO');
  if (has('help')) return make('HELP');

  const customer = () => resolveCustomer(tokens, lex, ctx.products, ctx.customers);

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
  if (has('payment')) {
    const c = customer();
    if (c) return make('RECORD_PAYMENT', { customer: c, amountPaise });
  }
  if (has('credit')) return make('SAVE_CREDIT_BILL', { customer: customer() });
  if (has('cash')) return make('SAVE_CASH_BILL');
  if (has('clear')) return make('CLEAR_BILL');
  if (has('removeDiscount')) return make('REMOVE_DISCOUNT');

  const items = parseItems(tokens, lex, ctx.products, normalized);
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
