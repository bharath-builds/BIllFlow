import type { Token } from './numbers';

/**
 * Sizes and colours said with an item, for clothing and other shops:
 * "shirt XL", "jeans 32 size", "chappal 8 number", "neeli saree", "blue pen".
 * They are taken out before quantities are read (so "32" is never 32 pieces)
 * and kept on the bill line, where the same product in another size is another line.
 * Grocery and medical shops never use this.
 */

/** Marks a token that carries a size; never a product word, never a quantity. */
const MARK = '\u27EAv:';
export const isVariantToken = (t: Token | undefined): boolean => !!t && t.type === 'word' && t.text.startsWith(MARK);
const mark = (label: string): Token => ({ type: 'word', text: `${MARK}${label}` });
/** The size a marked token carries. */
export const variantLabel = (t: Token): string | null => (isVariantToken(t) ? t.text.slice(MARK.length) : null);

const SIZE_WORDS = new Set(['size', 'saiz', 'sise', 'साइज', 'साइज़', 'सайз', 'సైజ్', 'సైజు', 'சைஸ்', 'সাইজ', 'माप', 'naap', 'nap']);
/** "8 number" for shoes; only next to a number. */
const NUMBER_WORDS = new Set(['number', 'no', 'nambar', 'nambr', 'नंबर', 'नम्बर', 'నంబర్', 'நம்பர்', 'নম্বর']);
const LETTER: Record<string, string> = {
  xs: 'XS', s: 'S', m: 'M', l: 'L', xl: 'XL', xxl: 'XXL', xxxl: 'XXXL', '2xl': 'XXL', '3xl': 'XXXL',
  small: 'S', medium: 'M', large: 'L', chhota: 'S', bada: 'L', free: 'Free size', freesize: 'Free size',
  'स्मॉल': 'S', 'मीडियम': 'M', 'लार्ज': 'L', 'एक्सएल': 'XL', 'ఎక్స్ఎల్': 'XL', 'మీడియం': 'M', 'லார்ஜ்': 'L', 'மீடியம்': 'M',
};
/** Said on their own, these can only be a size. */
const STANDALONE = new Set(['xs', 'xl', 'xxl', 'xxxl', 'freesize', 'एक्सएल', 'ఎక్స్ఎల్']);

const COLOUR: Record<string, string> = {};
const colour = (name: string, words: string[]) => words.forEach((w) => (COLOUR[w] = name));
colour('red', ['red', 'lal', 'laal', 'लाल', 'ఎరుపు', 'ఎర్ర', 'ఎర్రటి', 'சிவப்பு', 'লাল']);
colour('blue', ['blue', 'neela', 'neeli', 'neele', 'nila', 'nili', 'नीला', 'नीली', 'नीले', 'నీలం', 'నీలి', 'நீலம்', 'নীল', 'निळा', 'निळी']);
colour('black', ['black', 'kala', 'kaala', 'kali', 'kaali', 'kale', 'kaale', 'काला', 'काली', 'काले', 'నలుపు', 'నల్ల', 'నల్లటి', 'கருப்பு', 'কালো', 'काळा', 'काळी']);
colour('white', ['white', 'safed', 'safaid', 'sufaid', 'सफेद', 'सफ़ेद', 'తెలుపు', 'తెల్ల', 'తెల్లటి', 'வெள்ளை', 'সাদা', 'पांढरा', 'पांढरी']);
colour('green', ['green', 'hara', 'hari', 'hare', 'हरा', 'हरी', 'हरे', 'ఆకుపచ్చ', 'பச்சை', 'সবুজ', 'हिरवा', 'हिरवी']);
colour('yellow', ['yellow', 'peela', 'peeli', 'peele', 'pila', 'pili', 'पीला', 'पीली', 'మంజల్', 'மஞ்சள்', 'হলুদ', 'पिवळा']);
colour('pink', ['pink', 'gulabi', 'गुलाबी', 'పింక్', 'பிங்க்', 'গোলাপি']);
colour('grey', ['grey', 'gray', 'स्लेटी', 'ग्रे', 'గ్రే', 'சாம்பல்']);
colour('maroon', ['maroon', 'मैरून', 'మెరూన్']);
colour('brown', ['brown', 'bhura', 'भूरा', 'బ్రౌన్', 'பழுப்பு']);
colour('orange', ['orange', 'narangi', 'नारंगी', 'ऑरेंज', 'ఆరెంజ్']);
colour('navy', ['navy']);
colour('cream', ['cream', 'क्रीम']);
colour('golden', ['golden', 'sunehra', 'सुनहरा', 'గోల్డెన్']);

type Match = (words: string[]) => { productId: string | null; score: number; matchedText: string };

/** The letter size a token stands for ("xl", "L" read as litre), if any. */
function letterOf(t: Token | undefined): string | null {
  if (!t || (t.type !== 'word' && t.type !== 'unit')) return null;
  return LETTER[t.text] ?? null;
}

/** Replace each size said ("XL", "32 size", "size 32", "8 number") with one marked token. */
export function markSizes(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const next = tokens[i + 1];
    const prev = out[out.length - 1];
    const isSize = t.type === 'word' && SIZE_WORDS.has(t.text);
    const isNumberWord = t.type === 'word' && NUMBER_WORDS.has(t.text);
    if (isSize || isNumberWord) {
      // "32 size", "XL size", "8 number": the size came first.
      if (prev?.type === 'num') {
        out.pop();
        out.push(mark(`size ${prev.text}`));
        continue;
      }
      const before = isSize ? letterOf(prev) : null;
      if (before) {
        out.pop();
        out.push(mark(before));
        continue;
      }
      // "size 32", "size XL", "number 8".
      if (next?.type === 'num') {
        out.push(mark(`size ${next.text}`));
        i++;
        continue;
      }
      const after = isSize ? letterOf(next) : null;
      if (after) {
        out.push(mark(after));
        i++;
        continue;
      }
      if (isSize) continue; // "size" alone says nothing
    }
    if (t.type === 'word' && STANDALONE.has(t.text)) {
      out.push(mark(LETTER[t.text]));
      continue;
    }
    out.push(t);
  }
  return out;
}

/**
 * Colour words among an item's name words, unless they are part of a product's own
 * name ("red label", "kala namak", "hari mirch").
 */
export function variantWords(nameWords: string[], match: Match): { rest: string[]; colours: string[] } {
  const colours: string[] = [];
  const rest: string[] = [];
  nameWords.forEach((w, i) => {
    const c = COLOUR[w];
    if (!c) return rest.push(w);
    const inName = (a: string | undefined, b: string | undefined) => {
      if (!a || !b) return false;
      const m = match([a, b]);
      return m.productId !== null && m.score >= 1 && m.matchedText === `${a} ${b}`;
    };
    if (inName(w, nameWords[i + 1]) || inName(nameWords[i - 1], w)) return rest.push(w);
    if (!colours.includes(c)) colours.push(c);
  });
  return { rest, colours };
}

