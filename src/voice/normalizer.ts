/**
 * Text normalisation shared by the parser and the matcher.
 * Turns raw recogniser or keyboard output into a predictable token stream.
 */

/** Zero codepoints of the Indic digit blocks we normalise to ASCII. */
const DIGIT_ZEROS = [
  0x0966, // Devanagari (Hindi, Marathi)
  0x09e6, // Bengali
  0x0be6, // Tamil
  0x0c66, // Telugu
  0x0ae6, // Gujarati
  0x0a66, // Gurmukhi
  0x0ce6, // Kannada
  0x0d66, // Malayalam
];

export function normalizeDigits(text: string): string {
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const zero = DIGIT_ZEROS.find((z) => cp >= z && cp <= z + 9);
    out += zero === undefined ? ch : String(cp - zero);
  }
  return out;
}

const VULGAR: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };

export function normalize(raw: string): string {
  let s = raw.normalize('NFC').toLowerCase();
  s = s.replace(/[‌‍]/g, '');
  s = normalizeDigits(s);
  // "½ kg", "1½", "1/2 kg", "2 1/2": a written fraction, not "1 per 2".
  s = s.replace(/(\d{1,2})?\s*([½¼¾])/g, (_m, whole: string | undefined, f: string) => ` ${Number(whole ?? 0) + VULGAR[f]} `);
  s = s.replace(/(?<![\d/.])(?:(\d{1,2})\s+)?(1\s*\/\s*2|1\s*\/\s*4|3\s*\/\s*4)(?!\s*[\d/])/g, (_m, whole: string | undefined, f: string) => {
    const [a, b] = f.split('/').map(Number);
    return ` ${Number(whole ?? 0) + a / b} `;
  });
  // Telugu joins amounts to the unit: "కిలోన్నర" (a kilo and a half), "అరకిలో" (half a kilo).
  s = s.replace(/(?<!\p{L})(కిలో|kilo)(?:న్నర|నర|nnara|nara)(?![\p{L}\p{M}])/gu, ' 1.5 $1 ');
  s = s.replace(/(?<!\p{L})(అర|పావు|ముప్పావు|ara|pavu|muppavu)(కిలో|kilo|డజ|dajan|dozen)/gu, '$1 $2');
  // Indian digit grouping: 1,200 or 1,00,000 → 1200 / 100000.
  s = s.replace(/(\d),(?=\d{2,3}\b)/g, '$1');
  s = s.replace(/(\d),(?=\d{2},\d{3}\b)/g, '$1');
  s = s.replace(/₹/g, ' rupaye ');
  s = s.replace(/\brs\.?(?=\s|\d|$)/g, ' rupaye ');
  s = s.replace(/%/g, ' percent ');
  s = s.replace(/\s*\/\s*/g, ' per ');
  // Glue splitting: "2kg" → "2 kg", "rs180" → "rs 180". Keep decimals intact.
  s = s.replace(/(\d)(?=[^\d\s.,])/g, '$1 ');
  s = s.replace(/([^\d\s.,])(?=\d)/g, '$1 ');
  // Sentence and list separators become an explicit comma token.
  s = s.replace(/[,;।॥|\n]+/g, ' , ');
  // Dots that are not decimal points.
  s = s.replace(/(?<!\d)\.|\.(?!\d)/g, ' ');
  s = s.replace(/(\p{L})['’]s(?!\p{L})/gu, '$1'); // Ravi's → ravi, today's → today
  s = s.replace(/['‘’](?=\p{L})/gu, ''); // today's → todays
  s = s.replace(/[?!"'“”‘’()[\]{}:*_~`<>=+@#^&\\-]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

export function tokenize(normalized: string): string[] {
  return normalized.split(' ').filter(Boolean);
}

/** True when the string contains Indic-script characters. */
export function isNativeScript(s: string): boolean {
  return /\p{Script=Devanagari}|\p{Script=Bengali}|\p{Script=Tamil}|\p{Script=Telugu}|\p{Script=Gujarati}|\p{Script=Gurmukhi}|\p{Script=Kannada}|\p{Script=Malayalam}/u.test(s);
}

/**
 * Does `text` contain `phrase` as a whole-word sequence? Native-script phrases
 * also match as a prefix of a word, since Telugu, Tamil and Bengali attach
 * suffixes (ఖాతాలో, கணக்கில்) to the stem.
 */
export function containsPhrase(text: string, phrase: string): boolean {
  if (!phrase) return false;
  const padded = ` ${text} `;
  if (padded.includes(` ${phrase} `)) return true;
  if (isNativeScript(phrase)) return padded.includes(` ${phrase}`);
  return false;
}

export function findPhrase(text: string, phrases: string[]): string | null {
  for (const p of phrases) if (containsPhrase(text, p)) return p;
  return null;
}

/** Remove the first occurrence of a phrase from text (word aligned). */
export function stripPhrase(text: string, phrase: string): string {
  const padded = ` ${text} `;
  const idx = padded.indexOf(` ${phrase}`);
  if (idx === -1) return text;
  let end = idx + phrase.length + 1;
  // For native-script prefix matches, drop the attached suffix too.
  while (end < padded.length && padded[end] !== ' ') end++;
  return (padded.slice(0, idx) + padded.slice(end)).replace(/\s+/g, ' ').trim();
}
