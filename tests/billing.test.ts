import { describe, expect, it } from 'vitest';
import { addItem, BillingError, emptyDraft, finalizeBill, percentDiscount, removeItem, setDiscount, totalsOf, updateQty, updateRate } from '../src/domain/billing';
import { formatINR, lineTotal, parseRupeeInput, rateFromTotal, rupeesToPaise } from '../src/utils/money';

const base = () => {
  let d = emptyDraft(0);
  d = addItem(d, { productId: 'p_daal', name: 'Daal', qtyMilli: 2000, unit: 'kg', ratePaise: 9000 }).draft;
  d = addItem(d, { productId: 'p_chawal', name: 'Chawal', qtyMilli: 5000, unit: 'kg', ratePaise: 6000 }).draft;
  return d;
};

describe('money arithmetic', () => {
  it('uses integer paise with half-up rounding', () => {
    expect(rupeesToPaise(1.005)).toBe(101);
    expect(rupeesToPaise(665)).toBe(66500);
    expect(lineTotal(1500, 3333)).toBe(5000); // 1.5 × 33.33 = 49.995 → 50.00
    expect(rateFromTotal(10000, 3000)).toBe(3333);
  });
  it('formats with Indian grouping', () => {
    expect(formatINR(12345600)).toBe('₹1,23,456');
    expect(formatINR(66550)).toBe('₹665.50');
  });
  it('parses manual rupee input strictly', () => {
    expect(parseRupeeInput('₹1,200')).toBe(120000);
    expect(parseRupeeInput('12.5')).toBe(1250);
    expect(parseRupeeInput('-5')).toBeNull();
    expect(parseRupeeInput('abc')).toBeNull();
  });
});

describe('draft bill operations', () => {
  it('computes subtotal, discount and payable', () => {
    const d = setDiscount(base(), 1000);
    expect(totalsOf(d)).toEqual({ subtotalPaise: 48000, discountPaise: 1000, totalPaise: 47000, itemCount: 2 });
  });
  it('updates quantity while preserving the unit rate', () => {
    const d = base();
    const chawal = d.items[1];
    const next = updateQty(d, chawal.id, 6000);
    expect(next.items[1]).toMatchObject({ qtyMilli: 6000, ratePaise: 6000, totalPaise: 36000 });
  });
  it('updates rate while preserving quantity', () => {
    const d = base();
    expect(updateRate(d, d.items[0].id, 10000).items[0].totalPaise).toBe(20000);
  });
  it('supports percentage discounts', () => {
    expect(percentDiscount(base(), 10)).toBe(4800);
  });
  it('clamps an existing discount when items are removed', () => {
    let d = setDiscount(base(), 40000);
    d = removeItem(d, d.items[1].id);
    expect(totalsOf(d).totalPaise).toBe(0);
    expect(d.discountPaise).toBe(18000);
  });
});

describe('invalid financial input', () => {
  it.each([0, -1000, 1.5, Number.NaN, 20_000_000])('rejects quantity %s', (q) => {
    expect(() => addItem(emptyDraft(0), { productId: null, name: 'x', qtyMilli: q, unit: 'kg', ratePaise: 100 })).toThrow(BillingError);
  });
  it.each([-1, 0.5, Number.POSITIVE_INFINITY])('rejects rate %s', (r) => {
    expect(() => addItem(emptyDraft(0), { productId: null, name: 'x', qtyMilli: 1000, unit: 'kg', ratePaise: r })).toThrow(BillingError);
  });
  it('rejects discounts above the subtotal or negative', () => {
    expect(() => setDiscount(base(), 48001)).toThrow(/DISCOUNT_EXCEEDS_SUBTOTAL/);
    expect(() => setDiscount(base(), -1)).toThrow(BillingError);
  });
  it('refuses to finalise an empty bill', () => {
    expect(() => finalizeBill(emptyDraft(0), 1, 'cash', null, 0)).toThrow(/EMPTY_BILL/);
  });
});
