import { cleanCell } from './values';

/** What a spreadsheet column can be imported as. */
export type ImportField = 'name' | 'price' | 'unit' | 'cost' | 'stock' | 'minStock' | 'category' | 'brand' | 'sku' | 'barcode' | 'aliases' | 'tax';

export const FIELD_LABEL: Record<ImportField, string> = {
  name: 'Product name',
  price: 'Selling price',
  unit: 'Unit',
  cost: 'Purchase price',
  stock: 'Opening stock',
  minStock: 'Low-stock level',
  category: 'Category',
  brand: 'Brand',
  sku: 'SKU / item code',
  barcode: 'Barcode',
  aliases: 'Other names',
  tax: 'GST %',
};

export const FIELDS = Object.keys(FIELD_LABEL) as ImportField[];

/** Column headings shops actually use, in English and Indian languages. */
const SYNONYMS: Record<ImportField, string[]> = {
  name: [
    'name', 'product', 'product name', 'item', 'item name', 'items', 'particulars', 'description', 'item description', 'product description',
    'goods', 'article', 'naam', 'saman', 'samaan', 'नाम', 'सामान', 'वस्तु', 'उत्पाद', 'माल', 'పేరు', 'వస్తువు', 'సరుకు', 'பெயர்', 'பொருள்',
    'वस्तूचे नाव', 'नाव', 'নাম', 'পণ্য', 'জিনিস',
  ],
  price: [
    'price', 'selling price', 'sale price', 'rate', 'sp', 's p', 'mrp', 'retail price', 'unit price', 'price per unit', 'amount', 'cost to customer',
    'sales rate', 'selling rate', 'daam', 'dam', 'kimat', 'keemat', 'दाम', 'कीमत', 'मूल्य', 'भाव', 'रेट', 'ధర', 'விலை', 'किंमत', 'দাম', 'মূল্য',
  ],
  unit: ['unit', 'units', 'uom', 'unit of measure', 'measure', 'per', 'sold per', 'pack size', 'packing', 'इकाई', 'यूनिट', 'యూనిట్', 'அலகு', 'একক'],
  cost: [
    'cost', 'cost price', 'cp', 'c p', 'purchase price', 'purchase rate', 'buying price', 'buy price', 'landing price', 'wholesale price', 'kharid',
    'खरीद', 'खरीद मूल्य', 'खरीद दर', 'కొనుగోలు ధర', 'கொள்முதல் விலை', 'खरेदी किंमत', 'ক্রয়মূল্য', 'কেনা দাম',
  ],
  stock: [
    'stock', 'opening stock', 'qty', 'quantity', 'quantity in stock', 'stock qty', 'current stock', 'closing stock', 'balance', 'on hand', 'available',
    'opening qty', 'maal', 'मात्रा', 'स्टॉक', 'స్టాక్', 'పరిమాణం', 'இருப்பு', 'அளவு', 'साठा', 'মজুদ', 'পরিমাণ',
  ],
  minStock: ['min stock', 'minimum stock', 'reorder level', 'reorder', 'low stock', 'alert qty', 'min qty', 'minimum qty', 'reorder qty'],
  category: ['category', 'group', 'type', 'department', 'section', 'class', 'श्रेणी', 'प्रकार', 'వర్గం', 'வகை', 'प्रकार', 'বিভাগ'],
  brand: ['brand', 'company', 'make', 'manufacturer', 'mfr', 'ब्रांड', 'कंपनी', 'బ్రాండ్', 'பிராண்ட்', 'ব্র্যান্ড'],
  sku: ['sku', 'item code', 'product code', 'code', 'article code', 'part no', 'item no', 'sku code'],
  barcode: ['barcode', 'bar code', 'ean', 'ean13', 'upc', 'gtin'],
  aliases: ['other names', 'aliases', 'alias', 'local name', 'local names', 'also called', 'other name', 'hindi name', 'regional name', 'dusra naam', 'दूसरा नाम'],
  tax: ['gst', 'gst %', 'gst rate', 'tax', 'tax %', 'tax rate', 'vat', 'जीएसटी'],
};

export function normHeader(text: string): string {
  return cleanCell(text)
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[^\p{L}\p{M}\p{Nd}%]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const INDEX = new Map<string, ImportField>();
for (const f of FIELDS) for (const s of SYNONYMS[f]) INDEX.set(normHeader(s), f);

/** The field a heading most likely means, or null. */
export function guessField(header: string): ImportField | null {
  const h = normHeader(header);
  if (!h) return null;
  const exact = INDEX.get(h);
  if (exact) return exact;
  // "Selling Price (₹)", "Item Name in Hindi", "MRP Rs" → look for a known phrase inside.
  let best: { f: ImportField; len: number } | null = null;
  for (const [syn, f] of INDEX) {
    if (syn.length < 3) continue;
    if (` ${h} `.includes(` ${syn} `) && (!best || syn.length > best.len)) best = { f, len: syn.length };
  }
  return best?.f ?? null;
}

/** column index → field (or null to ignore). */
export type Mapping = (ImportField | null)[];

/** Suggest a mapping for a heading row: each field goes to at most one column, the first that fits. */
export function suggestMapping(headers: string[]): Mapping {
  const used = new Set<ImportField>();
  return headers.map((h) => {
    const f = guessField(h);
    if (!f || used.has(f)) return null;
    used.add(f);
    return f;
  });
}

/** Which of the first rows is the heading row: the one whose cells most look like headings. */
export function detectHeaderRow(rows: string[][], scan = 10): number {
  let best = 0;
  let bestScore = 0;
  for (let i = 0; i < Math.min(scan, rows.length); i++) {
    const fields = new Set(rows[i].map(guessField).filter(Boolean));
    const score = fields.size + (fields.has('name') ? 1 : 0);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

/** Problems with a mapping that stop the import (as opposed to row problems). */
export function mappingErrors(mapping: Mapping): string[] {
  const errors: string[] = [];
  const count = new Map<ImportField, number>();
  for (const f of mapping) if (f) count.set(f, (count.get(f) ?? 0) + 1);
  if (!count.get('name')) errors.push('Choose which column has the product name.');
  for (const [f, n] of count) if (n > 1) errors.push(`${FIELD_LABEL[f]} is chosen for ${n} columns. Choose it for one column only.`);
  return errors;
}
