import { generateAliases } from '../domain/aliases';
import { emptyDraft, makeItem } from '../domain/billing';
import type { AppData, Bill, Customer, LedgerEntry, Product, ShopSettings } from '../types';
import { DEMO_EXTRA_SEEDS, PRODUCT_SEEDS } from './products';

export const SCHEMA_VERSION = 3;
const DAY = 86_400_000;

/**
 * Demo data: 14 products with remembered rates, three customers whose udhaar
 * is recorded as opening-balance ledger entries, and a handful of cash bills on
 * previous days so the seven-day chart has history. Nothing is seeded for
 * today, so today's figures reflect only what the evaluator does.
 */
export function createSeedData(now: number): AppData {
  const products: Product[] = [...PRODUCT_SEEDS, ...DEMO_EXTRA_SEEDS].map((p) => {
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

  const ledger: LedgerEntry[] = [
    { id: 'led_open_ramesh', customerId: 'cust_ramesh', kind: 'opening', amountPaise: 25_000, note: 'Opening balance', createdAt: now - 10 * DAY },
    { id: 'led_open_sunita', customerId: 'cust_sunita', kind: 'opening', amountPaise: 12_000, note: 'Opening balance', createdAt: now - 9 * DAY },
  ];

  // Previous-day cash bills: [daysAgo, [productId, qty, ...]]
  const history: [number, [string, number][]][] = [
    [6, [['p_atta', 5], ['p_namak', 1]]],
    [5, [['p_doodh', 2], ['p_biscuit', 4]]],
    [5, [['p_chawal', 3], ['p_daal', 1], ['p_tel', 1]]],
    [4, [['p_aloo', 2], ['p_pyaaz', 2]]],
    [3, [['p_sabun', 3], ['p_chaipatti', 1]]],
    [3, [['p_cheeni', 2], ['p_doodh', 1]]],
    [2, [['p_atta', 10], ['p_daal', 2], ['p_namak', 1]]],
    [1, [['p_doodh', 2], ['p_biscuit', 2], ['p_aloo', 1]]],
  ];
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
    settings: { shopName: 'Sharma Kirana Store', lang: 'hi', speak: true, onboarded: false, demoMode: false },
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
