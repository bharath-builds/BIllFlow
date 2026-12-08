import type { Unit } from '../types';

/**
 * Turning spreadsheet cells into clean values. Shop files are messy: "₹1,200",
 * "Rs. 60/-", "५०", "60/kg", "5 kgs", "18%". Each parser returns a value or a
 * short reason it could not read the cell.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; reason: string };

const ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0xff10];

/** Indic and full-width digits to ASCII ("५०" → "50", "౬౦" → "60"). */
export function asciiDigits(text: string): string {
  return text.replace(/\p{Nd}/gu, (ch) => {
    const cp = ch.codePointAt(0)!;
    for (const z of ZEROS) if (cp >= z && cp <= z + 9) return String(cp - z);
    return ch;
  });
}

export function cleanCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).normalize('NFC').replace(/\u00a0|\u200b|\ufeff/g, ' ').trim().replace(/\s+/g, ' ');
}

const NUMBER = /^[+-]?\d+(\.\d+)?$/;

function plainNumber(text: string): string {
  return asciiDigits(text)
    .toLowerCase()
    .replace(/(₹|rs\.?|inr|rupees?|रु\.?|रुपये)/g, '')
    .replace(/\/-$/, '')
    .replace(/(\/|per\s).*$/, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();
}

/** A rupee amount to paise. Empty cells give null; negatives and words are errors. */
export function parsePaise(cell: string): Parsed<number | null> {
  const raw = cleanCell(cell);
  if (!raw || raw === '-') return { ok: true, value: null };
  const n = plainNumber(raw);
  if (!NUMBER.test(n)) return { ok: false, reason: `“${raw}” is not an amount` };
  const v = Number(n);
  if (v < 0) return { ok: false, reason: `“${raw}” is negative` };
  if (!/^\d+(\.\d{1,2})?$/.test(n)) return { ok: false, reason: `“${raw}” has more than 2 decimal places` };
  return { ok: true, value: Math.round(v * 100) };
}

const UNIT_WORDS: Record<string, Unit> = {};
const addUnit = (unit: Unit, words: string[]) => words.forEach((w) => (UNIT_WORDS[w] = unit));
addUnit('kg', ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms', 'kilogramme', 'किलो', 'किलोग्राम', 'కిలో', 'కేజీ', 'கிலோ', 'কেজি', 'কিলো']);
addUnit('g', ['g', 'gm', 'gms', 'gr', 'gram', 'grams', 'gramme', 'ग्राम', 'గ్రాము', 'గ్రాములు', 'கிராம்', 'গ্রাম']);
addUnit('l', ['l', 'lt', 'ltr', 'ltrs', 'litre', 'litres', 'liter', 'liters', 'लीटर', 'लिटर', 'లీటర్', 'லிட்டர்', 'লিটার']);
addUnit('ml', ['ml', 'mls', 'millilitre', 'milliliter', 'millilitres', 'मिली']);
addUnit('piece', ['pc', 'pcs', 'piece', 'pieces', 'nos', 'no', 'number', 'unit', 'units', 'each', 'ea', 'pce', 'पीस', 'नग', 'బిళ్ళ', 'பீஸ்', 'পিস']);
addUnit('packet', ['packet', 'packets', 'pkt', 'pkts', 'pack', 'packs', 'pouch', 'sachet', 'box', 'पैकेट', 'ప్యాకెట్', 'பாக்கெட்', 'প্যাকেট']);
addUnit('dozen', ['dozen', 'dozens', 'dz', 'doz', 'darjan', 'दर्जन', 'డజను', 'டஜன்', 'ডজন']);
addUnit('metre', ['m', 'mtr', 'mtrs', 'metre', 'metres', 'meter', 'meters', 'मीटर', 'మీటర్', 'மீட்டர்', 'মিটার']);
addUnit('strip', ['strip', 'strips', 'stp', 'patta', 'पत्ता', 'स्ट्रिप', 'స్ట్రిప్', 'ஸ்ட்ரிப்', 'স্ট্রিপ']);
addUnit('pair', ['pair', 'pairs', 'pr', 'jodi', 'जोड़ी', 'జత', 'ஜோடி', 'জোড়া']);

/**
 * A unit cell. "kg", "Kgs", "किलो" → kg. A pack size such as "500 g" or "1 L"
 * means the item is sold by the pack.
 */
export function parseUnit(cell: string): Parsed<{ unit: Unit; packSize?: string } | null> {
  const raw = cleanCell(cell);
  if (!raw) return { ok: true, value: null };
  const t = asciiDigits(raw).toLowerCase().replace(/\.$/, '');
  if (UNIT_WORDS[t]) return { ok: true, value: { unit: UNIT_WORDS[t] } };
  const pack = /^(\d+(\.\d+)?)\s*([\p{L}\p{M}]+)$/u.exec(t);
  if (pack && UNIT_WORDS[pack[3]]) {
    if (Number(pack[1]) === 1) return { ok: true, value: { unit: UNIT_WORDS[pack[3]] } };
    return { ok: true, value: { unit: 'packet', packSize: raw } };
  }
  return { ok: false, reason: `unit “${raw}” is not known` };
}

/** A quantity, optionally with its unit ("25", "25 kg", "2.5"). In milli-units. */
export function parseQty(cell: string): Parsed<{ qtyMilli: number; unit?: Unit } | null> {
  const raw = cleanCell(cell);
  if (!raw || raw === '-') return { ok: true, value: null };
  const t = asciiDigits(raw).toLowerCase().replace(/,/g, '');
  const m = /^([+-]?\d+(\.\d+)?)\s*([\p{L}\p{M}.]*)$/u.exec(t);
  if (!m) return { ok: false, reason: `“${raw}” is not a quantity` };
  const v = Number(m[1]);
  if (v < 0) return { ok: false, reason: `stock “${raw}” is negative` };
  if (v > 10_000_000) return { ok: false, reason: `stock “${raw}” is too large` };
  const unitWord = m[3].replace(/\.$/, '');
  if (unitWord && !UNIT_WORDS[unitWord]) return { ok: false, reason: `unit “${m[3]}” in “${raw}” is not known` };
  return { ok: true, value: { qtyMilli: Math.round(v * 1000), ...(unitWord ? { unit: UNIT_WORDS[unitWord] } : {}) } };
}

/** GST rate: "5", "5%", "GST 18%" → basis points. */
export function parseTax(cell: string): Parsed<number | null> {
  const raw = cleanCell(cell);
  if (!raw || raw === '-') return { ok: true, value: null };
  const t = asciiDigits(raw).toLowerCase().replace(/gst|%|\s/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { ok: false, reason: `tax “${raw}” is not a percentage` };
  const v = Number(t);
  if (v > 100) return { ok: false, reason: `tax “${raw}” is over 100%` };
  return { ok: true, value: Math.round(v * 100) };
}

/** Other names in one cell: "chawal, चावल; rice | biyyam". */
export function splitNames(cell: string): string[] {
  return cleanCell(cell)
    .split(/[,;|/،]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}
