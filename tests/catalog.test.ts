import { describe, expect, it } from 'vitest';
import { fromRows, toRows } from '../src/cloud/mapping';
import { archiveProduct, CatalogError, createProduct, searchProducts, updateProduct } from '../src/domain/catalog';
import { createEmptyData } from '../src/data/seed';
import { emptyContext, runText } from '../src/state/executor';
import type { AppData } from '../src/types';

const base = () => createEmptyData(1_000, { shopName: 'Test', lang: 'hi', speak: false, onboarded: true, demoMode: false });
const rice = { name: 'Sona Masoori Rice', unit: 'kg' as const, ratePaise: 6_000, aliases: ['chawal', 'चावल', 'Rice', 'chawal'] };

function bill(data: AppData, text: string) {
  return runText({ data, ctx: emptyContext() }, text, { now: 5_000 });
}

describe('product catalogue', () => {
  it('creates a product with cleaned, unique other names', () => {
    const { data, product } = createProduct(base(), { ...rice, name: '  Sona   Masoori Rice ' }, 2_000);
    expect(product.name).toBe('Sona Masoori Rice');
    expect(product.aliases).toEqual(['chawal', 'चावल', 'rice']);
    expect(data.products).toHaveLength(1);
  });

  it('bills a created product at the shop’s own price, by any of its names', () => {
    const { data } = createProduct(base(), rice, 2_000);
    for (const said of ['chawal 2 kilo', 'चावल 2 किलो', 'rice 2 kilo']) {
      const out = bill(data, said);
      expect(out.data.draft.items).toHaveLength(1);
      expect(out.data.draft.items[0].totalPaise).toBe(12_000);
    }
  });

  it('rejects invalid names, prices and names already used by another product', () => {
    const { data } = createProduct(base(), rice, 2_000);
    const code = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        return (e as CatalogError).code;
      }
      return null;
    };
    expect(code(() => createProduct(data, { ...rice, name: 'x' }, 3_000))).toBe('INVALID_NAME');
    expect(code(() => createProduct(data, { ...rice, name: 'Basmati', aliases: [], ratePaise: -1 }, 3_000))).toBe('INVALID_RATE');
    expect(code(() => createProduct(data, { ...rice, name: 'Basmati', aliases: ['chawal'] }, 3_000))).toBe('DUPLICATE_PRODUCT');
    expect(code(() => createProduct(data, { ...rice, name: 'sona masoori rice', aliases: [] }, 3_000))).toBe('DUPLICATE_PRODUCT');
  });

  it('allows a product with no price yet; billing then asks for it', () => {
    const { data } = createProduct(base(), { name: 'Tamatar', unit: 'kg', ratePaise: null, aliases: [] }, 2_000);
    expect(bill(data, 'tamatar 2 kilo').ctx.pending?.kind).toBe('need_rate');
  });

  it('a price change applies to the next bill, and past bills keep their price', () => {
    const created = createProduct(base(), rice, 2_000);
    let st = { data: created.data, ctx: emptyContext() };
    for (const c of ['chawal 2 kilo', 'cash']) {
      const o = runText(st, c, { now: 3_000 });
      st = { data: o.data, ctx: o.ctx };
    }
    const updated = updateProduct(st.data, created.product.id, { ...rice, ratePaise: 7_500 }, 4_000);
    expect(bill(updated, 'chawal 2 kilo').data.draft.items[0].totalPaise).toBe(15_000);
    expect(updated.bills[0].totalPaise).toBe(12_000);
  });

  it('removing a product keeps it for history but stops matching and listing it', () => {
    const { data, product } = createProduct(base(), rice, 2_000);
    const removed = archiveProduct(data, product.id, 3_000);
    expect(removed.products).toHaveLength(1);
    expect(removed.products[0].archivedAt).toBe(3_000);
    expect(searchProducts(removed.products, '')).toHaveLength(0);
    expect(bill(removed, 'chawal 2 kilo').ctx.pending?.kind).toBe('need_rate'); // unknown now
    // The name is free again for a new product.
    expect(() => createProduct(removed, rice, 4_000)).not.toThrow();
    // Removed state survives a cloud backup and restore.
    const back = fromRows(toRows(removed, 'shop'), removed.settings, 5_000);
    expect(back.products[0].archivedAt).toBe(3_000);
  });
});
