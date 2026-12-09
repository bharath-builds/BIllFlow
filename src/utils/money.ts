import type { CurrencyCode, DiasporaRegion, Unit } from '../types';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  label: string;
  locale: string;
  region: DiasporaRegion;
  regionLabel: string;
  digitalPayLabel: string;
  digitalPayHint: string;
  phonePlaceholder: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyMeta> = {
  INR: {
    code: 'INR',
    symbol: '₹',
    label: 'Indian Rupee (INR)',
    locale: 'en-IN',
    region: 'IN',
    regionLabel: 'India',
    digitalPayLabel: 'UPI',
    digitalPayHint: 'e.g. shopname@okicici',
    phonePlaceholder: '10-digit mobile',
  },
  USD: {
    code: 'USD',
    symbol: '$',
    label: 'US Dollar (USD)',
    locale: 'en-US',
    region: 'US',
    regionLabel: 'United States',
    digitalPayLabel: 'Card / Zelle',
    digitalPayHint: 'Zelle, Venmo or card note (optional)',
    phonePlaceholder: '+1 555 234 5678',
  },
  GBP: {
    code: 'GBP',
    symbol: '£',
    label: 'British Pound (GBP)',
    locale: 'en-GB',
    region: 'UK',
    regionLabel: 'United Kingdom',
    digitalPayLabel: 'Card / Bank',
    digitalPayHint: 'Monzo, Revolut or bank ref (optional)',
    phonePlaceholder: '+44 7700 900123',
  },
  AED: {
    code: 'AED',
    symbol: 'AED ',
    label: 'UAE Dirham (AED)',
    locale: 'en-AE',
    region: 'UAE',
    regionLabel: 'UAE',
    digitalPayLabel: 'Card / Aani',
    digitalPayHint: 'Aani or bank ref (optional)',
    phonePlaceholder: '+971 50 123 4567',
  },
  SGD: {
    code: 'SGD',
    symbol: 'S$',
    label: 'Singapore Dollar (SGD)',
    locale: 'en-SG',
    region: 'SG',
    regionLabel: 'Singapore',
    digitalPayLabel: 'PayNow / Card',
    digitalPayHint: 'PayNow UEN or mobile (optional)',
    phonePlaceholder: '+65 9123 4567',
  },
  CAD: {
    code: 'CAD',
    symbol: 'C$',
    label: 'Canadian Dollar (CAD)',
    locale: 'en-CA',
    region: 'CA',
    regionLabel: 'Canada',
    digitalPayLabel: 'Interac / Card',
    digitalPayHint: 'Interac e-Transfer email (optional)',
    phonePlaceholder: '+1 416 555 0123',
  },
  AUD: {
    code: 'AUD',
    symbol: 'A$',
    label: 'Australian Dollar (AUD)',
    locale: 'en-AU',
    region: 'AU',
    regionLabel: 'Australia',
    digitalPayLabel: 'PayID / Card',
    digitalPayHint: 'PayID email or mobile (optional)',
    phonePlaceholder: '+61 412 345 678',
  },
};

export const CURRENCY_ORDER: CurrencyCode[] = ['INR', 'USD', 'GBP', 'AED', 'SGD', 'CAD', 'AUD'];

export function getCurrencyMeta(currency?: CurrencyCode): CurrencyMeta {
  return CURRENCIES[currency ?? 'INR'] ?? CURRENCIES.INR;
}

export function currencySymbol(currency?: CurrencyCode): string {
  return getCurrencyMeta(currency).symbol.trim();
}

export function digitalMethodLabel(currency?: CurrencyCode): string {
  return getCurrencyMeta(currency).digitalPayLabel;
}

/** Convert rupees (possibly fractional) to integer paise using half-up rounding. */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) throw new Error('Invalid amount');
  // toFixed removes binary noise such as 1.005 * 100 = 100.49999…
  return Math.round(Number((rupees * 100).toFixed(6)));
}

/** Line total in paise from a milli-quantity and a per-unit rate. Half-up rounding. */
export function lineTotal(qtyMilli: number, ratePaise: number): number {
  return Math.round((qtyMilli * ratePaise) / 1000);
}

/** Per-unit rate in paise from a line total and a milli-quantity. */
export function rateFromTotal(totalPaise: number, qtyMilli: number): number {
  if (qtyMilli <= 0) throw new Error('Quantity must be positive');
  return Math.round((totalPaise * 1000) / qtyMilli);
}

/** "₹1,234" or "₹1,234.50" using the Indian digit grouping. */
export function formatINR(paise: number, withSymbol = true): string {
  return formatMoney(paise, 'INR', withSymbol);
}

/** Format integer minor units (paise/cents/pence) in the shop's active currency. */
export function formatMoney(minorUnits: number, currency: CurrencyCode = 'INR', withSymbol = true): string {
  const meta = getCurrencyMeta(currency);
  const negative = minorUnits < 0;
  const abs = Math.abs(minorUnits);
  const major = Math.floor(abs / 100);
  const fraction = abs % 100;
  const grouped = major.toLocaleString(meta.locale);
  const body = fraction ? `${grouped}.${String(fraction).padStart(2, '0')}` : grouped;
  return `${negative ? '−' : ''}${withSymbol ? meta.symbol : ''}${body}`;
}

/** Plain spoken amount, e.g. "665" or "665.50" — used inside voice responses. */
export function spokenAmount(paise: number): string {
  const rupees = Math.floor(Math.abs(paise) / 100);
  const fraction = Math.abs(paise) % 100;
  return fraction ? `${rupees}.${String(fraction).padStart(2, '0')}` : String(rupees);
}

export function formatQty(qtyMilli: number): string {
  const value = qtyMilli / 1000;
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)));
}

export const UNIT_LABEL: Record<Unit, string> = {
  kg: 'kg',
  g: 'g',
  l: 'L',
  ml: 'ml',
  packet: 'pkt',
  piece: 'pc',
  dozen: 'dozen',
  metre: 'm',
  strip: 'strip',
  pair: 'pair',
};

/** Words used when speaking units back in Hinglish / English. */
export const UNIT_SPOKEN: Record<Unit, string> = {
  kg: 'kilo',
  g: 'gram',
  l: 'litre',
  ml: 'ml',
  packet: 'packet',
  piece: 'piece',
  dozen: 'dozen',
  metre: 'metre',
  strip: 'strip',
  pair: 'pair',
};

/**
 * Convert a quantity spoken in one unit into the product's base unit when the
 * two are compatible (grams → kg, ml → litres). Returns null if incompatible.
 */
export function convertQty(qtyMilli: number, from: Unit, to: Unit): number | null {
  if (from === to) return qtyMilli;
  if (from === 'g' && to === 'kg') return Math.round(qtyMilli / 1000);
  if (from === 'kg' && to === 'g') return qtyMilli * 1000;
  if (from === 'ml' && to === 'l') return Math.round(qtyMilli / 1000);
  if (from === 'l' && to === 'ml') return qtyMilli * 1000;
  if (from === 'dozen' && to === 'piece') return qtyMilli * 12;
  // A medicine "patta" is the packet a chemist sells tablets in.
  if ((from === 'strip' && to === 'packet') || (from === 'packet' && to === 'strip')) return qtyMilli;
  return null;
}

/** Parse a user-typed money amount ("120", "120.5", "₹1,200", "$12.50") into minor units. */
export function parseRupeeInput(input: string): number | null {
  const cleaned = input.replace(/^(?:AED|S\$|C\$|A\$)/i, '').replace(/[₹$£,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return rupeesToPaise(Number(cleaned));
}
