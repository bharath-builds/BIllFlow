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
const TWO_WORDS = new Set(['do', 'दो']);
const ITEM_START = new Set([',', 'aur', 'और', 'and', 'or']);

function wordValue(word: string, next: string | undefined, lex: Lexicon, prev?: string): number | null {
  if (DIGITS.test(word)) return Number(word);
  const startsItem = TWO_WORDS.has(word) && next !== undefined && (prev === undefined || ITEM_START.has(prev));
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
      const v = wordValue(word, next, lex, i > 0 ? words[i - 1] : undefined);
      if (v === null) break;
      const isDigits = DIGITS.test(word);
      // A fused word for round hundreds or thousands (एकशे, இருநூற்று, இரண்டாயிரத்து) works like a multiplier: tens may follow.
      const round = !isDigits && v >= 100 && (v % 1000 === 0 || (v < 1000 && v % 100 === 0));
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
      const value = total + (current ?? 0) + prefix;
      out.push({ type: 'num', value, text: words.slice(start, i).join(' '), spokenWord });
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

/** Convenience: parse a phrase that should be a single number. */
export function parseSpokenNumber(phrase: string, lex: Lexicon): number | null {
  const toks = foldNumbers(phrase.split(/\s+/).filter(Boolean), lex);
  const nums = toks.filter((t) => t.type === 'num');
  return nums.length === 1 && toks.length === 1 ? (nums[0] as { value: number }).value : null;
}
