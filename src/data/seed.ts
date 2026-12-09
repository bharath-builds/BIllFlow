import { generateAliases } from '../domain/aliases';
import { emptyDraft, makeItem } from '../domain/billing';
import type { AppData, Bill, Customer, LedgerEntry, Product, ShopSettings } from '../types';
import type { Business } from '../domain/business';
import { profileOf } from './businesses';

export const SCHEMA_VERSION = 3;
const DAY = 86_400_000;

/**
 * Demo data for one kind of shop (kirana by default): its products with
 * remembered rates, three customers whose udhaar is recorded as opening-balance
 * ledger entries, and a handful of cash bills on previous days so the seven-day
 * chart has history. Nothing is seeded for today, so today's figures reflect
 * only what the evaluator does.
 */
export function createSeedData(now: number, business: Business = 'grocery'): AppData {
  const profile = profileOf(business);
  const products: Product[] = profile.products.map((p) => {
    const autoAliases = generateAliases(p);
    return {
      id: p.id,
      name: p.name,
      names: p.names,
      aliases: p.aliases,
      unit: p.unit,
      ratePaise: p.rate * 100,
      updatedAt: now - 7 * DAY,
      ...(autoAliases.length ? { autoAliases } : {}),
    };
  });

  const customers: Customer[] = [
    { id: 'cust_ramesh', name: 'Ramesh', phone: '9876543210', createdAt: now - 30 * DAY },
    { id: 'cust_sunita', name: 'Sunita', phone: null, createdAt: now - 21 * DAY },
    { id: 'cust_imran', name: 'Imran', phone: '9123456780', createdAt: now - 14 * DAY },
  ];

  const ledger: LedgerEntry[] = (
    [
      ['ramesh', profile.openings.ramesh, 10],
      ['sunita', profile.openings.sunita, 9],
      ['imran', profile.openings.imran, 8],
    ] as const
  )
    .filter(([, rupees]) => rupees > 0)
    .map(([who, rupees, daysAgo]) => ({ id: `led_open_${who}`, customerId: `cust_${who}`, kind: 'opening', amountPaise: rupees * 100, note: 'Opening balance', createdAt: now - daysAgo * DAY }));

  // Previous-day cash bills: [daysAgo, [productId, qty, ...]]
  const history = profile.history;
  const bills: Bill[] = history.map(([daysAgo, lines], idx) => {
    const items = lines.map(([pid, qty]) => {
      const p = products.find((x) => x.id === pid)!;
      return makeItem({ productId: p.id, name: p.name, qtyMilli: qty * 1000, unit: p.unit, ratePaise: p.ratePaise! });
    });
    const subtotal = items.reduce((s, i) => s + i.totalPaise, 0);
    return {
      id: `bill_seed_${idx + 1}`,
      number: idx + 1,
      items,
      subtotalPaise: subtotal,
      discountPaise: 0,
      totalPaise: subtotal,
      method: 'cash',
      customerId: null,
      createdAt: now - daysAgo * DAY - (idx % 3) * 3_600_000,
    };
  });

  return {
    version: SCHEMA_VERSION,
    settings: { shopName: profile.demoShop.shopName, lang: 'hi', speak: true, onboarded: false, demoMode: false, category: profile.category },
    products,
    customers,
    bills,
    ledger,
    payments: [],
    draft: emptyDraft(now),
    draftHistory: [],
    billCounter: bills.length,
    priceHistory: [],
    movements: [],
    importJobs: [],
    learned: [],
  };
}

/** A real shop starts with no products, customers or history — never the demo data. */
export function createEmptyData(now: number, settings: ShopSettings): AppData {
  return {
    version: SCHEMA_VERSION,
    settings: { ...settings, onboarded: true, demoMode: false },
    products: [],
    customers: [],
    bills: [],
    ledger: [],
    payments: [],
    draft: emptyDraft(now),
    draftHistory: [],
    billCounter: 0,
    priceHistory: [],
    movements: [],
    importJobs: [],
    learned: [],
  };
}
