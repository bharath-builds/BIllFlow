import { createSeedData, SCHEMA_VERSION } from '../data/seed';
import { generateAliases } from '../domain/aliases';
import type { AppData } from '../types';

/** The demo shop (and prototype data) keeps the original key. */
export const STORAGE_KEY = 'billflow:data';
const BACKUP_PREFIX = 'billflow:corrupt:';
const ACTIVE_KEY = 'billflow:active';

/** Which shop this device shows: 'demo' or a shop id. Each shop has its own saved books. */
export type Scope = 'demo' | (string & {});

export function keyFor(scope: Scope): string {
  return scope === 'demo' ? STORAGE_KEY : `billflow:shop:${scope}`;
}

export function getActiveScope(store: KeyValueStore = defaultStore()): Scope {
  try {
    return store.getItem(ACTIVE_KEY) || 'demo';
  } catch {
    return 'demo';
  }
}

export function setActiveScope(scope: Scope, store: KeyValueStore = defaultStore()): void {
  try {
    store.setItem(ACTIVE_KEY, scope);
  } catch {
    /* storage unavailable */
  }
}

export function hasSavedData(scope: Scope, store: KeyValueStore = defaultStore()): boolean {
  try {
    return store.getItem(keyFor(scope)) !== null;
  } catch {
    return false;
  }
}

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
const MIGRATIONS: Record<number, (d: Record<string, unknown>) => Record<string, unknown>> = {
  // v2: price history, stock movements and import jobs (catalogue import).
  1: (d) => {
    // Products get a shop code (P001…) and generated regional names.
    let code = 0;
    const products = isArr(d.products)
      ? (d.products as Record<string, unknown>[]).map((p) => {
          if (!isObj(p) || typeof p.name !== 'string') return p;
          const autoAliases = generateAliases({ name: p.name, names: isObj(p.names) ? p.names : {}, aliases: isArr(p.aliases) ? (p.aliases as string[]) : [] });
          code += 1;
          return { ...p, code: `P${String(code).padStart(3, '0')}`, ...(autoAliases.length ? { autoAliases } : {}) };
        })
      : d.products;
    return { ...d, version: 2, products, priceHistory: [], movements: [], importJobs: [] };
  },
  // v3: names, nicknames and units the assistant learned for this shop.
  2: (d) => ({ ...d, version: 3, learned: isArr(d.learned) ? d.learned : [] }),
};

function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  let d = raw;
  while (isInt(d.version) && (d.version as number) < SCHEMA_VERSION) {
    const step = MIGRATIONS[d.version as number];
    if (!step) break;
    d = step(d);
  }
  return d;
}

function withFreshAliases(p: AppData['products'][number]): AppData['products'][number] {
  const autoAliases = generateAliases(p);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped on purpose
  const { autoAliases: _old, ...rest } = p;
  return autoAliases.length ? { ...rest, autoAliases } : rest;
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

export function loadData(
  store: KeyValueStore = defaultStore(),
  now = Date.now(),
  key = STORAGE_KEY,
  fallback: (now: number) => AppData = createSeedData,
): LoadResult {
  let raw: string | null;
  try {
    raw = store.getItem(key);
  } catch {
    raw = null;
  }
  if (!raw) return { data: fallback(now), status: 'seeded' };
  try {
    const parsed = migrate(JSON.parse(raw));
    if (!isValidData(parsed) || parsed.version > SCHEMA_VERSION) throw new Error('invalid');
    const data: AppData = {
      ...parsed,
      bills: dedupe(parsed.bills),
      ledger: dedupe(parsed.ledger),
      payments: dedupe(parsed.payments),
      customers: dedupe(parsed.customers),
      // Generated names follow the current grocery dictionary, not the one the books were saved with.
      products: dedupe(parsed.products).map(withFreshAliases),
      priceHistory: dedupe(isArr(parsed.priceHistory) ? parsed.priceHistory : []),
      movements: dedupe(isArr(parsed.movements) ? parsed.movements : []),
      importJobs: dedupe(isArr(parsed.importJobs) ? parsed.importJobs : []),
      learned: dedupe(isArr(parsed.learned) ? parsed.learned : []),
    };
    return { data, status: 'loaded' };
  } catch {
    // Keep the unreadable payload for manual recovery, then start clean.
    try {
      store.setItem(`${BACKUP_PREFIX}${now}`, raw);
    } catch {
      /* storage full: nothing more we can do */
    }
    return { data: fallback(now), status: 'recovered' };
  }
}

export function saveData(data: AppData, store: KeyValueStore = defaultStore(), key = STORAGE_KEY): boolean {
  try {
    store.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearData(store: KeyValueStore = defaultStore(), key = STORAGE_KEY): void {
  try {
    store.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Shop data as a downloadable JSON document. */
export function exportJson(data: AppData): string {
  return JSON.stringify({ exportedAt: new Date().toISOString(), app: 'BillFlow', ...data }, null, 2);
}

/**
 * Read a file made by Export JSON. Returns the books (migrated to this version) or null when
 * the file is not a BillFlow backup. Nothing is changed until the caller saves the result.
 */
export function parseBackup(text: string): AppData | null {
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') return null;
    const rest = { ...raw };
    delete rest.exportedAt;
    delete rest.app;
    const parsed = migrate(rest);
    if (!isValidData(parsed) || parsed.version > SCHEMA_VERSION) return null;
    return {
      ...parsed,
      bills: dedupe(parsed.bills),
      ledger: dedupe(parsed.ledger),
      payments: dedupe(parsed.payments),
      customers: dedupe(parsed.customers),
      products: dedupe(parsed.products).map(withFreshAliases),
      priceHistory: dedupe(isArr(parsed.priceHistory) ? parsed.priceHistory : []),
      movements: dedupe(isArr(parsed.movements) ? parsed.movements : []),
      importJobs: dedupe(isArr(parsed.importJobs) ? parsed.importJobs : []),
      learned: dedupe(isArr(parsed.learned) ? parsed.learned : []),
    };
  } catch {
    return null;
  }
}
