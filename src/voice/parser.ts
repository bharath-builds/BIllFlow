import { isCreateProduct, parseNewProduct } from '../assistant/productCreation';
import { productKinds } from '../domain/aliases';
import { isUseVerb, matchUses, productUses, type UseStems } from '../domain/uses';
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
import { COUNT_ONLY_UNITS } from './languages/shared';
import { glueNumberedNames, gluedName } from './numberedNames';
import { isVariantToken, markSizes, variantLabel, variantWords } from './variants';
import { keySimilarity, nativeNameSpellings, nativeStem, ngrams, phoneticKey, rankCandidates, type FuzzyCandidate } from './matcher';
import { containsPhrase, findPhrase, normalize, stripPhrase, tokenize } from './normalizer';
import { lookupUnit, foldNumbers, type Token } from './numbers';
import { countDo, shareAmount } from './quantityShapes';
import { ME_WORDS, DEMONSTRATIVES, LAST, MORE, NEGATION, POINTED, PRONOUNS, references, SAME } from './references';
import { detectReport, detectSplit, HALF_WORDS } from './finaleParse';
import { displayName, nameFromReply, newCustomerRequest, notNewCustomer } from './languages/newCustomer';
import { asksReceipt, asksStopListening, detectLanguageSwitch, detectScreen } from './languages/navigation';
import { asksAvailable, asksPrice, asksReadBill, saysHowMuch, asksStock, generalInsight } from './languages/insights';
import { CONTINUE, EXPLAIN, GREETING, isRefund, isWhole, LAST_BILL, PAUSE, REPEAT, saysAny, saysMinus, THANKS, unsupportedKind } from './languages/conversation';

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
  /** Clothing and other shops: sizes and colours said with an item ("shirt XL", "neeli saree") are kept on the line. */
  variants?: boolean;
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
/** Customers scoring this close to the best match are equally likely: ask which one. */
const SAME_NAME_GAP = 0.02;
const AMBIGUITY_GAP = 0.08;

/** Particles that link a unit to a rate: "kilo ka 90", "kilo ki 90". */
/** "50 ka", "20 ki", "100 ke", Marathi "50 चा/ची/चे": joins an amount to what it buys. */
const AMOUNT_LINKERS = new Set(['ka', 'ki', 'ke', 'का', 'की', 'के', 'cha', 'chi', 'che', 'चा', 'ची', 'चे']);
/** "ki", "ku", "కి", "కు" are also per-words (Telugu "కిలోకి 50"); before a name, not a unit, they join an amount to it. */
const LINKER_PER = new Set(['ki', 'ku', 'కి', 'కు']);
/** "50 ka", "50 rupaye ki", "50 రూపాయల కు": the word after a number that makes it money's worth. */
function isAmountLinker(tok: Token | undefined): boolean {
  return !!tok && ((tok.type === 'word' && AMOUNT_LINKERS.has(tok.text)) || (tok.type === 'per' && LINKER_PER.has(tok.text)));
}
/** English "rice for 100": the number after "for" is what it costs. */
const FOR_WORDS = new Set(['for', 'worth']);
const RATE_LINKERS = new Set(['ka', 'ki', 'ke', 'का', 'की', 'के', 'per', 'er', 'এর', 'కి', 'చొప్పున', 'க்கு', 'che', 'चे', 'ला']);
/** Paid by UPI (any app). Brand names are the same in every language. */
export const UPI_WORDS = ['upi', 'online', 'phonepe', 'phone pe', 'gpay', 'google pay', 'paytm', 'qr', 'यूपीआई', 'ऑनलाइन', 'యూపీఐ', 'யுபிஐ', 'ইউপিআই',
  // with case endings: Marathi -ने/-वर, Telugu -తో/-లో, Tamil -இல், Bengali -তে/-এ
  'यूपीआय', 'यूपीआयने', 'यूपीआयवर', 'यूपीआईसे', 'యూపీఐతో', 'యూపీఐలో', 'யுபிஐயில்', 'யுபிஐல', 'ইউপিআইতে', 'ইউপিআইয়ে',
  // App names and "scanned", in each script.
  'scan', 'scanned', 'scan kiya', 'scan kar liya', 'g pay', 'pe pe', 'bhim', 'स्कैन', 'फोनपे', 'फ़ोनपे', 'फोन पे', 'फ़ोन पे', 'गूगल पे', 'जीपे', 'पेटीएम', 'भीम',
  'ఫోన్ పే', 'ఫోన్పే', 'గూగుల్ పే', 'జీపే', 'ఆన్లైన్', 'స్కాన్', 'పేటీఎం', 'போன் பே', 'கூகுள் பே', 'ஸ்கேன்', 'ফোন পে', 'গুগল পে', 'স্ক্যান', 'পেটিএম',
  'ஜிபே', 'ஜி பே', 'போன்பே', 'பேடிஎம்', 'ஆன்லைன்', 'जी पे', 'गुगल पे', 'गूगलपे', 'फोन पे ने', 'जीपे', 'పేటీఎం', 'జీ పే', 'জিপে', 'জি পে', 'ফোনপে', 'গুগলপে', 'অনলাইন', 'paytm kiya', 'gpay kiya'];
const PERCENT_WORDS = new Set(['percent', 'pratishat', 'प्रतिशत', 'परसेंट', 'శాతం', 'சதவீதம்', 'टक्के', 'শতাংশ']);
/** "same" words that are also ordinary English ("is that ok", "how much is it"). */
const WEAK_SAME = new Set(['that', 'it', 'this']);
/** Words that make a weak "that"/"it" mean "one more of it". */
const ADD_WORDS = new Set(['add', 'give', 'another', 'more', 'jodo', 'jod', 'de', 'do', 'dena', 'dedo', 'daalo', 'dalo', 'జోడించు', 'ఇవ్వండి', 'ఇవ్వు', 'కలుపు']);
const NEUTRAL_REPLY_WORDS = new Set(['kar', 'do', 'karo', 'please', 'ji', 'ok', 'okay', 'save', 'bhai', 'wahi', 'vahi', 'that', 'one', 'हाँ', 'जी', 'दो', 'कर', 'करो', 'वही', ',',
  // "nahi chahiye", "bas itna hi chahiye": "want" adds nothing to a short reply (kept out of the phrases so "noodles chahiye" still finds noodles).
  'chahiye', 'chaiye', 'चाहिए', 'andi', 'అండి', 'thanks', 'thank you']);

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
  /** Sound keys of every word in each product's names, aliases and kind: what else in a sentence points to it. */
  vocab: Map<string, Set<string>>;
  /** What each product is for, as word stems ("துணி துவை…"): read only when no name settles it. */
  uses: { id: string; stems: UseStems }[];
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
  const vocab = new Map<string, Set<string>>();
  for (const p of products) {
    const own = [p.name, ...Object.values(p.names), ...p.aliases, ...(taught.get(p.id) ?? [])].filter((x): x is string => Boolean(x));
    const auto = p.autoAliases ?? [];
    const keys = new Set<string>();
    for (const n of own) {
      push(exact, lower(n), p.id);
      // "Dolo 650": the number is part of the name; the parser glues it to "dolo650" before reading quantities.
      const glued = gluedName(n);
      if (glued) push(exact, glued, p.id);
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
    vocab.set(
      p.id,
      new Set(
        [...own, ...auto, ...productKinds(p)]
          .flatMap((n) => lower(n).split(/[^\p{L}\p{M}\p{Nd}]+/u))
          .filter((w) => w && !GENERIC.has(w))
          .map(phoneticKey)
          .filter((k) => k.length >= WORD_MIN),
      ),
    );
  }
  // A generated name only counts where the shop has not used that name for a product itself.
  for (const [k, ids] of autoExact) if (!exact.has(k) && !phonetic.has(phoneticKey(k))) for (const id of ids) push(exact, k, id);
  for (const [k, ids] of autoPhonetic) if (!phonetic.has(k)) for (const id of ids) push(phonetic, k, id);
  const uses = products.flatMap((p) => productUses(p).map((stems) => ({ id: p.id, stems })));
  const index = { exact, phonetic, words, candidates, vocab, uses };
  if (!byLearned) indexCache.set(products, (byLearned = new WeakMap()));
  byLearned.set(learnedKey, index);
  return index;
}

/** English plural to singular ("lemons", "potatoes", "batteries"); null when not a plural. */
function singular(text: string): string | null {
  if (!/^[a-z][a-z ]*[a-z]$/.test(text) || !text.endsWith('s') || text.endsWith('ss')) return null;
  if (text.endsWith('ies')) return `${text.slice(0, -3)}y`;
  if (/(oes|xes|ches|shes|sses)$/.test(text)) return text.slice(0, -2);
  return text.slice(0, -1);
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
    const one = singular(lower(gram.text));
    const stem = n === 1 ? nativeStem(gram.text) : null;
    const hit = index.exact.get(lower(gram.text)) ?? (key ? index.phonetic.get(key) : undefined) ?? (one ? index.exact.get(one) : undefined) ?? (stem ? index.exact.get(stem) : undefined);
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
  const byUse = usedFor(words, index.uses, ranked, texts);
  if (byUse) return byUse;
  if (!head || head[1] < MATCH_MIN) return { productId: null, score: head?.[1] ?? 0, alternatives: [], matchedText: '' };
  const topScore = Math.max(...ranked.filter(([, s]) => Math.abs(s - head[1]) < TIE).map(([, s]) => s));
  // An exact name only competes with other exact names of the same length; a near match with anything close.
  const close = (s: number) => (topScore >= 1 ? topScore - s < TIE : s >= MATCH_MIN && topScore - s <= AMBIGUITY_GAP);
  const alternatives = ranked.slice(1).filter(([, s]) => close(s)).map(([id]) => id);
  // Several products fit equally ("tel": three oils). If the sentence's other words point to exactly
  // one of them ("fortune tel", "pakode wala aata" → besan), that one is meant.
  if (alternatives.length) {
    const tied = [head[0], ...alternatives];
    const support = tied.map((id) => {
      const used = new Set((texts.get(id) ?? '').split(' '));
      const v = index.vocab.get(id);
      return words.filter((w) => !used.has(w) && !GENERIC.has(w)).map(phoneticKey).filter((k) => k.length >= WORD_MIN && v && (v.has(k) || (k.length >= 6 && [...v].some((x) => x.length >= 6 && keySimilarity(k, x) >= 0.85)))).length;
    });
    const best = Math.max(...support);
    if (best > 0 && support.filter((x) => x === best).length === 1) {
      const id = tied[support.indexOf(best)];
      return { productId: id, score: Math.min(1, scores.get(id)!), alternatives: [], matchedText: texts.get(id) ?? '' };
    }
    // "बासमती तांदूळ": one was named, the others only share the broad word ("rice").
    const named = tied.filter((id) => !isBroadText(texts.get(id) ?? ''));
    if (topScore >= 1 && named.length === 1) return { productId: named[0], score: 1, alternatives: [], matchedText: texts.get(named[0]) ?? '' };
  }
  return { productId: head[0], score: Math.min(1, head[1]), alternatives, matchedText: texts.get(head[0]) ?? '' };
}

const isBroadText = (text: string) => text.split(' ').every((w) => GENERIC.has(w) || BROAD.has(w));

const USE_SCORE = 0.95;
/**
 * "भांडी धुवायचा साबण": found by what it is for. A product's own name always wins
 * ("दात घासायचा ब्रश" is a brush); only a broad word ("साबण") or a near miss gives way. Words left
 * over ("কাপড় কাচার বালতি", a bucket) stay out of the matched text, so they still cast doubt.
 */
function usedFor(words: string[], uses: ProductIndex['uses'], ranked: [string, number][], texts: Map<string, string>): ReturnType<typeof matchProduct> | null {
  const hits = matchUses(words, uses);
  if (!hits) return null;
  const top = ranked[0]?.[1] ?? 0;
  // A name heard inside a longer description is part of it: "பல் துலக்க" is brushing teeth, though "பல்" sounds like milk.
  const partOfUse = (text: string) => {
    const t = text.split(' ');
    return t.length < hits.words.size && t.every((w) => hits.words.has(w));
  };
  const named = top >= 1 ? ranked.filter(([id, s]) => s >= 1 && !isBroadText(texts.get(id) ?? '') && !partOfUse(texts.get(id) ?? '')).map(([id]) => id) : [];
  if (named.length === 1) return { productId: named[0], score: 1, alternatives: [], matchedText: texts.get(named[0]) ?? '' };
  if (named.length && !(hits.ids.length === 1 && named.includes(hits.ids[0]))) return null;
  const known = words.filter((w) => hits.words.has(w) || isUseVerb(w) || GENERIC.has(w) || BROAD.has(w));
  return { productId: hits.ids[0], score: USE_SCORE, alternatives: hits.ids.slice(1), matchedText: known.join(' ') };
}

type Matcher = (words: string[]) => ReturnType<typeof matchProduct>;

/**
 * Words that describe size or quality, not which product: left over after a
 * match, they are no reason to doubt it ("bada Surf", "fresh paneer").
 */
const QUALIFIERS = new Set([
  'bada', 'badi', 'bade', 'chhota', 'chhoti', 'chhote', 'chota', 'choti', 'achha', 'accha', 'acha', 'achchha', 'fresh', 'naya', 'nayi', 'wala', 'wali', 'vala', 'vali',
  'बड़ा', 'बड़ी', 'छोटा', 'छोटी', 'अच्छा', 'ताज़ा', 'नया', 'वाली',
  'big', 'small', 'large', 'medium', 'good', 'new', 'best', 'normal', 'regular', 'one', 'some', 'a', 'an', 'more', 'another', 'also',
  'soft', 'hard', 'ladies', 'gents', 'kids', 'baby', 'family', 'mini', 'jumbo',
  'పెద్ద', 'చిన్న', 'మంచి', 'பெரிய', 'சின்ன', 'நல்ல', 'मोठा', 'मोठी', 'लहान', 'चांगला', 'बड़', 'বড়', 'ছোট', 'ভালো',
]);

/**
 * Words that ask, address the shopkeeper, or name a pack or a broad kind of
 * goods. Next to a product name they do not change which product is meant
 * ("bhaiya ek lux sabun", "do packet maggi chahiye", "red label chai").
 */
const GENERIC = new Set([
  // asking and addressing
  'bhaiya', 'bhaiyya', 'bhai', 'bhayya', 'anna', 'akka', 'dada', 'didi', 'mama', 'uncle', 'aunty', 'sir', 'madam', 'boss',
  'mujhe', 'muje', 'humko', 'hume', 'chahiye', 'chaiye', 'chahie', 'do', 'dijiye', 'dedo', 'lao', 'milega', 'hai', 'kya',
  'naaku', 'naku', 'kavali', 'kaavali', 'ivvandi', 'ivvu', 'kosam', 'enakku', 'venum', 'vendum', 'kudunga', 'kodunga', 'kudu',
  'mala', 'pahije', 'dya', 'dyaa', 'amar', 'amake', 'din', 'dao', 'den', 'jonno', 'sathi', 'saathi',
  'want', 'need', 'get', 'me', 'i', 'we', 'us', 'my', 'can', 'you', 'pls', 'lagbe', 'lagbo',
  // "add it", "put it on", "for them", "then": the action and its target, not the product
  'jodo', 'jod', 'jodiye', 'jodna', 'daalo', 'dalo', 'daal do', 'likho', 'likh', 'unke', 'unka', 'unki', 'inke', 'inka', 'inki', 'baad',
  'जोड़ो', 'जोड़', 'डालो', 'लिखो', 'उनके', 'उनका', 'इनके', 'इनका', 'बाद', 'वేయండి', 'వేయండి', 'వేయి', 'కలపండి', 'రాయండి', 'తర్వాత', 'ఆయనకి', 'ఆమెకి',
  'சேருங்க', 'சேர்', 'சேர்த்து', 'போடுங்க', 'எழுதுங்க', 'அப்புறம்', 'அவங்களுக்கு', 'जोडा', 'लिहा', 'नंतर', 'त्यांच्यासाठी', 'যোগ', 'লিখুন', 'তারপর', 'ওনার',
  'inko', 'inkoka', 'inkokati', 'ఇంకో', 'ఇంకొక', 'ఇంకొకటి',
  // joining words a recogniser may leave in romanised speech
  'aur', 'and', 'ani', 'aani', 'mariyu', 'kuda', 'kooda', 'um', 'ar', 'aar', 'aaro', 'phir', 'then',
  'भैया', 'भइया', 'भाई', 'मुझे', 'चाहिए', 'दीजिए', 'दो', 'అన్నా', 'అన్న', 'నాకు', 'కావాలి', 'ఇవ్వండి', 'ఇవ్వు', 'కోసం',
  'அண்ணா', 'எனக்கு', 'வேணும்', 'வேண்டும்', 'குடுங்க', 'கொடுங்க', 'दादा', 'मला', 'पाहिजे', 'द्या', 'साठी', 'দাদা', 'আমার', 'আমাকে', 'চাই', 'দিন', 'দাও', 'জন্য',
  // packs and containers
  'packet', 'packets', 'pack', 'paket', 'pouch', 'bottle', 'bottles', 'botal', 'sachet', 'sachets', 'bar', 'bars', 'tube', 'box', 'dabba', 'tin', 'jar', 'piece', 'pieces',
  'पैकेट', 'बोतल', 'डिब्बा', 'ప్యాకెట్', 'ప్యాకెట్లు', 'బాటిల్', 'డబ్బా', 'பாக்கெட்', 'பாட்டில்', 'டப்பா', 'पाकीट', 'बाटली', 'ডাব্বা', 'প্যাকেট', 'বোতল',
  // broad kinds of goods
  'sabun', 'saabun', 'soap', 'tel', 'oil', 'tea', 'chaipatti', 'drink', 'cold', 'cool', 'water', 'paani', 'brand', 'company',
  'rice', 'chawal', 'chaawal', 'chaval', 'biyyam', 'arisi', 'tandul', 'चावल', 'బియ్యం', 'அரிசி', 'तांदूळ', 'চাল',
  'साबुन', 'तेल', 'चाय', 'సబ్బు', 'నూనె', 'టీ', 'சோப்பு', 'எண்ணெய்', 'டீ', 'साबण', 'चहा', 'সাবান', 'তেল', 'চা',
  // forms and vague nouns: "washing powder wala", "something for the toilet"
  'powder', 'liquid', 'लिक्विड', 'లిక్విడ్', 'லிக்விட்', 'লিকুইড', 'tikiya', 'stick', 'sticks', 'coil', 'refill', 'machine', 'cheez', 'cheezein', 'saaman', 'samaan',
  'stuff', 'thing', 'things', 'something', 'one', 'wala', 'wali', 'vala', 'vali', 'ka', 'ke', 'ki', 'for', 'to', 'the', 'a', 'some',
  'pe', 'par', 'mein', 'me', 'se', 'ko', 'tv', 'पे', 'पर', 'में', 'से', 'को', 'with', 'on', 'in', 'of', 'when', 'up', 'out',
  'चीज़', 'चीज', 'सामान', 'वाला', 'वाली', 'का', 'के', 'की', 'పొడి', 'వస్తువు', 'ఏదైనా', 'కి', 'కు',
  // "bukhar ki dawai", "khansi ka syrup", "జ్వరం మందు": the word for medicine, not which one
  'dawai', 'dawa', 'dava', 'davai', 'medicine', 'syrup', 'tonic', 'cream', 'दवा', 'दवाई', 'सिरप', 'क्रीम', 'mandu', 'మందు', 'మాత్ర', 'సిరప్',
  'மருந்து', 'சிரப்', 'औषध', 'ওষুধ', 'সিরাপ', 'kapde', 'कपड़े',
]);

/** Words that name a broad kind of goods; matched on their own, they do not settle which product. */
const BROAD = new Set([
  'sabun', 'saabun', 'soap', 'tel', 'oil', 'aata', 'atta', 'flour', 'powder', 'paste', 'masala', 'liquid',
  'साबुन', 'तेल', 'आटा', 'पाउडर', 'पेस्ट', 'मसाला', 'సబ్బు', 'నూనె', 'పిండి', 'పొడి', 'పేస్ట్', 'மாவு', 'சோப்பு', 'எண்ணெய்', 'பவுடர்', 'பேஸ்ட்', 'பொடி',
  'साबण', 'पीठ', 'पावडर', 'সাবান', 'তেল', 'আটা', 'গুঁড়ো', 'পাউডার', 'পেস্ট',
]);

/** Everyday words that are never a misheard command. */
export const ORDINARY_WORDS: ReadonlySet<string> = new Set([...GENERIC, ...BROAD, ...QUALIFIERS]);

/**
 * Verb forms that describe what a product is for, never which product:
 * Hindi "karne", "jalane", "dhone", "करने"; Telugu participles "ఉతికే", "తోమే",
 * "వెలిగించే", "రాకుండా".
 */
const USE_WORD = /^(?:[a-z]{3,}ne|[\p{L}\p{M}]+ने|[\p{L}\p{M}]+\u0C47|[\p{L}\p{M}]+ండా|[\p{L}\p{M}]+ండి)$/u;

/** Remove from each item's extra words those that are generic, or part of the matched product's own names or kind. */
function withoutOwnWords(items: ParsedItem[], products: Product[]): ParsedItem[] {
  if (!items.some((i) => i.match.extra)) return items;
  return items.map((i) => {
    const p = i.match.extra && products.find((x) => x.id === i.match.productId);
    if (!p) return i;
    const vocab = [p.name, ...Object.values(p.names), ...p.aliases, ...(p.autoAliases ?? []), ...productKinds(p)]
      .filter((x): x is string => Boolean(x))
      .flatMap((n) => lower(n).split(/[^\p{L}\p{M}\p{Nd}]+/u))
      .map(phoneticKey)
      .filter((k) => k.length >= 3);
    const own = (w: string) => {
      const k = phoneticKey(w);
      return k.length >= 3 && vocab.some((v) => keySimilarity(k, v) >= 0.85);
    };
    const extra = i.match.extra!.filter((w) => !GENERIC.has(w) && !USE_WORD.test(w) && !isUseVerb(w) && !own(w));
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped on purpose
    const { extra: _drop, ...rest } = i.match;
    return { ...i, match: extra.length ? { ...rest, extra } : rest };
  });
}

/**
 * Name words that cast doubt on the match (fillers are already gone).
 * After an exact name, only the word right after it does: "tomato ketchup" is
 * another product, while "pooja ke liye agarbatti" is still agarbatti. After a
 * near match (fuzzy, or one word of a name), any word left over does.
 */
function extraWords(nameWords: string[], matchedText: string, score: number): string[] {
  const gram = matchedText.split(' ');
  // A broad word ("sabun", "aata", "powder") names a kind, not a product: with a description
  // around it ("bartan dhone wala sabun", "pakode wala aata") the match is only a guess.
  if (score >= 1 && !(gram.length === 1 && BROAD.has(gram[0]))) {
    const at = nameWords.findIndex((_, i) => gram.every((g, j) => nameWords[i + j] === g));
    const next = at < 0 ? undefined : nameWords[at + gram.length];
    return next && !QUALIFIERS.has(next) ? [next] : [];
  }
  const used = new Set(gram);
  return nameWords.filter((w) => !used.has(w) && !QUALIFIERS.has(w));
}

/** Forms of address ("dada", "bhaiya", "anna"): never a product ("dada" is not আদা, ginger). */
const ADDRESS = new Set(['dada', 'didi', 'bhaiya', 'bhaiyya', 'bhaiyaa', 'bhayya', 'anna', 'akka', 'sir', 'madam', 'boss', 'uncle', 'aunty', 'bhabhi',
  'দাদা', 'দিদি', 'भैया', 'भइया', 'दीदी', 'दादा', 'అన్నా', 'అన్న', 'అక్క', 'அண்ணா', 'அக்கா', 'ताई', 'भाऊ']);

function isStopWord(word: string, lex: Lexicon): boolean {
  return lex.keywordWords.has(word) || PERCENT_WORDS.has(word) || ADDRESS.has(word);
}

/** "tej patta", "parle g": a unit word that, with the word before it, is exactly a product's name. */
function unitInName(prevWord: string, unitWord: string, match: Matcher): boolean {
  const m = match([prevWord, unitWord]);
  return m.productId !== null && m.score >= 1 && m.matchedText === `${prevWord} ${unitWord}`;
}

/** Parse one item segment ("daal 2 kilo 180", "tel 1 litre 140 rupaye"). */
function parseSegment(tokens: Token[], lex: Lexicon, match: Matcher, segmentHasRateWord: boolean, segmentHasTotalWord: boolean, variants = false): ParsedItem {
  const nameWords: string[] = [];
  let size: string | null = null;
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
      // A size taken out before quantities were read ("32 size").
      if (isVariantToken(t)) size = variantLabel(t);
      // "chai mein dalne wali cheeni": sugar to go in the tea, not tea.
      else if ((t.text === 'chai' || t.text === 'चाय') && next?.type === 'word' && ['mein', 'me', 'में'].includes(next.text)) continue;
      else if (!isStopWord(t.text, lex)) nameWords.push(t.text);
      continue;
    }
    if (t.type === 'unit') {
      // "parle g": a one-letter unit right after a name word, with no number before it, is part of the name.
      // So is any unit word that completes a product's name ("tej patta").
      if (prev?.type === 'word' && !isStopWord(prev.text, lex) && (t.text.length === 1 || unitInName(prev.text, t.text, match))) {
        nameWords.push(t.text);
        continue;
      }
      // "gram flour" with no number before it is besan, not grams of flour.
      if (prev?.type !== 'num' && next?.type === 'word' && unitInName(t.text, next.text, match)) {
        nameWords.push(t.text);
        continue;
      }
      // "bukhar ki goli": with no number before it, "goli" names a need, not a count.
      if (COUNT_ONLY_UNITS.has(t.text)) continue;
      if (!bareUnit) bareUnit = t.unit;
      continue;
    }
    if (t.type !== 'num') continue;
    const value = t.value;
    // "rupaye 180" (from ₹180) or "rs 180"
    const priceBefore = prev?.type === 'cur';
    // "paneer 90 rupaye ek packet", "paneer 90 rupaye 2", "paneer 2 ₹90": the amount already took its currency word,
    // so the other number is how many. With no unit to say which is which, the smaller one is the count.
    if (priceBefore && price !== null && qty === null && tokens[i - 2]?.type === 'num') {
      if (next?.type === 'unit') {
        unit = next.unit;
        i++;
        qty = value;
      } else {
        qty = Math.min(price, value);
        price = Math.max(price, value);
      }
      continue;
    }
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
        // "50 rupaye ki cheeni": "ki" before a name joins the amount to it; "50 rupaye per kilo", "50 rupaye ki kilo" is a rate.
        if (!(isAmountLinker(tokens[j]) && tokens[j + 1]?.type !== 'unit')) priceKind = 'rate';
        j++;
      }
      if (tokens[j]?.type === 'unit') {
        priceKind = 'rate';
        j++;
      }
      i = j - 1;
      continue;
    }
    // "150 ka tel", "50 ki dhaniya", "dhai sau ka tel": a bare number joined to a product by
    // "ka/ki/ke" is money's worth, never a quantity (150 litres). The amount stays the line total;
    // the quantity is worked out from the shop's rate. Small numbers ("do ka") are left alone.
    if (
      qty === null && price === null && value >= 5 && isAmountLinker(next) &&
      tokens[i + 2]?.type === 'word' && !isStopWord(tokens[i + 2].text, lex)
    ) {
      price = value;
      i++;
      continue;
    }
    // "rice for 100", "sugar for fifty": the price, not 100 kilos.
    if (prev?.type === 'word' && FOR_WORDS.has(prev.text) && price === null && next?.type !== 'unit') {
      price = value;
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
    // "2 maggi 30 rupaye", "four eggs for 30 rupees": the money has its currency word, so this number is the count.
    else if (qty === null && leftovers.length === 1 && Number.isInteger(v) && v > 0 && v <= 100) {
      qty = v;
      // "5 rupaye wali 2 maggi": each one costs that.
      if (priceKind === null && tokens.some((t) => t.type === 'word' && EACH_AT.has(t.text))) priceKind = 'rate';
    }
  }
  if (qty === null && bareUnit) qty = 1;
  if (unit === null && bareUnit) unit = bareUnit;
  if (price !== null && priceKind === null) {
    if (segmentHasRateWord) priceKind = 'rate';
    else if (segmentHasTotalWord) priceKind = 'total';
  }

  // Colours: only words that are not part of the product's own name ("red label" stays tea).
  let nameForMatch = nameWords;
  let colours: string[] = [];
  if (variants) {
    const c = variantWords(nameWords, match);
    nameForMatch = c.rest;
    colours = c.colours;
  }
  const m = match(nameForMatch);
  const extra = m.productId ? extraWords(nameForMatch, m.matchedText, m.score).filter((w) => !lex.numbers.has(w) && !lex.fractions.has(w)) : [];
  const variant = [...(size ? [size] : []), ...colours].join(', ');
  return {
    ...(variant ? { variant } : {}),
    raw: tokens.map((t) => t.text).join(' '),
    name: nameForMatch.join(' '),
    match: { productId: m.productId, score: m.score, alternatives: m.alternatives, ...(m.productId && m.score < MATCH_CONFIDENT ? { confirmName: true } : {}), ...(extra.length ? { extra } : {}) },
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
    // "unke liye ek parle g": pronouns and pointing words are not item names.
    const isName = t.type === 'word' && !isStopWord(t.text, lex) && !PRONOUNS.has(t.text) && !DEMONSTRATIVES.has(t.text) && !isVariantToken(t);
    const prev = tokens[i - 1];
    if (isName && hasName && numCount > 0 && prev?.type !== 'word') {
      // "రెండు surf ఒక vim", "2 kilo atta 1 kilo cheeni": when the quantity came first, the
      // quantity just before the next name is that item's, not a price for this one.
      const tail = current[current.length - 1]?.type === 'unit' && current[current.length - 2]?.type === 'num' ? 2 : current[current.length - 1]?.type === 'num' ? 1 : 0;
      const qtyFirst = current[0]?.type === 'num';
      const carried = qtyFirst && tail && current.length > tail + 1 && current[current.length - tail - 1].type === 'word' ? current.splice(current.length - tail) : [];
      flush();
      current = carried;
      numCount = carried.filter((x) => x.type === 'num').length;
    }
    current.push(t);
    if (isName) hasName = true;
    if (t.type === 'num') numCount++;
  }
  flush();
  return segments;
}

function parseItems(tokens: Token[], lex: Lexicon, match: Matcher, normalized: string, variants = false): ParsedItem[] {
  // Clothing and other shops: "jeans 32 size" — the size becomes one marked token, so 32 is never a quantity.
  if (variants) tokens = markSizes(tokens);
  const rateWord = findPhrase(normalized, lex.keywords.rateWord) !== null;
  const totalWord = findPhrase(normalized, lex.keywords.totalWord) !== null;
  // A fragment with no product words ("…, kilo ka 90") belongs to the previous item.
  const merged: Token[][] = [];
  for (const seg of splitSegments(tokens, lex)) {
    const named = seg.some((t) => t.type === 'word' && !isStopWord(t.text, lex) && !isVariantToken(t) && !['chahiye', 'chaiye', 'चाहिए'].includes(t.text));
    if (!named && merged.length) merged[merged.length - 1] = [...merged[merged.length - 1], ...seg];
    else merged.push(seg);
  }
  return merged
    .map((seg) => parseSegment(seg, lex, match, rateWord, totalWord, variants))
    .filter((it) => {
      const hasNumbers = it.qtyMilli !== null || it.pricePaise !== null;
      // A lone word that only loosely resembles a product is not an order.
      if (it.match.productId) return hasNumbers || it.match.score >= MATCH_CONFIDENT;
      return Boolean(it.name) && hasNumbers;
    });
}

/** A currency note handed over: "500 ka note". */
const NOTE_WORDS = new Set(['note', 'notes', 'नोट', 'నోటు', 'నోట్', 'நோட்டு', 'নোট']);

const EACH_AT = new Set(['wala', 'wali', 'wale', 'vala', 'vali', 'vale', 'वाला', 'वाली', 'वाले', 'each']);
/** "I don't want milk": English refuses before the name. */
const DONT_WANT = /(?:^| )(?:dont|do not|don t|does not|doesnt) (?:want|need)(?: |$)/;

/** "wo nahi chahiye", "అది వద్దు", "I don't want that": the thing just added, refused. */
const REFUSES_THAT = /^(?:(?:wo|vo|woh|voh|ye|yeh|वो|वह|ये|यह)\s+(?:nahi|nahin|nai|नहीं|नही)\s+(?:chahiye|chaiye|चाहिए|चाहिये)|(?:adi|adhi|idi|idhi|అది|ఇది)\s+(?:vaddu|vadhu|వద్దు)|(?:i\s+)?(?:do\s+not|don\W?t|dont)\s+want\s+(?:that|this|it))[\s.,!]*$/u;

/** Words that mark the product NOT wanted: before it in English, after it in Indian languages. */
const INSTEAD_BEFORE = [['instead', 'of'], ['in', 'place', 'of'], ['rather', 'than']];
const INSTEAD_AFTER = [['ki', 'jagah'], ['ke', 'badle'], ['की', 'जगह'], ['के', 'बदले'], ['badulu'], ['బదులు'], ['బదులుగా'], ['பதிலா'], ['பதிலாக'], ['ऐवजी'], ['বদলে'], ['এর', 'বদলে']];

/** The product in "X instead of sugar" / "cheeni ki jagah X" that is not wanted, if one is named. */
function insteadOf(words: string[], match: Matcher): { productId: string; from: number; to: number; end?: number } | null {
  const at = (seq: string[], i: number) => seq.every((w, k) => words[i + k] === w);
  for (let i = 0; i < words.length; i++) {
    for (const seq of INSTEAD_BEFORE) {
      if (!at(seq, i)) continue;
      const rest = words.slice(i + seq.length, i + seq.length + 2).filter((w) => !['the', 'a', 'an', 'some'].includes(w));
      // The refused name is one or two words; what follows it is the next product ("instead of sugar jaggery").
      for (const name of [rest, rest.slice(0, 1)]) {
        const m = name.length ? match(name) : null;
        if (!m?.productId || m.score < MATCH_CONFIDENT || (name.length > 1 && m.matchedText !== name.join(' '))) continue;
        return { productId: m.productId, from: i, to: i + seq.length, end: words.indexOf(name[name.length - 1], i) + 1 };
      }
    }
    for (const seq of INSTEAD_AFTER) {
      if (!at(seq, i) || i === 0) continue;
      const m = match([words[i - 1]]);
      if (m.productId && m.score >= MATCH_CONFIDENT) return { productId: m.productId, from: i, to: i + seq.length };
    }
  }
  return null;
}

/** Action words left around a name ("Ravi ke khate mein daal do", "likh lo"): never part of a new customer's name. */
const NOT_A_NAME = new Set(['note', 'notes', 'नोट', 'change', 'chutta', 'khulla', 'daal', 'dal', 'daalo', 'dalo', 'do', 'de', 'dena', 'dedo', 'kar', 'karo', 'kardo', 'likh', 'likho', 'lo', 'rakh', 'rakho', 'jodo', 'please', 'ji', 'bhai', 'naam', 'pe', 'par', 'mein', 'me', 'main', 'ka', 'ki', 'ke', 'ko', 's', 'डाल', 'डालो', 'दो', 'दे', 'लिखो', 'लिख', 'लो', 'करो', 'कर', 'जी']);
/** Telugu requests end in -ండి ("వేయండి", "రాయండి"): a verb, not a name. */
const TE_IMPERATIVE = /ండి$/u;

/** Words that could be a person's name (not keywords, numbers, units, or products). */
function nameCandidateWords(tokens: Token[], lex: Lexicon, match: Matcher): string[] {
  const words: string[] = [];
  for (const t of tokens) {
    if (t.type !== 'word' || isStopWord(t.text, lex) || PRONOUNS.has(t.text) || ME_WORDS.has(t.text) || DEMONSTRATIVES.has(t.text) || NOT_A_NAME.has(t.text) || TE_IMPERATIVE.test(t.text)) continue;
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
    // "रमेशच्या", "ரமேஷுக்கு": the name without its joined case ending; "ভেঙ্কট": Venkat, as Bengali spells it.
    for (const text of [gram.text, nativeStem(gram.text)].flatMap((t) => [t, ...nativeNameSpellings(t)])) {
      if (!text) continue;
      const ranked = rankCandidates(text, candidates);
      if (ranked[0] && (!best || ranked[0].score > best.score)) best = { id: ranked[0].value, score: ranked[0].score, text };
    }
  }
  if (best && best.score >= CUSTOMER_MIN) {
    const c = customers.find((x) => x.id === best!.id)!;
    // "Ramesh" with Ramesh Kumar and Ramesh Gupta in the book: never pick one silently.
    const tied = rankCandidates(best.text, candidates).filter((r) => r.score >= best!.score - SAME_NAME_GAP).map((r) => r.value);
    if (tied.length > 1) return { name: titleCase(best.text), customerId: null, score: best.score, candidates: tied };
    return { name: c.name, customerId: c.id, score: best.score };
  }
  // A new name said with a joined case ending ("ప్రియకి", "प्रियाला") is kept without it.
  // A new name is the unbroken run of name words where it starts ("Kavita ko 3 kilo atta" → Kavita,
  // "కవితకి మూడు కిలోల గోధుమ పిండి" → కవిత), never the words after a number or a product.
  const set = new Set(words);
  const start = tokens.findIndex((t) => t.type === 'word' && t.text === words[0]);
  const run: string[] = [];
  for (let i = start; i >= 0 && i < tokens.length && run.length < 3; i++) {
    const t = tokens[i];
    if (t.type !== 'word' || !set.has(t.text)) break;
    run.push(t.text);
  }
  const newName = (run.length ? run : words.slice(0, 3)).map((w) => nativeStem(w) ?? w).join(' ');
  const heard = best && best.score >= CUSTOMER_SUGGEST ? best.text : newName;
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

export function extractPhone(normalized: string): string | undefined {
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
  // Recognisers insert pauses and hesitation words into otherwise continuous orders.
  const spoken = normalize(raw)
    .replace(/^(?:(?:um+|uh+|erm+) (?:, )?)+/u, '')
    .replace(/(?:^| )saath (?:mein|me)(?= |$)/gu, ' aur')
    .trim();
  let normalized = glueNumberedNames(spoken, ctx.products);
  let remember = false;
  for (let p = findPhrase(normalized, lex.keywords.remember); p !== null; p = findPhrase(normalized, lex.keywords.remember)) {
    normalized = stripPhrase(normalized, p);
    remember = true;
  }
  const words = tokenize(normalized);
  const match: Matcher = (w) => matchProduct(w, ctx.products, { learned: ctx.learned, sales: ctx.sales });
  const reader = { lex, isStop: (w: string) => isStopWord(w, lex), score: (w: string[]) => {
    const m = match(w);
    return m.productId && (w.length === 1 || m.matchedText === w.join(' ')) ? m.score : 0;
  } };
  const tokens = countDo(shareAmount(foldNumbers(words, lex), reader), reader);
  const base = { raw, normalized, source: ctx.source ?? 'text', confidence: ctx.confidence, ...(remember ? { remember: true } : {}) } as const;
  const make = (intent: Intent, extra: Partial<VoiceCommand> = {}): VoiceCommand => ({ ...base, intent, ...extra });
  const has = (g: KeywordGroup) => findPhrase(normalized, lex.keywords[g]) !== null || (g === 'credit' && onAccount(words));
  const amountRupees = firstAmount(tokens);
  const amountPaise = amountRupees === null ? undefined : rupeesToPaise(amountRupees);

  if (!words.length) return make(remember ? 'CONFIRM' : 'UNKNOWN');
  // "-50", "minus 50": never read as a positive amount of money.
  if (saysMinus(raw, normalized) && amountPaise !== undefined) return make('UNKNOWN', { negativeAmount: true });
  if (isWholeReply(words, lex.keywords.confirm, lex)) return make('CONFIRM');
  // "nahi nahi, do", "no no, three", "కాదు కాదు రెండు": a correction of the quantity just said, not "cancel".
  const corrected = repeatedCorrection(tokens);
  if (corrected) return make('UPDATE_QUANTITY', { ref: 'last', target: { ...emptyItem(raw), ...corrected } });
  if (REFUSES_THAT.test(normalized)) return make('REMOVE_ITEM', { ref: 'last', refusal: true });
  if (isWholeReply(words, lex.keywords.cancel, lex)) return make('CANCEL');
  // "dobara bolo", "repeat that", "మళ్ళీ చెప్పు": say the last reply again. Checked before "ek aur"
  // style references, so a repeat request never adds to the bill.
  if (isWhole(normalized, REPEAT)) return make('REPEAT');
  if (isWhole(normalized, GREETING)) return make('GREETING');
  if (isWhole(normalized, THANKS)) return make('THANKS');
  if (asksStopListening(normalized)) return make('STOP_LISTENING');
  if (isWhole(normalized, PAUSE)) return make('PAUSE');
  // "Telugu mein baat karo", "customers dikhao", "receipt bhejo": moving around the app, said as a whole sentence.
  const switchLang = detectLanguageSwitch(normalized);
  if (switchLang) return make('SET_LANGUAGE', { switchLang });
  const screen = detectScreen(normalized);
  if (screen) return make('NAVIGATE', { screen });
  if (asksReceipt(normalized)) return make('SHOW_RECEIPT');
  if (isWhole(normalized, CONTINUE)) return make('CONTINUE');
  if (isWhole(normalized, EXPLAIN)) return make('EXPLAIN');
  // "pichla bill cancel karo", "cancel the last bill": reverse the last saved bill (asks first).
  if (has('cancelBill')) return make('CANCEL_LAST_BILL');
  // "pichla bill dikhao", "show last bill": read it out (changes nothing).
  if (saysAny(normalized, LAST_BILL) && amountPaise === undefined && !has('remove')) return make('SHOW_LAST_BILL');
  if (has('undo')) return make('UNDO');
  if (has('help')) return make('HELP');

  const customer = () => resolveCustomer(tokens, lex, match, ctx.customers, ctx.learned);

  const createPhrase = isCreateProduct(normalized);
  if (createPhrase) {
    const rest = foldNumbers(tokenize(stripPhrase(normalized, createPhrase)), lex);
    return make('CREATE_PRODUCT', { newProduct: parseNewProduct(rest, lex) });
  }

  // "naya customer banao", "kotta customer ni add chesko", "Suresh naam ka naya khata kholo":
  // a new customer, with the name if one was said (the verbs are never taken as the name).
  const newCustomer =
    newCustomerRequest(normalized) ?? (has('createCustomer') && !notNewCustomer(normalized) ? { name: nameFromReply(stripPhrase(normalized, findPhrase(normalized, lex.keywords.createCustomer)!)) } : null);
  if (newCustomer) {
    const phone = extractPhone(normalized) ?? extractPhone(normalized.replace(/(\d)\s+(?=\d)/g, '$1'));
    return make('CREATE_CUSTOMER', {
      customer: newCustomer.name ? { name: displayName(newCustomer.name), customerId: null, score: 0 } : undefined,
      ...(phone ? { phone } : {}),
    });
  }
  const refs = references(words);
  // "ఒక మంచి పాట వినిపించు", "gaana sunao": a request BillFlow does not do is said plainly, before any product
  // is guessed from its words. Only an exact product name in the sentence ("ek Song chocolate") outweighs it.
  const notOurs = unsupportedKind(normalized);
  if (notOurs && notOurs !== 'send_money' && !words.some((w) => match([w]).score >= 0.99)) return make('UNSUPPORTED', { unsupported: notOurs });
  // "305 ka bill, 100 cash mila, baaki Ramesh ke khate mein": part paid now, the rest elsewhere.
  const split = detectSplit(normalized, lex, UPI_WORDS, (after) => !!resolveCustomer(foldNumbers(tokenize(after), lex), lex, match, ctx.customers, ctx.learned)?.customerId);
  // Part paid now and "the rest" somewhere unclear: never saved as a full cash or UPI bill.
  if (!split && findPhrase(normalized, lex.keywords.splitRest) && (has('cash') || findPhrase(normalized, UPI_WORDS)) && /\d/.test(tokens.filter((t) => t.type === 'num').map((t) => String(t.value)).join(''))) return make('UNKNOWN');
  if (split) {
    return make('SAVE_SPLIT_BILL', {
      ...(split.paidHalf ? { paidHalf: true } : { amountPaise: rupeesToPaise(split.paidRupees) }),
      paidMethod: split.paidMethod,
      restMethod: split.restMethod,
      ...(split.statedTotalRupees !== null ? { statedTotalPaise: rupeesToPaise(split.statedTotalRupees) } : {}),
      ...(split.restMethod === 'credit' ? { customer: customer(), ...(refs.pronoun ? { byPronoun: true } : {}) } : {}),
    });
  }
  // "ఎవరి బాకీ ఎక్కువ", "kiska baaki sabse zyada": who owes the most, before the total-outstanding report.
  const generalFirst = generalInsight(normalized);
  if (generalFirst === 'top_debtors') return make('INSIGHT', { insight: generalFirst });
  // "aaj UPI mein kitna aaya", "total outstanding", "is hafte ki bikri": a figure from saved records.
  const report = detectReport(normalized, lex, UPI_WORDS);
  if (report) {
    const c = customer();
    const aboutCustomer = c && (c.customerId || c.suggestedId || c.candidates);
    if (!aboutCustomer) {
      if (report.metric === 'sales' && report.period === 'today') return make('DAILY_SUMMARY');
      return make('REPORT_QUERY', { metric: report.metric, period: report.period });
    }
  }
  // "who owes me the most", "sabse zyada kya bika", "low stock": read from the books; nothing changes.
  const general = generalInsight(normalized);
  if (general) return make('INSIGHT', { insight: general });
  // "500 ka note diya", "gave a 500 note": money handed over at the counter, never an item called "note".
  const noteAt = words.findIndex((w) => NOTE_WORDS.has(w));
  if (noteAt >= 0) {
    const n = tokens.find((t) => t.type === 'num');
    if (n && n.type === 'num') return make('RECORD_PAYMENT', { amountPaise: rupeesToPaise(n.value), paidMethod: 'cash' });
  }
  if (asksReadBill(normalized) && !tokens.some((t) => t.type === 'num')) return make('BILL_TOTAL', { listItems: true });
  // "price of rice", "doodh ka rate kya hai", "do kilo cheeni kitne ki", "stock of rice": a question
  // about one product, with no money said. Answered without touching the bill (it used to add the item).
  const moneySaid = tokens.some((t, i) => t.type === 'cur' && (tokens[i - 1]?.type === 'num' || tokens[i + 1]?.type === 'num'));
  // "ghee hai na?", "బెల్లం ఉందా": availability, asked with no quantity, is a stock question too.
  const available = !tokens.some((t) => t.type === 'num') && asksAvailable(normalized);
  if (!has('remove') && !moneySaid && (asksPrice(normalized) || asksStock(normalized) || available)) {
    const asked = withoutCustomerWords(parseItems(tokens, lex, match, normalized, ctx.variants), ctx.customers);
    let one = asked.length === 1 ? asked[0] : null;
    // "how much for six bananas": six of them, not ₹6 (no money word was said).
    if (one && one.qtyMilli === null && one.pricePaise !== null && /\bhow much\b.*\bfor\b/.test(normalized)) one = { ...one, qtyMilli: one.pricePaise * 10, pricePaise: null, priceKind: null };
    if (one?.match.productId && one.match.score >= MATCH_CONFIDENT && one.pricePaise === null) {
      if (asksStock(normalized) || (available && !asksPrice(normalized))) return make('INSIGHT', { insight: 'stock', target: one });
      return make('PRICE_QUERY', { target: one });
    }
    // A price or stock question never adds to the bill, even when the product is not clear.
    if (!tokens.some((t) => t.type === 'num') && asked.some((i) => i.match.productId)) return make('UNKNOWN');
  }
  if (has('reminder')) return make('GENERATE_REMINDER', { customer: customer() });
  // "aaj ka hisaab" is the day's summary; "Ramesh ka hisaab" a customer's balance.
  if (has('summary')) return make('DAILY_SUMMARY');
  // "what does Sunita owe" ("what do I owe" is the customer asking for the bill's total).
  if (has('balance') || /\bdoes\b.+\bowe\b/.test(normalized)) return make('CHECK_BALANCE', { customer: customer() });
  // "Ramesh ko 80 wapas diye", "refund 80 to Ramesh": money handed back (asks first).
  if (isRefund(normalized)) {
    const c = customer();
    if (c) return make('RECORD_REFUND', { customer: c, amountPaise, paidMethod: findPhrase(normalized, UPI_WORDS) ? 'upi' : 'cash' });
  }
  if (findPhrase(normalized, UPI_WORDS) && !has('credit')) {
    // "Ramesh ne UPI se 200 diye" is a payment; "UPI", "PhonePe se" alone pay the open bill.
    if (has('payment')) {
      const c = customer();
      if (c?.customerId) return make('RECORD_PAYMENT', { customer: c, amountPaise, paidMethod: 'upi' });
      if (refs.pronoun) return make('RECORD_PAYMENT', { byPronoun: true, amountPaise, paidMethod: 'upi', ...(c ? { customer: c } : {}) });
    }
    return make('SAVE_UPI_BILL');
  }
  if (has('payment')) {
    const c = customer();
    // "usne mujhe 500 diye", "he gave me 100", "అతను 100 ఇచ్చాడు": the customer just talked about.
    if (refs.pronoun && !c?.customerId && !c?.suggestedId) return make('RECORD_PAYMENT', { byPronoun: true, amountPaise, paidMethod: 'cash', ...(c ? { customer: c } : {}) });
    if (c) return make('RECORD_PAYMENT', { customer: c, amountPaise, paidMethod: 'cash' });
  }
  // "सुनीताची उधारी किती", "how much is on Ramesh's khata": a question about the account. Nothing is added to it.
  if (has('credit') && saysHowMuch(normalized) && !tokens.some((t) => t.type === 'num')) {
    const who = customer();
    if (who?.customerId || who?.suggestedId || who?.candidates) return make('CHECK_BALANCE', { customer: who });
  }
  // "half on account" with the other half unclear: never put the whole bill on the account.
  if (has('credit') && words.some((w, i) => HALF_WORDS.has(w) && !lookupUnit(words[i + 1] ?? '', lex) && !match([words[i + 1] ?? '']).productId)) return make('UNKNOWN');
  // "show Ramesh account", "how much is on Ramesh's account": a question about the account, not "put it on".
  if (words.includes('account') && /\b(how much|what|show|tell|check|see|balance|owe|owes)\b/.test(normalized) && !tokens.some((t) => t.type === 'num')) {
    const who = customer();
    if (who?.customerId) return make('CHECK_BALANCE', { customer: who });
  }
  if (has('credit')) {
    // "do surf aur ek vim, sab Ramesh ke khate mein": the items go on the bill first. Only items
    // said with a quantity ("do surf", "ek vim"): in "khate mein daal do", "daal" means "put", not dal.
    // The customer's name is taken out first: in "give Ramesh 2 kg rice on credit" it would otherwise be read as an item.
    // A new customer's name ("Priya ko 2 kilo chawal udhaar") is taken out the same way.
    const who = customer();
    const names = [...ctx.customers.map((c) => c.name), ...(who?.name && !who.customerId ? [who.name] : [])];
    const keys = names.flatMap((n) => n.split(/\s+/).map(phoneticKey)).filter((k) => k.length >= 3);
    const isName = (w: string) => [w, nativeStem(w)].some((x) => x && keys.some((k) => keySimilarity(phoneticKey(x), k) >= CUSTOMER_MIN));
    const itemTokensForCredit = tokens.filter((t) => t.type !== 'word' || t.text.length < 3 || !isName(t.text));
    const withQty = withoutCustomerWords(parseItems(itemTokensForCredit, lex, match, normalized, ctx.variants), ctx.customers).filter((i) => i.match.productId && (i.qtyMilli !== null || lex.numbers.has(i.raw.split(' ')[0])));
    return make('SAVE_CREDIT_BILL', { customer: who, ...(refs.pronoun ? { byPronoun: true } : {}), ...(withQty.length ? { items: withQty } : {}) });
  }
  // An instruction to save ("cash mila", "save karo", "bill kar do") saves the bill as cash.
  if (has('cash')) return make('SAVE_CASH_BILL');
  // "bas", "ho gaya", "that's all", "అంతే": the items are done, when said on its own (not "bas 2 kilo").
  // This never saves by itself: the total is read back and a "haan" (or "UPI", "udhaar") decides.
  if (isWholeReply(words, lex.keywords.finishBill, lex)) return make('FINISH_BILL');
  if (has('clear')) return make('CLEAR_BILL');
  // "sab delete kar do", "delete everything": never by voice (one bill at a time, with a question).
  if (unsupportedKind(normalized) === 'delete_all') return make('UNSUPPORTED', { unsupported: 'delete_all' });
  if (has('removeDiscount')) return make('REMOVE_DISCOUNT');

  // "crocin nahi combiflam": the negation word ends the first item even without a comma.
  const itemTokens = refs.negation ? tokens.flatMap((t, i) => (t.type === 'word' && NEGATION.has(t.text) && tokens[i - 1]?.type === 'word' && tokens[i + 1]?.type === 'word' ? [t, { type: 'sep', text: ',' } as Token] : [t])) : tokens;
  // "the brown sweetener instead of sugar", "cheeni ki jagah gud": the product named that way is the one NOT wanted.
  const notWanted = insteadOf(words, match);
  // The joining words end the first product's name.
  const pairTokens = notWanted ? foldNumbers([...words.slice(0, notWanted.from), ',', ...words.slice(notWanted.to, notWanted.end ?? notWanted.to), ',', ...words.slice(notWanted.end ?? notWanted.to)], lex) : itemTokens;
  const heardItems = sameThingOnce(withoutOwnWords(withoutCustomerWords(parseItems(pairTokens, lex, match, normalized, ctx.variants), ctx.customers), ctx.products));
  const items = notWanted ? heardItems.filter((i) => i.match.productId !== notWanted.productId) : heardItems;
  // Only the unwanted product was heard: adding it would be exactly wrong. Leave it to the shopkeeper (or the model).
  if (notWanted && heardItems.length && !items.length) return make('UNKNOWN');
  const productItems = items.filter((i) => i.match.productId);
  const exactItems = productItems.filter((i) => i.match.score >= 1);
  const bare = bareQuantity(tokens, raw);
  // Both named: one takes the other's place (or is simply added, when the other is not on the bill).
  const refused = notWanted && heardItems.find((i) => i.match.productId === notWanted.productId);
  if (refused && items.length === 1 && exactItems.length === 1) return make('REPLACE_ITEM', { items: [refused, exactItems[0]] });

  // "das percent kam karo": a percentage is a discount, never a new quantity for the last line.
  const percentAt = tokens.findIndex((t, i) => t.type === 'num' && tokens[i + 1]?.type === 'word' && PERCENT_WORDS.has((tokens[i + 1] as Extract<Token, { type: 'word' }>).text));
  if (percentAt >= 0 && has('discount') && !productItems.length) return make('APPLY_DISCOUNT', { percent: (tokens[percentAt] as Extract<Token, { type: 'num' }>).value });

  // "last wala hata do", "remove the last item": the bill's last line.
  if (has('remove') && refs.last && !exactItems.length) return make('REMOVE_ITEM', { ref: 'last' });
  // "ek kilo kam kar do": take that much off a line (a quantity with a unit is not a discount).
  if (has('discount') && bare?.unit && productItems.length <= 1) {
    return make('UPDATE_QUANTITY', { qtyChange: 'sub', ...(productItems.length ? { target: productItems[0] } : { ref: 'last', target: bare }) });
  }
  // "I don't want milk": taken off if it is there, and never added.
  if (DONT_WANT.test(normalized) && productItems.length) {
    return exactItems.length === 1 && productItems.length === 1 ? make('REMOVE_ITEM', { target: exactItems[0] }) : make('UNKNOWN');
  }
  // "cheeni nahi, gud chahiye", "not lux, dettol", "nahi, basmati": a correction.
  if (refs.negation && !has('remove') && exactItems.length >= 1 && exactItems.length <= 2) {
    // "nahi, chawal teen kilo": the correction word first corrects the product; "chawal nahi chahiye" takes it back.
    const neg = words.findIndex((w) => NEGATION.has(w));
    const at = words.indexOf(exactItems[0].name.split(' ')[0]);
    const correctionFirst = exactItems.length === 1 && neg >= 0 && at > neg;
    return make('REPLACE_ITEM', { items: negatedFirst(exactItems, words), ...(correctionFirst ? { correctionFirst: true } : {}) });
  }
  // "nahi nahi, teen kilo kar do", "no, make that five": the last line's quantity.
  if (!productItems.length && bare && (has('update') || refs.negation || refs.last)) return make('UPDATE_QUANTITY', { ref: 'last', target: bare });
  // "aur ek kilo wahi", "same wala ek aur", "isi ka ek aur", "ek aur de do": more of the last line.
  // "that", "it", "again" alone are weak: "how much is that" or "what is it" is a question, not "one more".
  // They count only with a quantity or an add word ("add it again", "that one again").
  const weakSameOnly = refs.same && !refs.more && words.every((w) => !SAME.has(w) || WEAK_SAME.has(w));
  const sameCounts = !weakSameOnly || bare !== null || words.some((w) => ADD_WORDS.has(w));
  // "ek aur kurkure" names a new item (one the shop doesn't stock yet): that is a new line, not more of the last one.
  const newWord = tokens.find((t) => t.type === 'word' && [...t.text].length > 3 && !isStopWord(t.text, lex) && !SAME.has(t.text) && !MORE.has(t.text) && !LAST.has(t.text)
    && !DEMONSTRATIVES.has(t.text) && !POINTED.has(t.text) && !PRONOUNS.has(t.text) && !NOT_A_NAME.has(t.text) && !ADD_WORDS.has(t.text) && !match([t.text]).productId);
  if ((refs.same || refs.more) && sameCounts && !exactItems.length) {
    if (!newWord) return make('ADD_ITEM', { ref: 'last', qtyChange: 'add', items: [bare ?? emptyItem(raw)] });
    // The shop asks this new item's rate, as for any product it doesn't know yet.
    if (!items.length) return make('ADD_ITEM', { items: [{ ...emptyItem(raw), name: newWord.text, qtyMilli: bare?.qtyMilli ?? 1000, unit: bare?.unit ?? null }] });
  }
  // "lux ek aur": more of a line already on the bill. "ek kilo cheeni aur" ends with "more" too.
  const trailingMore = ['aur', 'और'].includes(words[words.length - 1] ?? '') && exactItems.length > 0 && !exactItems.some((i) => i.variant);
  if ((refs.more || trailingMore) && exactItems.length && exactItems.length === productItems.length) return make(exactItems.length > 1 ? 'ADD_MULTIPLE_ITEMS' : 'ADD_ITEM', { items: exactItems, qtyChange: 'add' });

  if (has('discount') && !productItems.length) {
    if (amountPaise !== undefined) return make('APPLY_DISCOUNT', { amountPaise });
  }
  if (has('remove')) {
    // "அதை எடுத்துடுங்க", "ওটা বাদ দিন", "use hata do": nothing named, something pointed at: the last line.
    if (!items.length && words.some((w) => POINTED.has(w))) return make('REMOVE_ITEM', { ref: 'last' });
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
  // "Ramesh ko 500 bhej do", "gaana sunao", "sab delete karo": not something BillFlow does.
  // Said plainly instead of reading the words as a product called "Ramesh" or "Mujhe".
  // Only an exact product name outweighs a "not supported" word: "ek gaana sunao" is never a guessed product.
  const unsupported = !productItems.some((i) => i.match.score >= 0.99 && i.qtyMilli !== null) ? unsupportedKind(normalized) : null;
  if (unsupported) return make('UNSUPPORTED', { unsupported });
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

/** A quantity said without a product ("teen kilo kar do", "make that five"). */
/**
 * "cold drink, coke": the same product said twice (a description, then the brand) is one item.
 * Only when the repeat adds no quantity or price of its own.
 */
function sameThingOnce(items: ParsedItem[]): ParsedItem[] {
  return items.filter((it, i) => {
    if (!it.match.productId || it.qtyMilli !== null || it.pricePaise !== null) return true;
    return !items.some((o, j) => j !== i && o.match.productId === it.match.productId && (j < i || o.qtyMilli !== null || o.pricePaise !== null));
  });
}

/**
 * "not saridon, moov" / "crocin nahi combiflam": the item said next to the negation word is the
 * one taken back; put it first, the wanted one second.
 */
function negatedFirst(items: ParsedItem[], words: string[]): ParsedItem[] {
  if (items.length !== 2) return items;
  const neg = words.findIndex((w) => NEGATION.has(w));
  const at = (i: ParsedItem) => {
    const first = i.name.split(' ')[0];
    const k = words.indexOf(first);
    return k < 0 ? Infinity : Math.abs(k + (k < neg ? i.name.split(' ').length - 1 : 0) - neg);
  };
  return at(items[1]) < at(items[0]) ? [items[1], items[0]] : items;
}

/** Only correction words, then one quantity: "nahi nahi, do", "no, 3 kilo", "వద్దు వద్దు, నాలుగు". */
function repeatedCorrection(tokens: Token[]): { qtyMilli: number; unit: ParsedItem['unit'] } | null {
  const rest = tokens.filter((t) => t.type !== 'sep');
  let i = 0;
  while (i < rest.length && rest[i].type === 'word' && NEGATION.has((rest[i] as Extract<Token, { type: 'word' }>).text)) i++;
  if (i === 0 || i === rest.length) return null;
  const q = rest[i];
  const unit = rest[i + 1]?.type === 'unit' ? (rest[i + 1] as Extract<Token, { type: 'unit' }>).unit : null;
  if (i + (unit ? 2 : 1) !== rest.length) return null;
  if (q.type === 'num' && q.value > 0) return { qtyMilli: Math.round(q.value * 1000), unit };
  if (q.type === 'word' && (q.text === 'do' || q.text === 'दो')) return { qtyMilli: 2000, unit };
  return null;
}

/**
 * "khata" as recognisers spell it (katha, kata, khaata, kahta, kathe, kate, katte, "cutter", खाते, काते, कथा …)
 * followed by "in" / "on" (mein, me, main, mem, pe, par, में, पे …): "put it on the account". Then "dal do"
 * is "put", never the product dal.
 */
const LEDGER_LATIN = /^(k|c)h?a{1,2}h?t{1,2}h?(a{1,2}|e|ey|ay|er)$/;
const LEDGER_NATIVE = new Set(['खाता', 'खाते', 'खाता', 'काता', 'काते', 'कता', 'कते', 'कथा', 'कथे', 'खता', 'खते', 'खत्ता', 'कट्टा', 'खात', 'कत्ता']);
const ON_WORDS = new Set(['mein', 'me', 'main', 'mai', 'mem', 'men', 'mei', 'pe', 'par', 'pai', 'में', 'मे', 'मैं', 'मै', 'पे', 'पर']);
const isLedgerWord = (w: string) => LEDGER_NATIVE.has(w) || w === 'cutter' || LEDGER_LATIN.test(w);
function onAccount(words: string[]): boolean {
  return words.some((w, i) => isLedgerWord(w) && ON_WORDS.has(words[i + 1] ?? ''));
}

function bareQuantity(tokens: Token[], raw: string): ParsedItem | null {
  // "teen nahi do", "not three, two": the number after the correction word is the one meant.
  const neg = tokens.map((t) => t.type === 'word' && NEGATION.has(t.text)).lastIndexOf(true);
  const after = neg >= 0 ? tokens.findIndex((t, k) => k > neg && t.type === 'num') : -1;
  const before = neg > 0 && tokens.slice(0, neg).some((t) => t.type === 'num');
  // "teen nahi do": "do" here is two, not the verb.
  const two = tokens[neg + 1];
  if (before && after < 0 && two?.type === 'word' && (two.text === 'do' || two.text === 'दो')) return { ...emptyItem(raw), qtyMilli: 2000, unit: null };
  const i = after >= 0 && before ? after : tokens.findIndex((t) => t.type === 'num');
  if (i < 0) return null;
  const t = tokens[i] as Extract<Token, { type: 'num' }>;
  const next = tokens[i + 1];
  if (tokens[i - 1]?.type === 'cur' || next?.type === 'cur') return null; // an amount of money, not a quantity
  return { ...emptyItem(raw), qtyMilli: Math.round(t.value * 1000), unit: next?.type === 'unit' ? next.unit : null };
}

function emptyItem(raw: string): ParsedItem {
  return { raw, name: '', match: { productId: null, score: 0, alternatives: [] }, qtyMilli: null, unit: null, pricePaise: null, priceKind: null };
}

/** A customer's name next to an item ("Sunita ke liye ek bread") is not a reason to doubt the item. */
function withoutCustomerWords(items: ParsedItem[], customers: Customer[]): ParsedItem[] {
  if (!customers.length || !items.some((i) => i.match.extra)) return items;
  const keys = customers.flatMap((c) => c.name.split(/\s+/).map(phoneticKey)).filter((k) => k.length >= 3);
  const isName = (w: string) => {
    const k = phoneticKey(w);
    return keys.some((c) => keySimilarity(k, c) >= CUSTOMER_MIN);
  };
  return items.map((i) => {
    if (!i.match.extra) return i;
    const extra = i.match.extra.filter((w) => !isName(w));
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped on purpose
    const { extra: _drop, ...rest } = i.match;
    return { ...i, match: extra.length ? { ...rest, extra } : rest };
  });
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
