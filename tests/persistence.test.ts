import { describe, expect, it } from 'vitest';
import { createSeedData } from '../src/data/seed';
import { exportJson, loadData, saveData, STORAGE_KEY, type KeyValueStore } from '../src/storage/persistence';
import { say, fresh, NOW } from './helpers';

const memStore = (): KeyValueStore & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};

describe('persistence', () => {
  it('seeds when storage is empty', () => {
    const r = loadData(memStore(), NOW);
    expect(r.status).toBe('seeded');
    expect(r.data.customers.map((c) => c.name)).toEqual(['Ramesh', 'Sunita', 'Imran']);
    expect(r.data.products.length).toBeGreaterThanOrEqual(12);
  });
  it('round-trips bills, ledger and draft', () => {
    const store = memStore();
    const s = say(fresh(), 'daal 2 kilo 180', 'Ramesh ke khate mein daal do', 'haan', 'chawal 1 kilo').state;
    saveData(s.data, store);
    const back = loadData(store, NOW);
    expect(back.status).toBe('loaded');
    expect(back.data).toEqual(s.data);
  });
  it('rebuilds generated names from the current dictionary on load', () => {
    const store = memStore();
    const d = createSeedData(NOW);
    const stale = { ...d, products: d.products.map((p) => (p.id === 'p_chaipatti' ? { ...p, autoAliases: ['old name'] } : p)) };
    saveData(stale, store);
    const tea = loadData(store, NOW).data.products.find((p) => p.id === 'p_chaipatti')!;
    expect(tea.autoAliases).toContain('tea');
    expect(tea.autoAliases).not.toContain('old name');
  });
  it('recovers from corrupted JSON and keeps a backup', () => {
    const store = memStore();
    store.setItem(STORAGE_KEY, '{not json');
    const r = loadData(store, NOW);
    expect(r.status).toBe('recovered');
    expect([...store.map.keys()].some((k) => k.startsWith('billflow:corrupt:'))).toBe(true);
  });
  it('rejects structurally invalid data', () => {
    const store = memStore();
    store.setItem(STORAGE_KEY, JSON.stringify({ version: 1, bills: 'nope' }));
    expect(loadData(store, NOW).status).toBe('recovered');
  });
  it('drops duplicate records on load', () => {
    const store = memStore();
    const d = createSeedData(NOW);
    saveData({ ...d, bills: [...d.bills, d.bills[0]] }, store);
    expect(loadData(store, NOW).data.bills).toHaveLength(d.bills.length);
  });
  it('works with the real localStorage in the browser environment', () => {
    const d = createSeedData(NOW);
    expect(saveData(d)).toBe(true);
    expect(loadData(undefined, NOW).status).toBe('loaded');
  });
  it('exports readable JSON', () => {
    const json = JSON.parse(exportJson(createSeedData(NOW)));
    expect(json.app).toBe('BillFlow');
    expect(json.customers).toHaveLength(3);
  });
});
