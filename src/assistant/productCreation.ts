import { createProduct } from '../domain/catalog';
import { movement } from '../domain/inventory';
import type { AppData, Product, ProductDraft, Unit } from '../types';
import type { Lexicon } from '../voice/languages';
import { findPhrase } from '../voice/normalizer';
import type { Token } from '../voice/numbers';
import { rupeesToPaise } from '../utils/money';

/**
 * Conversational product creation: "naya product cheeni, 38 mein kharida, 45
 * mein bechna, 50 kilo stock" or "new product sugar, buy at 38, sell at 45,
 * 50 kilo stock". Numbers are only taken where a word says what they are
 * (bought / sell / stock, or a quantity with a unit); nothing is guessed. A
 * missing selling price or unit is asked, and the product is added only after
 * the shopkeeper confirms the preview.
 */

/** Phrases that start product creation, in all six languages (shopkeepers code-mix). */
export const CREATE_PRODUCT_PHRASES = [
  'naya product', 'naya saamaan', 'naya saman', 'naya item', 'product jodo', 'product add karo', 'नया प्रोडक्ट', 'नया सामान',
  'new product', 'add product', 'add a product', 'create product', 'add new product',
  'kotha product', 'కొత్త ప్రోడక్ట్', 'కొత్త సరుకు',
  'puthiya product', 'புதிய பொருள்', 'புதிய ப்ராடக்ட்',
  'nava product', 'navin maal', 'नवीन उत्पादन', 'नवीन माल', 'नवा माल',
  'notun product', 'নতুন পণ্য', 'নতুন প্রোডাক্ট',
];

const BUY = new Set([
  'kharida', 'kharidi', 'kharidte', 'kharid', 'khareeda', 'खरीदा', 'खरीदी', 'खरीद', 'buy', 'bought', 'cost', 'purchase',
  'konnanu', 'konna', 'కొన్నాను', 'కొనుగోలు', 'vaanginen', 'vangina', 'வாங்கினேன்', 'வாங்கிய', 'ghetla', 'ghetle', 'घेतला', 'घेतले', 'खरेदी',
  'kinechi', 'kena', 'কিনেছি', 'কেনা',
]);
const SELL = new Set([
  'bechna', 'bechenge', 'bechunga', 'bechte', 'becho', 'bechne', 'बेचना', 'बेचेंगे', 'बेचूंगा', 'बेचते', 'sell', 'selling', 'mrp',
  'ammutanu', 'ammutha', 'అమ్ముతాను', 'అమ్మకం', 'virppen', 'virkum', 'விற்பேன்', 'விற்கும்', 'viknar', 'vikto', 'विकणार', 'विकतो',
  'bechbo', 'বেচব', 'বিক্রি',
]);
const STOCK = new Set(['stock', 'स्टॉक', 'nilva', 'నిల్వ', 'iruppu', 'இருப்பு', 'satha', 'साठा', 'majut', 'মজুত']);

type Marker = 'buy' | 'sell' | 'stock';
const markerOf = (t: Token | undefined): Marker | null =>
  t?.type === 'word' ? (BUY.has(t.text) ? 'buy' : SELL.has(t.text) ? 'sell' : STOCK.has(t.text) ? 'stock' : null) : null;

export function isCreateProduct(normalized: string): string | null {
  return findPhrase(normalized, CREATE_PRODUCT_PHRASES);
}

const titleCase = (s: string) => s.replace(/(^|\s)(\p{Ll})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase());

/** Read name, prices, unit and opening stock from the words after "naya product". */
export function parseNewProduct(tokens: Token[], lex: Lexicon): ProductDraft {
  const draft: ProductDraft = { name: '', unit: null, sellPaise: null, costPaise: null, stockMilli: null };
  const nameWords: string[] = [];
  const used = new Set<number>();
  let seenValue = false;
  let open: { kind: Marker; at: number } | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const mk = markerOf(t);
    if (mk) {
      seenValue = true;
      if (!used.has(i)) open = { kind: mk, at: i };
      continue;
    }
    if (t.type === 'word') {
      if (!seenValue && !lex.keywordWords.has(t.text)) nameWords.push(t.text);
      continue;
    }
    if (t.type === 'sep') {
      if (nameWords.length) seenValue = true;
      continue;
    }
    if (t.type !== 'num') continue;
    seenValue = true;
    // The marker said before this number, or one said just after it ("38 mein kharida").
    let kind: Marker | null = open?.kind ?? null;
    if (open) used.add(open.at);
    open = null;
    let j = i + 1;
    let money = tokens[i - 1]?.type === 'cur';
    while (tokens[j]?.type === 'cur' || tokens[j]?.type === 'per') {
      if (tokens[j].type === 'cur') money = true;
      j++;
    }
    const unit: Unit | null = tokens[j]?.type === 'unit' ? (tokens[j] as Extract<Token, { type: 'unit' }>).unit : null;
    if (!kind) {
      for (let k = i + 1; k < tokens.length && k <= i + 3; k++) {
        const tk = tokens[k];
        if (tk.type === 'num' || tk.type === 'sep') break;
        const m = markerOf(tk);
        // A rupee amount is never stock: "120 rupaye kilo stock 40" leaves "stock" for the 40.
        if (m && !used.has(k) && !(money && m === 'stock')) {
          kind = m;
          used.add(k);
          break;
        }
      }
    }
    // "28 rupees a packet": an amount in rupees with no buy/sell word is the selling price.
    if (!kind && money) kind = 'sell';
    if (kind === 'buy' || kind === 'sell') {
      const paise = rupeesToPaise(t.value);
      if (kind === 'buy') draft.costPaise = paise;
      else draft.sellPaise = paise;
      if (unit) {
        draft.unit ??= unit;
        i = j;
      }
    } else if (kind === 'stock' || unit) {
      draft.stockMilli = Math.round(t.value * 1000);
      if (unit) {
        draft.unit ??= unit;
        if (tokens[j]?.type === 'unit') i = j;
      }
    }
    // A number with no word saying what it is, is not guessed.
  }
  // A unit said elsewhere in the sentence ("45 అమ్ముతాను కిలో") is the unit the product is sold in.
  if (!draft.unit) {
    const u = tokens.find((t) => t.type === 'unit') as Extract<Token, { type: 'unit' }> | undefined;
    if (u) draft.unit = u.unit;
  }
  draft.name = titleCase(nameWords.join(' ').trim()).slice(0, 60);
  return draft;
}

/** Fill the field the assistant asked for from the shopkeeper's reply ("45", "kilo", "Cheeni"). */
export function fillFromReply(draft: ProductDraft, awaiting: 'name' | 'price' | 'unit', tokens: Token[], lex: Lexicon): ProductDraft | null {
  const num = tokens.find((t) => t.type === 'num') as Extract<Token, { type: 'num' }> | undefined;
  const unit = tokens.find((t) => t.type === 'unit') as Extract<Token, { type: 'unit' }> | undefined;
  if (awaiting === 'name') {
    const words = tokens.filter((t) => t.type === 'word' && !lex.keywordWords.has(t.text) && !markerOf(t)).map((t) => t.text);
    return words.length ? { ...draft, name: titleCase(words.join(' ')).slice(0, 60) } : null;
  }
  if (awaiting === 'price') {
    // "chawal 2 kilo" while a price is asked is an item, not a ₹2 price.
    const otherWords = tokens.some((t) => t.type === 'word' && !lex.keywordWords.has(t.text) && !markerOf(t));
    if (!num || num.value <= 0 || otherWords) return null;
    return { ...draft, sellPaise: rupeesToPaise(num.value), unit: draft.unit ?? unit?.unit ?? null };
  }
  return unit ? { ...draft, unit: unit.unit } : null;
}

/** Add the confirmed product: the product, its first prices, and an opening stock movement. */
export function addDraftProduct(data: AppData, draft: ProductDraft, now: number): { data: AppData; product: Product } {
  const r = createProduct(data, { name: draft.name, unit: draft.unit!, ratePaise: draft.sellPaise, costPaise: draft.costPaise, aliases: [] }, now);
  if (!draft.stockMilli || draft.stockMilli <= 0) return r;
  const product = { ...r.product, trackStock: true };
  return {
    product,
    data: {
      ...r.data,
      products: r.data.products.map((p) => (p.id === product.id ? product : p)),
      movements: [...r.data.movements, movement(product.id, 'opening', draft.stockMilli, now, { note: 'Added by voice' })],
    },
  };
}
