import { productKinds } from '../domain/aliases';
import { activeProducts, productName } from '../domain/catalog';
import { stockOf } from '../domain/inventory';
import { activeLearned } from '../domain/learning';
import { balanceOf } from '../domain/ledger';
import type { AppData, Product, Unit } from '../types';
import type { SemanticIndex } from './embeddings';
import { phoneticKey, rankCandidates, type FuzzyCandidate } from '../voice/matcher';
import { matchProduct, productIndex } from '../voice/parser';

/**
 * Read-only tools the assistant (deterministic or LLM) uses. None takes a shop
 * id: they only ever see the open shop's books. Prices, stock and balances
 * always come from here at the time of the turn, never from a prompt.
 * Writes go through the executor's commands, so every confirmation rule holds.
 */

export interface ProductCandidate {
  id: string;
  name: string;
  /** Selling price per unit in paise; null when not set yet. */
  pricePaise: number | null;
  unit: Unit;
  /** Stock on hand in milli-units, when the shop counts stock for it. */
  stockMilli: number | null;
  /** What it is, in plain English, from the grocery dictionary ("detergent washing powder…"). */
  kind?: string;
}

export interface CustomerCandidate {
  id: string;
  name: string;
  balancePaise: number;
}

export function getProductDetails(data: AppData, id: string): ProductCandidate | null {
  const p = activeProducts(data.products).find((x) => x.id === id);
  if (!p) return null;
  return {
    id: p.id,
    name: productName(p, data.settings.lang),
    pricePaise: p.ratePaise,
    unit: p.unit,
    stockMilli: p.trackStock ? stockOf(data.movements, p.id) : null,
    ...(() => {
      // What it is: the dictionary's kind and the shop's own category ("Fever and pain").
      const k = [...productKinds(p), ...(p.category ? [p.category] : [])].filter((x) => x.toLowerCase() !== p.name.toLowerCase()).join('; ');
      return k ? { kind: k } : {};
    })(),
  };
}

export function getStockLevel(data: AppData, id: string): number | null {
  return getProductDetails(data, id)?.stockMilli ?? null;
}

/** Up to `limit` products that best fit the words, best first (L1–L3, learned names included). */
export function searchProducts(data: AppData, words: string[], limit = 5): ProductCandidate[] {
  const products = activeProducts(data.products);
  const scores = new Map<string, number>();
  const whole = matchProduct(words, products, { learned: data.learned });
  if (whole.productId) for (const id of [whole.productId, ...whole.alternatives]) scores.set(id, Math.max(scores.get(id) ?? 0, whole.score));
  const index = productIndex(products, data.learned);
  for (const w of words) {
    if (phoneticKey(w).length < 3) continue;
    for (const r of rankCandidates(w, index.candidates).slice(0, limit)) if (r.score >= 0.5) scores.set(r.value, Math.max(scores.get(r.value) ?? 0, r.score));
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => getProductDetails(data, id))
    .filter((c): c is ProductCandidate => c !== null);
}

/** Customers whose name or learned nickname is close to any of the words. */
export function findCustomer(data: AppData, words: string[], limit = 3): CustomerCandidate[] {
  const nick = new Map<string, string[]>();
  for (const l of activeLearned(data.learned)) if (l.kind === 'customer_nickname') nick.set(l.targetId, [...(nick.get(l.targetId) ?? []), phoneticKey(l.phrase)]);
  const candidates: FuzzyCandidate<string>[] = data.customers.map((c) => ({ value: c.id, keys: [phoneticKey(c.name), ...c.name.split(' ').map(phoneticKey), ...(nick.get(c.id) ?? [])] }));
  const scores = new Map<string, number>();
  for (const w of words) for (const r of rankCandidates(w, candidates)) if (r.score >= 0.6) scores.set(r.value, Math.max(scores.get(r.value) ?? 0, r.score));
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => {
      const c = data.customers.find((x) => x.id === id)!;
      return { id: c.id, name: c.name, balancePaise: balanceOf(data.ledger, c.id) };
    });
}

export function getOutstandingBalance(data: AppData, customerId: string): number | null {
  return data.customers.some((c) => c.id === customerId) ? balanceOf(data.ledger, customerId) : null;
}

/** The text that describes a product for semantic search: every name it is known by. */
export function productDoc(p: Product, kinds: string[] = []): string {
  const parts = [p.name, p.category ?? '', ...Object.values(p.names), ...p.aliases, ...(p.autoAliases ?? []).slice(0, 12), ...kinds];
  return [...new Set(parts.map((s) => (s ?? '').trim()).filter(Boolean))].join(' | ');
}

export interface HybridOptions {
  semantic?: SemanticIndex | null;
  /** Describes a product kind in words ("detergent washing powder for clothes"), for the semantic text. */
  kindsOf?: (p: Product) => string[];
  signal?: AbortSignal;
  limit?: number;
}

/** Reciprocal-rank fusion constant: the usual 60 keeps one list from dominating. */
const RRF_K = 60;

/**
 * Hybrid retrieval: the existing exact, fuzzy and learned-name matching
 * (searchProducts, unchanged) fused with semantic search by reciprocal rank.
 * Products already on the bill come first, so "wahi", "same again" and "that
 * one" have something to refer to. If semantic search is off or fails, this is
 * the lexical result plus the bill lines.
 */
export async function hybridSearchProducts(data: AppData, text: string, words: string[], opts: HybridOptions = {}): Promise<ProductCandidate[]> {
  const limit = opts.limit ?? 8;
  const lexical = searchProducts(data, words, limit).map((c) => c.id);
  let semantic: string[] = [];
  if (opts.semantic) {
    const live = activeProducts(data.products);
    const docs = live.map((p) => ({ id: p.id, text: productDoc(p, (opts.kindsOf ?? productKinds)(p)) }));
    try {
      semantic = (await opts.semantic.search(text, docs, 5, opts.signal)).map((r) => r.id);
    } catch {
      semantic = [];
    }
  }
  const fused = new Map<string, number>();
  for (const list of [lexical, semantic]) list.forEach((id, i) => fused.set(id, (fused.get(id) ?? 0) + 1 / (RRF_K + i + 1)));
  const ranked = [...fused.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const onBill = [...new Set(data.draft.items.map((i) => i.productId).filter((x): x is string => Boolean(x)))];
  const ids = [...new Set([...onBill, ...ranked])].slice(0, limit + onBill.length);
  return ids.map((id) => getProductDetails(data, id)).filter((c): c is ProductCandidate => c !== null);
}
