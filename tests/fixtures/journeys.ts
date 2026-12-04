import { createEmptyData, createSeedData } from '../../src/data/seed';
import type { AppData } from '../../src/types';

/** What the shop's books say, without random ids or clocks. */
export function books(d: AppData) {
  const name = (id: string | null) => d.products.find((p) => p.id === id)?.name ?? id;
  const cust = (id: string | null) => d.customers.find((c) => c.id === id)?.name ?? id;
  return {
    bills: d.bills.map((b) => [b.number, b.method, cust(b.customerId), b.totalPaise, b.items.map((i) => [name(i.productId), i.qtyMilli, i.unit, i.totalPaise])]),
    ledger: d.ledger.map((e) => [cust(e.customerId), e.kind, e.amountPaise]),
    payments: d.payments.map((p) => [cust(p.customerId), p.amountPaise]),
    products: d.products.map((p) => [p.name, p.unit, p.ratePaise, p.costPaise ?? null]),
    movements: d.movements.map((m) => [name(m.productId), m.kind, m.qtyMilli]),
    customers: d.customers.map((c) => c.name),
    draft: d.draft.items.map((i) => [name(i.productId), i.qtyMilli, i.totalPaise]),
  };
}

export const JOURNEYS: { label: string; base: () => AppData; lines: string[] }[] = [
  {
    label: 'cash bill, credit bill, payment (Hindi)',
    base: () => createSeedData(1_000),
    lines: ['Daal 2 kilo 180, chawal 5 kilo 300', 'cash', 'cheeni 2 kilo', 'Ramesh ke khate mein daal do', 'haan', 'Ramesh ne 200 diye', 'haan', 'aaj kitna bika'],
  },
  {
    label: 'new customer, discount, undo, reversal',
    base: () => createSeedData(1_000),
    lines: ['tel 1 litre 140 aur atta 5 kilo', '20 rupaye kam karo', 'Suresh ke khate mein daal do', 'haan', 'haan', 'wapas lo', 'haan'],
  },
  {
    label: 'product creation and a first sale (English shop)',
    base: () => createEmptyData(1_000, { shopName: 'S', lang: 'en', speak: false, onboarded: true, demoMode: false }),
    lines: ['new product sugar, buy at 38, sell at 45, 50 kilo stock', 'yes', 'new product toothpaste', '55', 'piece', 'yes', 'sugar 2 kilo', 'toothpaste 1', 'cash'],
  },
  {
    label: 'learning and a shared name (Hindi)',
    base: () => createSeedData(1_000),
    lines: ['doodh 2 packet 60, hamesha', 'haan', 'cash', 'doodh 3', 'Sunil ka kitna baaki hai', 'haan, yaad rakho', 'cash'],
  },
];

