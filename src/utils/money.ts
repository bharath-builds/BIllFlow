import type { Unit } from '../types';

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
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const fraction = abs % 100;
  const grouped = rupees.toLocaleString('en-IN');
  const body = fraction ? `${grouped}.${String(fraction).padStart(2, '0')}` : grouped;
  return `${negative ? '−' : ''}${withSymbol ? '₹' : ''}${body}`;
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

/** Parse a user-typed rupee amount ("120", "120.5", "₹1,200") into paise. */
export function parseRupeeInput(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return rupeesToPaise(Number(cleaned));
}
