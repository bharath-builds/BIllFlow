import type { AppData, Bill, Customer, LearnedItem, LearnedKind, LearnRequest, Product, Unit } from '../types';
import { newId } from '../utils/id';
import { phoneticKey } from '../voice/matcher';
import { activeProducts, ownNames, UNITS } from './catalog';

/**
 * What the assistant learns for one shop: other names for products, nicknames
 * for customers and the unit a product is sold in when no unit is said.
 *
 * Learning happens only from an explicit confirmation ("haan, yaad rakho") or
 * by hand in Settings. A learned name never takes a name the shop typed for a
 * different product, and never removes anything: forgetting sets the status to
 * 'deleted', which stops it matching.
 */

export type LearningErrorCode = 'INVALID_PHRASE' | 'INVALID_UNIT' | 'TAKEN' | 'NOT_FOUND';

export class LearningError extends Error {
  constructor(
    public code: LearningErrorCode,
    /** For TAKEN: the product or customer that already uses the name. */
    public detail?: string,
  ) {
    super(code);
    this.name = 'LearningError';
  }
}

/** Same form for storing and comparing: NFC, lower case, single spaces, no punctuation. */
export function cleanPhrase(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[‌‍]/g, '')
    .replace(/[^\p{L}\p{M}\p{Nd}\s]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const sameName = (a: string, b: string) => {
  if (a === b) return true;
  const ka = phoneticKey(a);
  return ka.length > 0 && ka === phoneticKey(b);
};

const EMPTY: LearnedItem[] = [];
const activeCache = new WeakMap<LearnedItem[], LearnedItem[]>();

/** Learned items still in use (not deleted). */
export function activeLearned(learned: LearnedItem[] | undefined): LearnedItem[] {
  if (!learned?.length) return EMPTY;
  let live = activeCache.get(learned);
  if (!live) {
    live = learned.filter((l) => l.status === 'active');
    activeCache.set(learned, live);
  }
  return live;
}

export function learnedOfKind(learned: LearnedItem[] | undefined, kind: LearnedKind): LearnedItem[] {
  return activeLearned(learned).filter((l) => l.kind === kind);
}

/** The unit this product is sold in when the shopkeeper says no unit, if one was learned. */
export function preferredUnit(learned: LearnedItem[] | undefined, productId: string): Unit | null {
  return activeLearned(learned).find((l) => l.kind === 'preferred_unit' && l.targetId === productId)?.unit ?? null;
}

function validPhrase(phrase: string): string {
  const p = cleanPhrase(phrase);
  if (p.length < 2 || p.length > 40 || !/\p{L}/u.test(p)) throw new LearningError('INVALID_PHRASE');
  return p;
}

/** Throws TAKEN when another product (by a name the shop typed or learned) already answers to this phrase. */
function checkProductName(data: AppData, phrase: string, productId: string, exceptId?: string): 'new' | 'known' {
  const products = activeProducts(data.products);
  const target = products.find((p) => p.id === productId);
  if (!target) throw new LearningError('NOT_FOUND');
  for (const p of products) {
    if (p.id === productId) continue;
    if (ownNames(p).some((n) => sameName(n, phrase))) throw new LearningError('TAKEN', p.name);
  }
  for (const l of learnedOfKind(data.learned, 'product_name')) {
    if (l.id === exceptId || !sameName(l.phrase, phrase)) continue;
    if (l.targetId === productId) return 'known';
    const owner = products.find((p) => p.id === l.targetId);
    if (owner) throw new LearningError('TAKEN', owner.name);
  }
  return ownNames(target).includes(phrase) ? 'known' : 'new';
}

function checkNickname(data: AppData, phrase: string, customerId: string, exceptId?: string): 'new' | 'known' {
  const target = data.customers.find((c) => c.id === customerId);
  if (!target) throw new LearningError('NOT_FOUND');
  for (const c of data.customers) {
    if (c.id !== customerId && sameName(c.name.toLowerCase(), phrase)) throw new LearningError('TAKEN', c.name);
  }
  // A product word is never heard as a customer name, so it would never match.
  for (const p of activeProducts(data.products)) if (ownNames(p).some((n) => sameName(n, phrase))) throw new LearningError('TAKEN', p.name);
  for (const l of learnedOfKind(data.learned, 'customer_nickname')) {
    if (l.id === exceptId || !sameName(l.phrase, phrase)) continue;
    if (l.targetId === customerId) return 'known';
    const owner = data.customers.find((c) => c.id === l.targetId);
    if (owner) throw new LearningError('TAKEN', owner.name);
  }
  return sameName(target.name.toLowerCase(), phrase) ? 'known' : 'new';
}

export interface LearnResult {
  data: AppData;
  item: LearnedItem | null;
  /** Already known: nothing was added. */
  known: boolean;
}

/** Save one learned name, nickname or unit. Throws LearningError. */
export function learn(data: AppData, req: LearnRequest, now: number, source: LearnedItem['source'] = 'confirmation'): LearnResult {
  const learned = data.learned ?? [];
  if (req.kind === 'preferred_unit') {
    if (!UNITS.includes(req.unit)) throw new LearningError('INVALID_UNIT');
    const product = activeProducts(data.products).find((p) => p.id === req.targetId);
    if (!product) throw new LearningError('NOT_FOUND');
    const phrase = cleanPhrase(req.phrase) || cleanPhrase(product.name);
    const existing = learned.find((l) => l.status === 'active' && l.kind === 'preferred_unit' && l.targetId === req.targetId);
    if (existing) {
      if (existing.unit === req.unit) return { data, item: existing, known: true };
      const item = { ...existing, unit: req.unit, phrase, updatedAt: now };
      return { data: { ...data, learned: learned.map((l) => (l.id === existing.id ? item : l)) }, item, known: false };
    }
    const item: LearnedItem = { id: newId('learn'), kind: 'preferred_unit', phrase, targetId: req.targetId, unit: req.unit, source, status: 'active', createdAt: now, updatedAt: now };
    return { data: { ...data, learned: [...learned, item] }, item, known: false };
  }
  const phrase = validPhrase(req.phrase);
  const state = req.kind === 'product_name' ? checkProductName(data, phrase, req.targetId) : checkNickname(data, phrase, req.targetId);
  if (state === 'known') return { data, item: null, known: true };
  const item: LearnedItem = { id: newId('learn'), kind: req.kind, phrase, targetId: req.targetId, source, status: 'active', createdAt: now, updatedAt: now };
  return { data: { ...data, learned: [...learned, item] }, item, known: false };
}

/** Change the words (or the unit) of something learned. Same collision rules as learning. */
export function editLearned(data: AppData, id: string, patch: { phrase?: string; unit?: Unit }, now: number): AppData {
  const learned = data.learned ?? [];
  const current = learned.find((l) => l.id === id && l.status === 'active');
  if (!current) throw new LearningError('NOT_FOUND');
  let next: LearnedItem = { ...current, updatedAt: now };
  if (current.kind === 'preferred_unit') {
    if (!patch.unit || !UNITS.includes(patch.unit)) throw new LearningError('INVALID_UNIT');
    next = { ...next, unit: patch.unit };
  } else {
    const phrase = validPhrase(patch.phrase ?? current.phrase);
    const state = current.kind === 'product_name' ? checkProductName(data, phrase, current.targetId, id) : checkNickname(data, phrase, current.targetId, id);
    // Editing to a name the product or customer already has would leave a duplicate; forget instead.
    if (state === 'known' && phrase !== current.phrase) throw new LearningError('TAKEN', targetLabel(data, current));
    next = { ...next, phrase };
  }
  return { ...data, learned: learned.map((l) => (l.id === id ? next : l)) };
}

/** Stop using a learned item. The record stays, marked deleted. */
export function forgetLearned(data: AppData, id: string, now: number): AppData {
  const learned = data.learned ?? [];
  if (!learned.some((l) => l.id === id && l.status === 'active')) throw new LearningError('NOT_FOUND');
  return { ...data, learned: learned.map((l) => (l.id === id ? { ...l, status: 'deleted' as const, updatedAt: now } : l)) };
}

/** Name of the product or customer a learned item points to. */
export function targetLabel(data: Pick<AppData, 'products' | 'customers'>, l: Pick<LearnedItem, 'kind' | 'targetId'>): string {
  if (l.kind === 'customer_nickname') return data.customers.find((c: Customer) => c.id === l.targetId)?.name ?? '—';
  return data.products.find((p: Product) => p.id === l.targetId)?.name ?? '—';
}

// --------------------------------------------------------------- sales usage

const salesCache = new WeakMap<Bill[], Map<string, number>>();

/** How many saved (not reversed) bills each product appears on. Used to order equal matches. */
export function salesCounts(bills: Bill[]): Map<string, number> {
  let counts = salesCache.get(bills);
  if (counts) return counts;
  counts = new Map();
  for (const b of bills) {
    if (b.voidedAt) continue;
    const seen = new Set<string>();
    for (const i of b.items) if (i.productId && !seen.has(i.productId)) seen.add(i.productId);
    for (const id of seen) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  salesCache.set(bills, counts);
  return counts;
}

/** The rate of the most recent saved bill line for this product in this unit (e.g. Doodh per packet). */
export function lastRateInUnit(bills: Bill[], productId: string, unit: Unit): number | null {
  for (let i = bills.length - 1; i >= 0; i--) {
    const b = bills[i];
    if (b.voidedAt) continue;
    for (let j = b.items.length - 1; j >= 0; j--) {
      const it = b.items[j];
      if (it.productId === productId && it.unit === unit && !it.uncertain) return it.ratePaise;
    }
  }
  return null;
}
