import type { AppData, Bill, MovementKind, PriceChange, PriceSource, Product, StockMovement } from '../types';
import { convertQty } from '../utils/money';
import { newId } from '../utils/id';

/**
 * Stock and price history. Both are append-only: stock on hand is the sum of a
 * product's movements, and a price change is a new record, never an edit.
 */

export function stockOf(movements: StockMovement[], productId: string): number {
  let total = 0;
  for (const m of movements) if (m.productId === productId) total += m.qtyMilli;
  return total;
}

/** Stock on hand for every product that has movements. */
export function stockLevels(movements: StockMovement[]): Map<string, number> {
  const levels = new Map<string, number>();
  for (const m of movements) levels.set(m.productId, (levels.get(m.productId) ?? 0) + m.qtyMilli);
  return levels;
}

export function movement(productId: string, kind: MovementKind, qtyMilli: number, now: number, extra: Partial<StockMovement> = {}): StockMovement {
  return { id: newId('mov'), productId, kind, qtyMilli, createdAt: now, ...extra };
}

export function priceChange(
  productId: string,
  kind: PriceChange['kind'],
  oldPaise: number | null,
  newPaise: number | null,
  source: PriceSource,
  now: number,
): PriceChange {
  return { id: newId('price'), productId, kind, oldPaise, newPaise, source, createdAt: now };
}

/** Price records for every product whose selling or purchase price differs between two catalogue states. */
export function diffPrices(before: Product[], after: Product[], source: PriceSource, now: number): PriceChange[] {
  const old = new Map(before.map((p) => [p.id, p]));
  const out: PriceChange[] = [];
  for (const p of after) {
    const prev = old.get(p.id);
    if (!prev) continue;
    if (prev.ratePaise !== p.ratePaise) out.push(priceChange(p.id, 'selling', prev.ratePaise, p.ratePaise, source, now));
    if ((prev.costPaise ?? null) !== (p.costPaise ?? null)) out.push(priceChange(p.id, 'purchase', prev.costPaise ?? null, p.costPaise ?? null, source, now));
  }
  return out;
}

/** Sale movements for the stock-tracked products on a bill (quantities converted to the product's unit). */
export function saleMovements(products: Product[], bill: Bill, now: number): StockMovement[] {
  const out: StockMovement[] = [];
  for (const item of bill.items) {
    const p = item.productId ? products.find((x) => x.id === item.productId) : undefined;
    if (!p?.trackStock) continue;
    const qty = convertQty(item.qtyMilli, item.unit, p.unit);
    if (qty === null || qty === 0) continue;
    out.push(movement(p.id, 'sale', -qty, now, { billId: bill.id, note: `Bill #${bill.number}` }));
  }
  return out;
}

/** Put back the stock a reversed bill took out. */
export function reversalMovements(data: AppData, bill: Bill, now: number): StockMovement[] {
  return data.movements
    .filter((m) => m.billId === bill.id && m.kind === 'sale')
    .map((m) => movement(m.productId, 'sale_reversal', -m.qtyMilli, now, { billId: bill.id, note: `Reversal of bill #${bill.number}` }));
}
