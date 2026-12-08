import type { Bill, BillItem, DraftBill, PaymentMethod, Unit } from '../types';
import { newId } from '../utils/id';
import { lineTotal } from '../utils/money';

/** Hard limits that keep a mis-heard number from producing an absurd bill. */
export const LIMITS = {
  maxQtyMilli: 10_000_000, // 10,000 units
  maxRatePaise: 10_000_000, // ₹1,00,000 per unit
  maxItems: 100,
};

export type BillingErrorCode =
  | 'INVALID_QTY'
  | 'INVALID_RATE'
  | 'INVALID_DISCOUNT'
  | 'DISCOUNT_EXCEEDS_SUBTOTAL'
  | 'ITEM_NOT_FOUND'
  | 'EMPTY_BILL'
  | 'TOO_MANY_ITEMS';

export class BillingError extends Error {
  constructor(public code: BillingErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'BillingError';
  }
}

export function emptyDraft(now: number): DraftBill {
  return { id: newId('bill'), items: [], discountPaise: 0, createdAt: now };
}

export function validateQty(qtyMilli: number): void {
  if (!Number.isInteger(qtyMilli) || qtyMilli <= 0 || qtyMilli > LIMITS.maxQtyMilli) throw new BillingError('INVALID_QTY');
}

export function validateRate(ratePaise: number): void {
  if (!Number.isInteger(ratePaise) || ratePaise < 0 || ratePaise > LIMITS.maxRatePaise) throw new BillingError('INVALID_RATE');
}

export function subtotalOf(items: BillItem[]): number {
  return items.reduce((sum, it) => sum + it.totalPaise, 0);
}

export interface Totals {
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  itemCount: number;
}

export function totalsOf(draft: Pick<DraftBill, 'items' | 'discountPaise'>): Totals {
  const subtotalPaise = subtotalOf(draft.items);
  const discountPaise = Math.min(draft.discountPaise, subtotalPaise);
  return { subtotalPaise, discountPaise, totalPaise: subtotalPaise - discountPaise, itemCount: draft.items.length };
}

/**
 * The exact content of a draft: every line (product, quantity, rate, total)
 * and the discount. A confirmation stores the fingerprint of the bill it
 * asked about and applies only while the bill still has it.
 */
export function draftFingerprint(draft: Pick<DraftBill, 'id' | 'items' | 'discountPaise'>): string {
  const lines = draft.items.map((i) => [i.id, i.productId ?? i.name, i.qtyMilli, i.unit, i.ratePaise, i.totalPaise].join(':'));
  return `${draft.id}|${lines.join(',')}|${draft.discountPaise}|${totalsOf(draft).totalPaise}`;
}

export interface NewItem {
  productId: string | null;
  name: string;
  qtyMilli: number;
  unit: Unit;
  ratePaise: number;
  /** When given (a spoken line total), it wins over qty × rate. */
  totalPaise?: number;
  uncertain?: boolean;
  rateFrom?: BillItem['rateFrom'];
  variant?: string;
}

export function makeItem(input: NewItem): BillItem {
  validateQty(input.qtyMilli);
  validateRate(input.ratePaise);
  const totalPaise = input.totalPaise ?? lineTotal(input.qtyMilli, input.ratePaise);
  if (!Number.isInteger(totalPaise) || totalPaise < 0) throw new BillingError('INVALID_RATE');
  return {
    id: newId('item'),
    productId: input.productId,
    name: input.name,
    qtyMilli: input.qtyMilli,
    unit: input.unit,
    ratePaise: input.ratePaise,
    totalPaise,
    ...(input.uncertain ? { uncertain: true } : {}),
    ...(input.rateFrom ? { rateFrom: input.rateFrom } : {}),
    ...(input.variant ? { variant: input.variant } : {}),
  };
}

/** Clamp discount after item changes so the payable amount never goes negative. */
function settle(draft: DraftBill): DraftBill {
  const subtotal = subtotalOf(draft.items);
  return draft.discountPaise > subtotal ? { ...draft, discountPaise: subtotal } : draft;
}

export function addItem(draft: DraftBill, input: NewItem): { draft: DraftBill; item: BillItem } {
  if (draft.items.length >= LIMITS.maxItems) throw new BillingError('TOO_MANY_ITEMS');
  const item = makeItem(input);
  return { draft: { ...draft, items: [...draft.items, item] }, item };
}

export function findItem(draft: DraftBill, itemId: string): BillItem {
  const it = draft.items.find((i) => i.id === itemId);
  if (!it) throw new BillingError('ITEM_NOT_FOUND');
  return it;
}

export function findItemByProduct(draft: DraftBill, productId: string | null, name?: string): BillItem | undefined {
  if (productId) {
    const matches = draft.items.filter((i) => i.productId === productId);
    return matches[matches.length - 1];
  }
  if (name) return draft.items.find((i) => i.name.toLowerCase() === name.toLowerCase());
  return undefined;
}

export function removeItem(draft: DraftBill, itemId: string): DraftBill {
  findItem(draft, itemId);
  return settle({ ...draft, items: draft.items.filter((i) => i.id !== itemId) });
}

/** Change quantity, keeping the unit rate. */
export function updateQty(draft: DraftBill, itemId: string, qtyMilli: number, unit?: Unit): DraftBill {
  validateQty(qtyMilli);
  findItem(draft, itemId);
  return settle({
    ...draft,
    items: draft.items.map((i) =>
      i.id === itemId ? { ...i, qtyMilli, unit: unit ?? i.unit, totalPaise: lineTotal(qtyMilli, i.ratePaise) } : i,
    ),
  });
}

/** Change unit rate, keeping the quantity. */
export function updateRate(draft: DraftBill, itemId: string, ratePaise: number): DraftBill {
  validateRate(ratePaise);
  findItem(draft, itemId);
  return settle({
    ...draft,
    // A rate said on purpose: no longer worked out from an amount.
    items: draft.items.map((i) => {
      if (i.id !== itemId) return i;
      const next = { ...i, ratePaise, totalPaise: lineTotal(i.qtyMilli, ratePaise) };
      delete next.rateFrom;
      return next;
    }),
  });
}

export function markItemsCertain(draft: DraftBill, itemIds: string[]): DraftBill {
  const set = new Set(itemIds);
  return {
    ...draft,
    items: draft.items.map((i) => {
      if (!set.has(i.id) || !i.uncertain) return i;
      const rest = { ...i };
      delete rest.uncertain;
      return rest;
    }),
  };
}

export function setDiscount(draft: DraftBill, discountPaise: number): DraftBill {
  if (!Number.isInteger(discountPaise) || discountPaise < 0) throw new BillingError('INVALID_DISCOUNT');
  if (discountPaise > subtotalOf(draft.items)) throw new BillingError('DISCOUNT_EXCEEDS_SUBTOTAL');
  return { ...draft, discountPaise };
}

/** Percentage discount rounded half-up to the nearest paisa. */
export function percentDiscount(draft: DraftBill, percent: number): number {
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) throw new BillingError('INVALID_DISCOUNT');
  return Math.round((subtotalOf(draft.items) * percent) / 100);
}

export function finalizeBill(
  draft: DraftBill,
  number: number,
  method: PaymentMethod,
  customerId: string | null,
  now: number,
): Bill {
  if (!draft.items.length) throw new BillingError('EMPTY_BILL');
  const t = totalsOf(draft);
  if (t.totalPaise <= 0) throw new BillingError('EMPTY_BILL');
  return {
    id: draft.id,
    number,
    items: draft.items.map((i) => ({ ...i })),
    subtotalPaise: t.subtotalPaise,
    discountPaise: t.discountPaise,
    totalPaise: t.totalPaise,
    method,
    customerId,
    createdAt: now,
  };
}
