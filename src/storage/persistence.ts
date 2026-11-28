import { createSeedData, SCHEMA_VERSION } from '../data/seed';
import type { AppData } from '../types';

export const STORAGE_KEY = 'billflow:data';
const BACKUP_PREFIX = 'billflow:corrupt:';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** localStorage when available; an in-memory map otherwise (private mode, tests). */
export function defaultStore(): KeyValueStore {
  try {
    const ls = globalThis.localStorage;
    const probe = '__billflow_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    const mem = new Map<string, string>();
    return {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
    };
  }
}

const isArr = Array.isArray;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !isArr(v);
const isInt = (v: unknown) => Number.isInteger(v);

/** Structural validation. Anything that fails is treated as corrupted. */
export function isValidData(v: unknown): v is AppData {
  if (!isObj(v)) return false;
  if (!isInt(v.version) || !isInt(v.billCounter)) return false;
  if (!isObj(v.settings) || typeof v.settings.shopName !== 'string' || typeof v.settings.lang !== 'string') return false;
  for (const key of ['products', 'customers', 'bills', 'ledger', 'payments', 'draftHistory'] as const) if (!isArr(v[key])) return false;
  if (!isObj(v.draft) || !isArr(v.draft.items) || typeof v.draft.id !== 'string') return false;
  const bills = v.bills as unknown[];
  if (!bills.every((b) => isObj(b) && typeof b.id === 'string' && isInt(b.totalPaise) && isArr(b.items))) return false;
  const ledger = v.ledger as unknown[];
  if (!ledger.every((e) => isObj(e) && typeof e.customerId === 'string' && isInt(e.amountPaise))) return false;
  const customers = v.customers as unknown[];
  if (!customers.every((c) => isObj(c) && typeof c.id === 'string' && typeof c.name === 'string')) return false;
  return true;
}

/** Ordered migrations keyed by the version they upgrade *from*. */
const MIGRATIONS: Record<number, (d: Record<string, unknown>) => Record<string, unknown>> = {};

function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  let d = raw;
  while (isInt(d.version) && (d.version as number) < SCHEMA_VERSION) {
    const step = MIGRATIONS[d.version as number];
    if (!step) break;
    d = step(d);
  }
  return d;
}

/** Remove duplicate records by id, keeping the first occurrence. */
function dedupe<T extends { id: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}

export interface LoadResult {
  data: AppData;
  status: 'loaded' | 'seeded' | 'recovered';
}

export function loadData(store: KeyValueStore = defaultStore(), now = Date.now()): LoadResult {
  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (!raw) return { data: createSeedData(now), status: 'seeded' };
  try {
    const parsed = migrate(JSON.parse(raw));
    if (!isValidData(parsed) || parsed.version > SCHEMA_VERSION) throw new Error('invalid');
    const data: AppData = {
      ...parsed,
      bills: dedupe(parsed.bills),
      ledger: dedupe(parsed.ledger),
      payments: dedupe(parsed.payments),
      customers: dedupe(parsed.customers),
      products: dedupe(parsed.products),
    };
    return { data, status: 'loaded' };
  } catch {
    // Keep the unreadable payload for manual recovery, then start clean.
    try {
      store.setItem(`${BACKUP_PREFIX}${now}`, raw);
    } catch {
      /* storage full: nothing more we can do */
    }
    return { data: createSeedData(now), status: 'recovered' };
  }
}

export function saveData(data: AppData, store: KeyValueStore = defaultStore()): boolean {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearData(store: KeyValueStore = defaultStore()): void {
  try {
    store.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Shop data as a downloadable JSON document. */
export function exportJson(data: AppData): string {
  return JSON.stringify({ exportedAt: new Date().toISOString(), app: 'BillFlow', ...data }, null, 2);
}
