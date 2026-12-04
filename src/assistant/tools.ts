import { activeProducts, productName } from '../domain/catalog';
import { stockOf } from '../domain/inventory';
import { activeLearned } from '../domain/learning';
import { balanceOf } from '../domain/ledger';
import type { AppData, Unit } from '../types';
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
