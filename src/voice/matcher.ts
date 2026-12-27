/**
 * Fuzzy matching across scripts. Every candidate (product alias, customer
 * name, spoken word) is reduced to a Latin "phonetic key" so that "चावल",
 * "chawal" and "chaaval" compare as near-identical strings.
 */

/** Offsets inside an ISCII-derived Unicode block (Devanagari, Bengali, Tamil, Telugu share a layout). */
const VOWELS: Record<number, string> = {
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ii', 0x09: 'u', 0x0a: 'uu', 0x0b: 'ri', 0x0d: 'e', 0x0e: 'e',
  0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au',
};
const CONSONANTS: Record<number, string> = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng', 0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'ny',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n', 0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n',
  0x29: 'n', 0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm', 0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l',
  0x33: 'l', 0x34: 'zh', 0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
  // Nukta forms (Devanagari 0958–095F, Bengali 09DC–09DF)
  0x58: 'k', 0x59: 'kh', 0x5a: 'g', 0x5b: 'z', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y',
};
const MATRAS: Record<number, string> = {
  0x3e: 'aa', 0x3f: 'i', 0x40: 'ii', 0x41: 'u', 0x42: 'uu', 0x43: 'ri', 0x44: 'rii', 0x45: 'e', 0x46: 'e',
  0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au', 0x57: 'au',
};
const VIRAMA = 0x4d;
const BLOCKS = [0x0900, 0x0980, 0x0b80, 0x0c00, 0x0a80, 0x0c80, 0x0d00];

function blockOf(cp: number): number | null {
  for (const b of BLOCKS) if (cp >= b && cp < b + 0x80) return b;
  return null;
}

/** Rough Indic → Latin transliteration, good enough for fuzzy matching. */
export function transliterate(text: string): string {
  const chars = [...text.normalize('NFC')];
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const cp = chars[i].codePointAt(0)!;
    const block = blockOf(cp);
    if (block === null) {
      out += chars[i];
      continue;
    }
    const off = cp - block;
    if (block === 0x0980 && cp === 0x09ce) {
      out += 't';
      continue;
    }
    if (CONSONANTS[off] !== undefined) {
      out += CONSONANTS[off];
      const nextCp = chars[i + 1]?.codePointAt(0);
      const nextOff = nextCp !== undefined && blockOf(nextCp) === block ? nextCp - block : -1;
      const nextIsNukta = nextOff === 0x3c;
      const afterNukta = nextIsNukta ? chars[i + 2]?.codePointAt(0) : nextCp;
      const effOff = afterNukta !== undefined && blockOf(afterNukta) === block ? afterNukta - block : -1;
      if (nextIsNukta) i++;
      if (MATRAS[effOff] === undefined && effOff !== VIRAMA) {
        // Inherent vowel, dropped at word end (schwa deletion).
        const endsWord = effOff === -1 && (afterNukta === undefined || !/\p{L}|\p{M}/u.test(String.fromCodePoint(afterNukta)));
        if (!endsWord) out += 'a';
      }
      continue;
    }
    if (VOWELS[off] !== undefined) out += VOWELS[off];
    else if (MATRAS[off] !== undefined) out += MATRAS[off];
    else if (off === 0x01 || off === 0x02) out += 'n';
    else if (off === 0x03) out += 'h';
    // virama, nukta and other signs produce nothing
  }
  return out;
}

/** Collapse spelling variation: aa→a, ee→i, w→v, aspiration, doubled letters. */
export function phoneticKey(text: string): string {
  let s = transliterate(text).toLowerCase();
  s = s.replace(/[^a-z]/g, '');
  s = s
    .replace(/aa/g, 'a')
    .replace(/ee|ii|ie/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/ou|au/g, 'o')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/ck/g, 'k')
    .replace(/chh/g, 'ch')
    .replace(/([kgtdbp])h/g, '$1')
    .replace(/sh/g, 's')
    .replace(/y$/g, 'i');
  return s.replace(/(.)\1+/g, '$1');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Similarity 0..1 between two phonetic keys. A heard word that starts with the
 * candidate (Rameshko, rameshki, kilolu) scores high, since Indic languages
 * attach case suffixes to names and nouns.
 */
/** Generic heads of compound names: "jeedipappu" (cashew) and "kandipappu" (toor dal) differ only in the first part. */
const GENERIC_TAILS = ['pappu', 'paruppu', 'pindi', 'maavu', 'daal', 'nune', 'ennai', 'podi', 'powder', 'masala'];
let tailKeys: string[] | null = null;

export function keySimilarity(heard: string, candidate: string): number {
  if (!heard || !candidate) return 0;
  if (heard === candidate) return 1;
  tailKeys ??= [...new Set(GENERIC_TAILS.map((t) => phoneticKey(t)).filter((k) => k.length >= 3))];
  for (const tail of tailKeys) {
    if (heard.length > tail.length + 1 && candidate.length > tail.length + 1 && heard.endsWith(tail) && candidate.endsWith(tail)) {
      const h = heard.slice(0, -tail.length);
      const c = candidate.slice(0, -tail.length);
      if (h !== c) return keySimilarity(h, c);
    }
  }
  const base = 1 - levenshtein(heard, candidate) / Math.max(heard.length, candidate.length);
  if (candidate.length >= 4 && heard.startsWith(candidate) && heard.length - candidate.length <= 4) {
    return Math.max(base, 0.92 - 0.02 * (heard.length - candidate.length));
  }
  // Very short keys are only trusted on an exact match.
  if (Math.min(heard.length, candidate.length) <= 2) return base >= 1 ? 1 : 0;
  // A short word that is another word minus its first sound is a different word: "anda" (egg) is not "kanda" (onion).
  if (candidate.length <= 6 && candidate.length === heard.length + 1 && candidate.endsWith(heard)) return Math.max(0, base - 0.25);
  return base;
}

export interface FuzzyCandidate<T> {
  value: T;
  keys: string[];
}

export interface FuzzyResult<T> {
  value: T;
  score: number;
}

/** Score every candidate against a phrase; returns results sorted best-first. */
export function rankCandidates<T>(phrase: string, candidates: FuzzyCandidate<T>[]): FuzzyResult<T>[] {
  const key = phoneticKey(phrase);
  if (!key) return [];
  const results: FuzzyResult<T>[] = [];
  for (const c of candidates) {
    let best = 0;
    for (const k of c.keys) best = Math.max(best, keySimilarity(key, k));
    if (best > 0) results.push({ value: c.value, score: best });
  }
  return results.sort((a, b) => b.score - a.score);
}

/** All contiguous n-grams (1..maxN words) of a word list, longest first. */
export function ngrams(words: string[], maxN = 3): { text: string; start: number; end: number }[] {
  const grams: { text: string; start: number; end: number }[] = [];
  for (let n = Math.min(maxN, words.length); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) grams.push({ text: words.slice(i, i + n).join(' '), start: i, end: i + n });
  }
  return grams;
}

/**
 * Case endings that Indian scripts write joined to the word: Marathi "रमेशच्या", "तेलाचा",
 * Bengali "তেলের", Tamil "ரமேஷுக்கு", Telugu "రమేష్కి". Longest first.
 */
const NATIVE_ENDINGS = [
  'ाच्या', 'च्या', 'ाचा', 'ाची', 'ाचे', 'चा', 'ची', 'चे', 'कडून', 'कडे', 'ला', 'ने', 'ना', 'वर',
  'ের', 'এর', 'কে', 'তে', 'র',
  'வுக்கு', 'ுக்கு', 'க்கு', 'ுடைய', 'ோட', 'ுட', 'ில்', 'ை',
  'గారికి', 'గారి', 'కి', 'కు', 'ని', 'తో', 'లో',
];
/** "लक्ष्मीताईंनी", "रमेशभाऊंची": a respectful word joined to the name, with its case ending. */
const HONORIFIC = /(?:ताई|भाऊ|काका|काकू|आजी)(?:ं?(?:नी|ना|ची|चा|चे|च्या|कडे|कडून))?$/u;
const INDIC = /[ऀ-෿]/u;

/** The word without a joined case ending, or null when it has none (only for Indian scripts). */
export function nativeStem(word: string): string | null {
  if (!INDIC.test(word) || word.includes(' ')) return null;
  const plain = word.replace(HONORIFIC, '');
  if (plain !== word && [...plain].length >= 3) return plain;
  for (const e of NATIVE_ENDINGS) {
    if (word.endsWith(e) && [...word.slice(0, -e.length)].length >= 2) return word.slice(0, -e.length);
  }
  return null;
}


/**
 * Other readings of a person's name where a script has no letter for the sound: Bengali writes v as ভ
 * ("ভেঙ্কট"), Tamil writes s as ச ("சௌரவ்") and ksh as ட்ச ("லட்சுமி"). For names only, never products.
 */
export function nativeNameSpellings(text: string | null): string[] {
  if (!text) return [];
  const other = text
    .replace(/ভ/gu, 'v')
    .replace(/(^| )ச/gu, '$1ஸ')
    .replace(/ட்ச/gu, 'க்ஷ');
  return other === text ? [] : [other];
}
