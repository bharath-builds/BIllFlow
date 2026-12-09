import type { AppData, BillItem, Lang, PriceSource, Product, Unit } from '../types';
import { LIMITS } from './billing';
import { generateAliases } from './aliases';
import { diffPrices, priceChange } from './inventory';
import { newId } from '../utils/id';

/**
 * Remember confirmed rates after a bill is saved. Items flagged uncertain are
 * skipped so a mis-heard price never overwrites the shop's memory. Items that
 * are not in the catalogue yet are added as new products.
 */
export function rememberRates(products: Product[], items: BillItem[], now: number): Product[] {
  const next = products.map((p) => ({ ...p }));
  for (const item of items) {
    if (item.uncertain) continue;
    // "50 ka cheeni": the rate came from the catalogue (or was made up from the amount). Never a new rate.
    if (item.rateFrom === 'amount') continue;
    // "do kilo 180": the rate was worked out from a line total. It fills a missing rate, never changes one.
    const derived = item.rateFrom === 'derived';
    if (item.productId) {
      const p = next.find((x) => x.id === item.productId);
      if (derived && p && p.ratePaise !== null) continue;
      if (p && p.unit === item.unit && p.ratePaise !== item.ratePaise) {
        p.ratePaise = item.ratePaise;
        p.updatedAt = now;
      } else if (p && p.ratePaise === null) {
        p.ratePaise = item.ratePaise;
        p.updatedAt = now;
      }
      continue;
    }
    const name = item.name.trim();
    if (!name) continue;
    const exists = next.find((p) => !p.archivedAt && (p.name.toLowerCase() === name.toLowerCase() || p.aliases.includes(name.toLowerCase())));
    if (exists) {
      if (derived && exists.ratePaise !== null) continue;
      exists.ratePaise = item.ratePaise;
      exists.updatedAt = now;
      continue;
    }
    const base = { name: name.charAt(0).toUpperCase() + name.slice(1), names: {}, aliases: [name.toLowerCase()] };
    const autoAliases = generateAliases(base);
    next.push({
      id: newId('prod'),
      code: nextProductCode(next),
      ...base,
      unit: item.unit,
      ratePaise: item.ratePaise,
      updatedAt: now,
      ...(autoAliases.length ? { autoAliases } : {}),
    });
  }
  return next;
}

export function productName(product: Pick<Product, 'name' | 'names'>, lang: Lang): string {
  return product.names[lang] ?? product.name;
}

export function searchProducts(products: Product[], query: string): Product[] {
  const q = query.trim().toLowerCase();
  const live = activeProducts(products);
  if (!q) return [...live];
  return live.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      Object.values(p.names).some((n) => n?.toLowerCase().includes(q)) ||
      p.aliases.some((a) => a.includes(q)),
  );
}

// ------------------------------------------------------------ catalogue edits

export type CatalogErrorCode = 'INVALID_NAME' | 'INVALID_RATE' | 'INVALID_UNIT' | 'DUPLICATE_PRODUCT' | 'NOT_FOUND';

export class CatalogError extends Error {
  constructor(public code: CatalogErrorCode, public detail?: string) {
    super(code);
    this.name = 'CatalogError';
  }
}

export const UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'piece', 'packet', 'dozen', 'metre', 'strip', 'pair'];

/** Products that can be sold and matched by voice (removed ones are kept for history only). */
const activeCache = new WeakMap<Product[], Product[]>();
export function activeProducts(products: Product[]): Product[] {
  // Same list in, same list out: lets the match index be built once per catalogue.
  let live = activeCache.get(products);
  if (!live) {
    live = products.filter((p) => !p.archivedAt);
    activeCache.set(products, live);
  }
  return live;
}

export interface ProductInput {
  name: string;
  unit: Unit;
  /** Selling price per unit in paise; null when not known yet (asked at first sale). */
  ratePaise: number | null;
  /** Other names the shopkeeper uses: "chawal", "चावल", "rice". */
  aliases: string[];
  costPaise?: number | null;
  category?: string | null;
  brand?: string | null;
  sku?: string | null;
  barcode?: string | null;
  taxRateBp?: number | null;
  trackStock?: boolean;
  minStockMilli?: number | null;
}

const clean = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ');
const optText = (s: string | null | undefined, max = 60) => {
  const v = s == null ? '' : clean(s).slice(0, max);
  return v ? v : null;
};
const validPaise = (v: number | null | undefined) => v == null || (Number.isInteger(v) && v >= 0 && v <= LIMITS.maxRatePaise);

/** Clean and check a product before it is saved. Throws CatalogError. */
export function validateProduct(input: ProductInput): ProductInput {
  const name = clean(input.name);
  if (name.length < 2 || name.length > 60) throw new CatalogError('INVALID_NAME');
  if (!UNITS.includes(input.unit)) throw new CatalogError('INVALID_UNIT');
  if (!validPaise(input.ratePaise)) throw new CatalogError('INVALID_RATE');
  if (!validPaise(input.costPaise)) throw new CatalogError('INVALID_RATE', 'cost');
  if (input.taxRateBp != null && (!Number.isInteger(input.taxRateBp) || input.taxRateBp < 0 || input.taxRateBp > 10_000)) throw new CatalogError('INVALID_RATE', 'tax');
  if (input.minStockMilli != null && (!Number.isInteger(input.minStockMilli) || input.minStockMilli < 0)) throw new CatalogError('INVALID_RATE', 'min');
  const aliases = [...new Set(input.aliases.map((a) => clean(a).toLowerCase()).filter((a) => a.length >= 2 && a !== name.toLowerCase()))].slice(0, 20);
  return {
    name,
    unit: input.unit,
    ratePaise: input.ratePaise,
    aliases,
    costPaise: input.costPaise ?? null,
    category: optText(input.category),
    brand: optText(input.brand),
    sku: optText(input.sku, 40),
    barcode: optText(input.barcode, 40),
    taxRateBp: input.taxRateBp ?? null,
    ...(input.trackStock !== undefined ? { trackStock: input.trackStock } : {}),
    minStockMilli: input.minStockMilli ?? null,
  };
}

/** Lower-cased names a product answers to by the shop's own words (not generated ones). */
export function ownNames(p: Pick<Product, 'name' | 'names' | 'aliases'>): string[] {
  return [p.name, ...Object.values(p.names), ...p.aliases].filter((n): n is string => Boolean(n)).map((n) => n.normalize('NFC').toLowerCase());
}

/** Another active product already called this (by name or other name)? */
function clash(products: Product[], input: ProductInput, exceptId?: string): Product | undefined {
  const names = new Set([input.name.toLowerCase(), ...input.aliases]);
  return activeProducts(products).find((p) => p.id !== exceptId && ownNames(p).some((n) => names.has(n)));
}

/** Next per-shop product code: P001, P002, … (codes are never reused). */
export function nextProductCode(products: Product[]): string {
  let max = 0;
  for (const p of products) {
    const m = /^P(\d+)$/.exec(p.code ?? '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `P${String(max + 1).padStart(3, '0')}`;
}

/** Leave out optional details that are not set, so records stay small and round-trip exactly. */
function compact(p: Product): Product {
  const out = { ...p } as Record<string, unknown>;
  for (const k of ['code', 'sku', 'barcode', 'category', 'brand', 'costPaise', 'minStockMilli', 'taxRateBp'] as const) if (out[k] == null) delete out[k];
  if (!out.trackStock) delete out.trackStock;
  if (Array.isArray(out.autoAliases) && !out.autoAliases.length) delete out.autoAliases;
  return out as unknown as Product;
}

/** Build a new product record from validated input (no clash check). */
export function buildProduct(v: ProductInput, code: string, now: number): Product {
  const base = { name: v.name, names: {}, aliases: v.aliases };
  return compact({
    id: newId('prod'),
    code,
    ...base,
    unit: v.unit,
    ratePaise: v.ratePaise,
    costPaise: v.costPaise ?? null,
    category: v.category ?? null,
    brand: v.brand ?? null,
    sku: v.sku ?? null,
    barcode: v.barcode ?? null,
    taxRateBp: v.taxRateBp ?? null,
    ...(v.trackStock ? { trackStock: true } : {}),
    minStockMilli: v.minStockMilli ?? null,
    autoAliases: generateAliases(base),
    updatedAt: now,
  });
}

/** Apply validated input to an existing product. */
export function applyProductInput(p: Product, v: ProductInput, now: number): Product {
  const keep = <T,>(next: T | undefined, prev: T) => (next === undefined ? prev : next);
  const next: Product = {
    ...p,
    name: v.name,
    unit: v.unit,
    ratePaise: v.ratePaise,
    aliases: v.aliases,
    costPaise: keep(v.costPaise, p.costPaise ?? null),
    category: keep(v.category, p.category ?? null),
    brand: keep(v.brand, p.brand ?? null),
    sku: keep(v.sku, p.sku ?? null),
    barcode: keep(v.barcode, p.barcode ?? null),
    taxRateBp: keep(v.taxRateBp, p.taxRateBp ?? null),
    trackStock: keep(v.trackStock, Boolean(p.trackStock)),
    minStockMilli: keep(v.minStockMilli, p.minStockMilli ?? null),
    updatedAt: now,
  };
  next.autoAliases = generateAliases(next);
  return compact(next);
}

/** First-price records for a new product. */
export function initialPrices(p: Product, source: PriceSource, now: number) {
  const out = [];
  if (p.ratePaise !== null) out.push(priceChange(p.id, 'selling', null, p.ratePaise, source, now));
  if (p.costPaise != null) out.push(priceChange(p.id, 'purchase', null, p.costPaise, source, now));
  return out;
}

export function createProduct(data: AppData, input: ProductInput, now: number): { data: AppData; product: Product } {
  const v = validateProduct(input);
  const other = clash(data.products, v);
  if (other) throw new CatalogError('DUPLICATE_PRODUCT', other.name);
  const product = buildProduct(v, nextProductCode(data.products), now);
  return {
    product,
    data: { ...data, products: [...data.products, product], priceHistory: [...data.priceHistory, ...initialPrices(product, 'manual', now)] },
  };
}

/** Edit a product. Past bills keep the price they were sold at; only future bills change. */
export function updateProduct(data: AppData, id: string, input: ProductInput, now: number): AppData {
  const current = data.products.find((p) => p.id === id && !p.archivedAt);
  if (!current) throw new CatalogError('NOT_FOUND');
  const v = validateProduct(input);
  const other = clash(data.products, v, id);
  if (other) throw new CatalogError('DUPLICATE_PRODUCT', other.name);
  const products = data.products.map((p) => (p.id === id ? applyProductInput(p, v, now) : p));
  return { ...data, products, priceHistory: [...data.priceHistory, ...diffPrices(data.products, products, 'manual', now)] };
}

/** Remove from the catalogue without deleting: past bills still show it, voice no longer matches it. */
export function archiveProduct(data: AppData, id: string, now: number): AppData {
  const current = data.products.find((p) => p.id === id && !p.archivedAt);
  if (!current) throw new CatalogError('NOT_FOUND');
  return { ...data, products: data.products.map((p) => (p.id === id ? { ...p, archivedAt: now, updatedAt: now } : p)) };
}
