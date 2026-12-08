import type { Unit } from '../../types';

/**
 * Unit words shared by every language. Speech engines frequently emit English
 * unit words even inside Indic sentences, so these are always active.
 */
export const SHARED_UNITS: Record<string, Unit> = {
  kilo: 'kg',
  kilos: 'kg',
  kg: 'kg',
  kgs: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  gram: 'g',
  grams: 'g',
  gm: 'g',
  gms: 'g',
  g: 'g',
  gr: 'g',
  litre: 'l',
  litres: 'l',
  liter: 'l',
  liters: 'l',
  ltr: 'l',
  l: 'l',
  ml: 'ml',
  millilitre: 'ml',
  packet: 'packet',
  packets: 'packet',
  pkt: 'packet',
  pack: 'packet',
  piece: 'piece',
  pieces: 'piece',
  pc: 'piece',
  pcs: 'piece',
  dozen: 'dozen',
  darjan: 'dozen',
  // Cloth by length.
  metre: 'metre',
  metres: 'metre',
  meter: 'metre',
  meters: 'metre',
  mtr: 'metre',
  mitar: 'metre',
  'मीटर': 'metre',
  'మీటర్': 'metre',
  'மீட்டர்': 'metre',
  'মিটার': 'metre',
  // A medicine strip ("ek patta Dolo").
  strip: 'strip',
  strips: 'strip',
  patta: 'strip',
  patte: 'strip',
  'पत्ता': 'strip',
  'पत्ते': 'strip',
  'स्ट्रिप': 'strip',
  'స్ట్రిప్': 'strip',
  'ஸ்ட்ரிப்': 'strip',
  'স্ট্রিপ': 'strip',
  // Shoes, socks, chappals. Romanised "jodi" is left out: it starts "jodiye" (add it).
  pair: 'pair',
  pairs: 'pair',
  'जोड़ी': 'pair',
  'जोड़ा': 'pair',
  'जोडी': 'pair',
  'జత': 'pair',
  'జతలు': 'pair',
  'ஜோடி': 'pair',
  'জোড়া': 'pair',
  // Loose tablets: a count of pieces, only right after a number ("10 goli"; "bukhar ki goli" names a need).
  goli: 'piece',
  goliyan: 'piece',
  tablet: 'piece',
  tablets: 'piece',
  capsule: 'piece',
  capsules: 'piece',
  'गोली': 'piece',
  'गोलियां': 'piece',
  'गोलियाँ': 'piece',
  'टैबलेट': 'piece',
  'మాత్రలు': 'piece',
  'టాబ్లెట్': 'piece',
  'மாத்திரை': 'piece',
  'गोळी': 'piece',
  'গোলি': 'piece',
};

/** Unit words that count only right after a number: "10 goli" is ten tablets, "bukhar ki goli" asks for a medicine. */
export const COUNT_ONLY_UNITS = new Set(['goli', 'goliyan', 'tablet', 'tablets', 'capsule', 'capsules', 'गोली', 'गोलियां', 'गोलियाँ', 'टैबलेट', 'మాత్రలు', 'టాబ్లెట్', 'மாத்திரை', 'गोळी', 'গোলি']);

export const SHARED_CURRENCY = ['rupaye', 'rupaya', 'rupay', 'rupee', 'rupees', 'rupiya', 'rs', 'inr'];

export const SHARED_PER = ['per', 'prati', 'har', 'each'];
