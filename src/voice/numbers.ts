import type { Lexicon } from './languages';

/**
 * Typed tokens after number folding. Spoken numbers such as "do sau pachaas"
 * (250), "two hundred fifty", "saadhe teen" (3.5) and "aadha" (0.5) become a
 * single `num` token; unit, currency and per-markers are tagged.
 */
export type Token =
  | { type: 'num'; value: number; text: string; spokenWord: boolean }
  | { type: 'unit'; unit: import('../types').Unit; text: string }
  | { type: 'cur'; text: string }
  | { type: 'per'; text: string }
  | { type: 'sep'; text: string }
  | { type: 'word'; text: string };

const DIGITS = /^\d+(\.\d+)?$/;

/** Unit lookup tolerant of plural/case suffixes (kilolu, కిలోలు, kilos). */
export function lookupUnit(word: string, lex: Lexicon): import('../types').Unit | null {
  const direct = lex.units.get(word);
  if (direct) return direct;
  if (word.length < 4) return null;
  for (const [key, unit] of lex.units) {
    if (key.length >= 3 && word.startsWith(key) && word.length - key.length <= 3) return unit;
  }
  return null;
}

function isNumberish(word: string | undefined, lex: Lexicon): boolean {
  if (!word) return false;
  return (
    DIGITS.test(word) ||
    lex.numbers.has(word) ||
    lex.multipliers.has(word) ||
    lex.fractions.has(word) ||
    lookupUnit(word, lex) !== null ||
    lex.currency.has(word)
  );
}

/** "do surf aur ek vim": at the start of a request or a list item, Hindi "do" is two, not "give". */
const TWO_WORDS = new Set(['do', 'दो', 'oka']); // Telugu "oka Amul butter": one, at the start of an item
const NOT_COUNTED = new Set(['more', 'less', 'of', 'by', 'minute', 'second', 'moment', 'time', 'thing']);
const ITEM_START = new Set([',', 'aur', 'और', 'and', 'or', 'pehle', 'pahle', 'पहले', 'phir', 'fir', 'फिर', 'mariyu', 'inka', 'మరియు', 'ఇంకా']);

function wordValue(word: string, next: string | undefined, lex: Lexicon, prev?: string): number | null {
  if (DIGITS.test(word)) return Number(word);
  if (word === 'do' && (next === 'you' || next === 'u')) return null; // English "do you have…"
  // "one egg", but not "one more", "one less", "one of those".
  if (word === 'one' && next !== undefined && !NOT_COUNTED.has(next) && (prev === undefined || ITEM_START.has(prev))) return 1;
  const startsItem = TWO_WORDS.has(word) && next !== undefined && (prev === undefined || ITEM_START.has(prev));
  // Tamil "மூணு maggi ஒரு paneer": before a name "ஒரு" is one of it; after an amount ("90 ரூபாய் ஒரு பாக்கெட்") it is "per".
  if (word === 'ஒரு' && next !== undefined && !isNumberish(next, lex) && !isNumberish(prev, lex)) return 1;
  if (lex.ambiguous.has(word) && !isNumberish(next, lex) && !startsItem) return null;
  if (lex.numbers.has(word)) return lex.numbers.get(word)!;
  return null;
}

/**
 * Fold a list of words into typed tokens, combining compound number phrases.
 * Adjacent digit groups are never merged ("2 180" stays two numbers), but
 * "2 sau" (200) and "do hazaar paanch sau" (2500) are.
 */
export function foldNumbers(words: string[], lex: Lexicon): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (w === ',') {
      out.push({ type: 'sep', text: w });
      i++;
      continue;
    }
    const start = i;
    let total = 0;
    let current: number | null = null;
    let last: 'none' | 'unit' | 'tens' | 'mult' | 'digits' = 'none';
    let prefix = 0;
    let spokenWord = false;
    while (i < words.length) {
      const word = words[i];
      const next = words[i + 1];
      if (last === 'none' && lex.prefixes.has(word) && isNumberish(next, lex)) {
        prefix += lex.prefixes.get(word)!;
        spokenWord = true;
        i++;
        continue;
      }
      if (lex.multipliers.has(word)) {
        // "so" alone is the English word; only a multiplier after a number.
        if (lex.ambiguous.has(word) && current === null) break;
        const m = lex.multipliers.get(word)!;
        if (m === 100) {
          current = (current ?? 1) * 100;
        } else {
          total += (current ?? 1) * m;
          current = null;
        }
        last = 'mult';
        spokenWord = true;
        i++;
        continue;
      }
      if (lex.fractions.has(word) && last === 'none') {
        current = lex.fractions.get(word)!;
        last = 'unit';
        spokenWord = true;
        i++;
        continue;
      }
      // "one and a quarter": an ambiguous number word is a number when "and a <fraction>" follows.
      const v: number | null = last === 'none' && lex.ambiguous.has(word) && lex.numbers.has(word) && andFraction(words, i + 1, lex) ? lex.numbers.get(word)! : wordValue(word, next, lex, i > 0 ? words[i - 1] : undefined);
      if (v === null) break;
      const isDigits = DIGITS.test(word);
      // A fused word for round hundreds or thousands (एकशे, இருநூற்று, இரண்டாயிரத்து) works like a multiplier: tens may follow.
      const round: boolean = !isDigits && v >= 100 && (v % 1000 === 0 || (v < 1000 && v % 100 === 0));
      if (last === 'none' && round && v >= 1000) {
        total += v;
        current = null;
        last = 'mult';
      } else if (last === 'none') {
        current = v;
        last = isDigits ? 'digits' : round ? 'mult' : v >= 20 && v % 10 === 0 && v < 100 ? 'tens' : 'unit';
      } else if (last === 'mult' && v < 1000) {
        current = (current ?? 0) + v;
        last = isDigits ? 'digits' : round ? 'mult' : v >= 20 && v % 10 === 0 ? 'tens' : 'unit';
      } else if (last === 'tens' && !isDigits && v < 10) {
        current = (current ?? 0) + v;
        last = 'unit';
      } else {
        break;
      }
      if (!isDigits) spokenWord = true;
      i++;
    }
    if (i > start) {
      // "sava kilo" (1¼), "paune kilo" (¾): a quarter prefix with no number after it is a quarter on or off one.
      const bareQuarter = prefix !== 0 && Math.abs(prefix) === 0.25 && total === 0 && current === null;
      let value = bareQuarter ? 1 + prefix : total + (current ?? 0) + prefix;
      // "two and a half", "one and a quarter", "do aur aadha": a fraction joined to the whole number by "and".
      const tail = andFraction(words, i, lex);
      if (tail && Number.isInteger(value) && value > 0) {
        value += tail.value;
        i += tail.length;
      }
      // "teen paav" (three quarters of a kilo), "three quarters": that many quarters, not 3 and then ¼.
      const beforeQuarter = !tail && i - start === 1 && [1, 2, 3].includes(value) && QUARTERS.has(words[i] ?? '');
      const nextItem = beforeQuarter && quarterOfNextItem(words, start, i, value, lex);
      const quarters = beforeQuarter && !nextItem;
      if (quarters) {
        value *= 0.25;
        i++;
        spokenWord = true;
      }
      out.push({ type: 'num', value, text: words.slice(start, i).join(' '), spokenWord });
      if (nextItem) out.push({ type: 'sep', text: ',' });
      // "half a kilo", "quarter of a kilo": the article after a bare fraction is not "per" (it read as ₹0.50 a kilo).
      // "50 a kilo" (a rate) keeps its "a": only a fraction word said alone is followed this way.
      if (quarters || (i - start === 1 && lex.fractions.has(words[start]) && value < 1)) {
        if (words[i] === 'of' && ARTICLES.has(words[i + 1] ?? '')) i += 2;
        else if (ARTICLES.has(words[i] ?? '')) i += 1;
      }
      continue;
    }
    const unit = lookupUnit(w, lex);
    if (unit) out.push({ type: 'unit', unit, text: w });
    else if (lex.currency.has(w)) out.push({ type: 'cur', text: w });
    else if (lex.per.has(w)) out.push({ type: 'per', text: w });
    else out.push({ type: 'word', text: w });
    i++;
  }
  return out;
}

// English only: in Hindi "aur" usually starts the next item ("chawal 2 aur aadha kilo cheeni"),
// and Hindi speakers say "dhai", "saadhe teen" for these amounts.
const AND_WORDS = new Set(['and']);
const ARTICLES = new Set(['a', 'an']);
const QUARTERS = new Set(['paav', 'pav', 'pao', 'पाव', 'quarter', 'quarters', 'పావు', 'pavu']);

/** "maggi do paav kilo jeera": two Maggi, then a quarter kilo of cumin. */
function quarterOfNextItem(words: string[], start: number, at: number, count: number, lex: Lexicon): boolean {
  const before = words[start - 1];
  return count > 1 && !words[at].startsWith('quarter') && before !== undefined && !ITEM_START.has(before)
    && lookupUnit(words[at + 1] ?? '', lex) !== null && words[at + 2] !== undefined;
}

/** "and a half" / "and half" / "and a quarter" right after a whole number: the fraction to add. */
function andFraction(words: string[], at: number, lex: Lexicon): { value: number; length: number } | null {
  if (!AND_WORDS.has(words[at] ?? '')) return null;
  let j = at + 1;
  if (ARTICLES.has(words[j] ?? '')) j++;
  const f = words[j];
  if (f === undefined || !lex.fractions.has(f)) return null;
  const v = lex.fractions.get(f)!;
  // Only true fractions ("half", "quarter", "aadha", "paav"), never "dedh" (1½) or "dhai" (2½).
  if (v >= 1) return null;
  return { value: v, length: j - at + 1 };
}

/** Convenience: parse a phrase that should be a single number. */
export function parseSpokenNumber(phrase: string, lex: Lexicon): number | null {
  const toks = foldNumbers(phrase.split(/\s+/).filter(Boolean), lex);
  const nums = toks.filter((t) => t.type === 'num');
  return nums.length === 1 && toks.length === 1 ? (nums[0] as { value: number }).value : null;
}
