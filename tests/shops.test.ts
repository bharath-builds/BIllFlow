import { describe, expect, it } from 'vitest';
import { createEmptyData, createSeedData } from '../src/data/seed';
import { getActiveScope, hasSavedData, keyFor, loadData, saveData, setActiveScope, STORAGE_KEY, type KeyValueStore } from '../src/storage/persistence';
import { emptyContext, runText } from '../src/state/executor';
import type { ShopSettings } from '../src/types';

function memoryStore(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

const settings: ShopSettings = { shopName: 'Lakshmi Stores', lang: 'te', speak: true, onboarded: false, demoMode: true, category: 'grocery', ownerName: 'Lakshmi' };

describe('real shops', () => {
  it('start with empty books and never the demo data', () => {
    const d = createEmptyData(1_000, settings);
    expect(d.products).toEqual([]);
    expect(d.customers).toEqual([]);
    expect(d.bills).toEqual([]);
    expect(d.ledger).toEqual([]);
    expect(d.payments).toEqual([]);
    expect(d.billCounter).toBe(0);
    expect(d.settings).toMatchObject({ shopName: 'Lakshmi Stores', onboarded: true, demoMode: false, category: 'grocery', ownerName: 'Lakshmi' });
  });

  it('can bill an unknown product by asking its rate', () => {
    let st = { data: createEmptyData(1_000, settings), ctx: emptyContext() };
    let out = runText(st, 'chawal 2 kilo', { now: 2_000 });
    expect(out.ctx.pending?.kind).toBe('need_rate');
    st = { data: out.data, ctx: out.ctx };
    out = runText(st, '60', { now: 3_000 });
    expect(out.data.draft.items).toHaveLength(1);
    expect(out.data.draft.items[0].totalPaise).toBe(12_000);
  });

  it('keep each shop’s books under its own key, apart from the demo', () => {
    const store = memoryStore();
    const demo = createSeedData(1_000);
    const shopA = createEmptyData(1_000, { ...settings, shopName: 'A' });
    const shopB = createEmptyData(1_000, { ...settings, shopName: 'B' });
    saveData(demo, store, keyFor('demo'));
    saveData(shopA, store, keyFor('shop-a'));
    saveData(shopB, store, keyFor('shop-b'));
    expect(keyFor('demo')).toBe(STORAGE_KEY);
    expect(loadData(store, 2_000, keyFor('shop-a')).data.settings.shopName).toBe('A');
    expect(loadData(store, 2_000, keyFor('shop-b')).data.settings.shopName).toBe('B');
    expect(loadData(store, 2_000, keyFor('shop-a')).data.products).toEqual([]);
    expect(loadData(store, 2_000, keyFor('demo')).data.products.length).toBeGreaterThan(0);
    expect(hasSavedData('shop-a', store)).toBe(true);
    expect(hasSavedData('shop-z', store)).toBe(false);
  });

  it('remember which shop is open, defaulting to the demo', () => {
    const store = memoryStore();
    expect(getActiveScope(store)).toBe('demo');
    setActiveScope('shop-a', store);
    expect(getActiveScope(store)).toBe('shop-a');
  });
});
