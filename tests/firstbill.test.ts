import { describe, expect, it } from 'vitest';
import { addDraftProduct } from '../src/assistant/productCreation';
import { createProduct, updateProduct } from '../src/domain/catalog';
import { stockOf } from '../src/domain/inventory';
import { commitCashBill, LedgerError } from '../src/domain/ledger';
import { receiptText } from '../src/domain/receipt';
import { dailySummary } from '../src/domain/reports';
import { dayKey } from '../src/utils/time';
import { createEmptyData } from '../src/data/seed';
import { emptyContext, runText, type ExecState } from '../src/state/executor';
import type { AppData } from '../src/types';

function newShop(): { data: AppData; riceId: string } {
  let data = createEmptyData(1_000, { shopName: 'Lakshmi Stores', lang: 'en', speak: false, onboarded: true, demoMode: false });
  const r = addDraftProduct(data, { name: 'Sona Masoori Rice', unit: 'kg', sellPaise: 6_000, costPaise: 5_000, stockMilli: 10_000 }, 1_000);
  data = r.data;
  data = createProduct(data, { name: 'Tata Salt', unit: 'packet', ratePaise: 2_800, aliases: [] }, 1_000).data;
  return { data, riceId: r.product.id };
}

function say(state: ExecState, ...lines: string[]) {
  let s = state;
  let out = runText(s, lines[0], { now: 2_000 });
  for (const line of lines) {
    out = runText(s, line, { now: 2_000 });
    s = { data: out.data, ctx: out.ctx };
  }
  return out;
}

describe('first real bill (Phase 8)', () => {
  it('a new product starts with its opening stock', () => {
    const { data, riceId } = newShop();
    expect(stockOf(data.movements, riceId)).toBe(10_000);
  });

  it('cancel leaves no sale and no stock movement', () => {
    const { data, riceId } = newShop();
    const out = say({ data, ctx: emptyContext() }, 'sona masoori rice 2 kg', 'cancel bill');
    expect(out.data.bills).toHaveLength(0);
    expect(out.data.movements).toHaveLength(data.movements.length);
    expect(stockOf(out.data.movements, riceId)).toBe(10_000);
  });

  it('cash: saving takes the items out of stock and returns a receipt', () => {
    const { data, riceId } = newShop();
    const out = say({ data, ctx: emptyContext() }, 'sona masoori rice 2 kg', 'cash');
    expect(out.data.bills).toHaveLength(1);
    expect(out.data.bills[0]).toMatchObject({ method: 'cash', totalPaise: 12_000, customerId: null });
    expect(out.result.receiptBillId).toBe(out.data.bills[0].id);
    expect(stockOf(out.data.movements, riceId)).toBe(8_000);
  });

  it('saving the same draft twice creates one sale', () => {
    const { data } = newShop();
    const withItem = say({ data, ctx: emptyContext() }, 'sona masoori rice 2 kg').data;
    const first = commitCashBill(withItem, 3_000);
    // A retry with the old state (same draft id) after the first save landed.
    const retried = { ...withItem, bills: first.data.bills };
    expect(() => commitCashBill(retried, 3_001)).toThrow(LedgerError);
    expect(first.data.bills).toHaveLength(1);
  });

  it('UPI: saved as a UPI bill with no customer, counted in UPI sales', () => {
    const { data } = newShop();
    const out = say({ data, ctx: emptyContext() }, 'tata salt 2 packet', 'upi');
    expect(out.data.bills).toHaveLength(1);
    expect(out.data.bills[0]).toMatchObject({ method: 'upi', totalPaise: 5_600, customerId: null });
    expect(dailySummary(out.data, dayKey(2_000))).toMatchObject({ upiSalesPaise: 5_600, cashSalesPaise: 0 });
    expect(out.data.ledger).toHaveLength(0);
  });

  it('a price change appears in the next bill, and old bills keep their price', () => {
    const { data } = newShop();
    const one = say({ data, ctx: emptyContext() }, 'tata salt 1 packet', 'cash').data;
    const salt = one.products.find((p) => p.name === 'Tata Salt')!;
    const changed = updateProduct(one, salt.id, { name: salt.name, unit: salt.unit, ratePaise: 3_000, aliases: salt.aliases }, 2_500);
    const two = say({ data: changed, ctx: emptyContext() }, 'tata salt 1 packet', 'cash').data;
    expect(two.bills.map((b) => b.totalPaise)).toEqual([2_800, 3_000]);
  });

  it('selling more than is in stock warns but does not block', () => {
    const { data } = newShop();
    const out = say({ data, ctx: emptyContext() }, 'sona masoori rice 12 kg');
    expect(out.data.draft.items).toHaveLength(1);
    expect(out.result.message.toLowerCase()).toContain('stock');
  });

  it('receipt text has the shop, every line, the total and the method', () => {
    const { data } = newShop();
    const out = say({ data, ctx: emptyContext() }, 'sona masoori rice 2 kg', 'upi');
    const text = receiptText(out.data, out.data.bills[0].id)!;
    expect(text).toContain('Lakshmi Stores');
    expect(text).toContain('Sona Masoori Rice');
    expect(text).toContain('₹120');
    expect(text).toMatch(/UPI/);
    expect(receiptText(out.data, 'nope')).toBeNull();
  });
});
