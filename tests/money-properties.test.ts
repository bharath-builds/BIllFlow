/**
 * Property checks on the money engine: many random bills, payments and reversals (seeded, so every
 * run is the same), each checked against invariants that must hold whatever the amounts are.
 * Integer paise only; totals are the sum of the lines; credit, splits, payments and reversals move a
 * customer's balance by exactly the amount and never leave a fraction of a paisa.
 */
import { describe, expect, it } from 'vitest';
import { addItem, setDiscount, subtotalOf, totalsOf } from '../src/domain/billing';
import { balanceOf, commitCashBill, commitCreditBill, commitSplitBill, recordPayment, reverseBill, reversePayment } from '../src/domain/ledger';
import { withDraft } from '../src/state/executor';
import type { AppData, Unit } from '../src/types';
import { fresh, NOW } from './helpers';

/** mulberry32: a small seeded random generator, so a failing seed can be replayed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UNITS: Unit[] = ['kg', 'g', 'l', 'ml', 'piece', 'packet', 'dozen', 'strip'];

/** A shop with a random open bill of 1–8 lines (quantities 0.001–20, rates ₹0.01–₹2,000). */
function randomBill(seed: number): AppData {
  const r = rng(seed);
  let data = fresh('hi').data;
  let draft = data.draft;
  const n = 1 + Math.floor(r() * 8);
  for (let i = 0; i < n; i++) {
    const qtyMilli = 1 + Math.floor(r() * 20_000);
    const ratePaise = 1 + Math.floor(r() * 200_000);
    draft = addItem(draft, { productId: null, name: `Item ${i + 1}`, qtyMilli, unit: UNITS[Math.floor(r() * UNITS.length)], ratePaise }).draft;
  }
  if (r() < 0.5) draft = setDiscount(draft, Math.floor(r() * subtotalOf(draft.items) * 0.3));
  data = withDraft(data, draft);
  return data;
}

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
const RAMESH = 'cust_ramesh';

describe('totals are whole paise and add up', () => {
  it.each(SEEDS)('seed %i', (seed) => {
    const data = randomBill(seed);
    const t = totalsOf(data.draft);
    for (const item of data.draft.items) expect(Number.isInteger(item.totalPaise)).toBe(true);
    expect(t.subtotalPaise).toBe(data.draft.items.reduce((s, i) => s + i.totalPaise, 0));
    expect(t.totalPaise).toBe(t.subtotalPaise - t.discountPaise);
    expect(t.totalPaise).toBeGreaterThanOrEqual(0);
    const saved = commitCashBill(data, NOW).bill;
    expect(saved.totalPaise).toBe(t.totalPaise);
  });
});

describe('a credit bill moves the balance by exactly its total, and reversing it moves it back', () => {
  it.each(SEEDS)('seed %i', (seed) => {
    const data = randomBill(seed);
    const before = balanceOf(data.ledger, RAMESH);
    const { data: after, bill } = commitCreditBill(data, RAMESH, NOW);
    expect(balanceOf(after.ledger, RAMESH)).toBe(before + bill.totalPaise);
    const back = reverseBill(after, bill.id, NOW + 1);
    expect(balanceOf(back.ledger, RAMESH)).toBe(before);
    expect(back.bills.find((b) => b.id === bill.id)?.voidedAt).toBe(NOW + 1);
    expect(() => reverseBill(back, bill.id, NOW + 2)).toThrow();
  });
});

describe('a split bill: paid now + on account = the total, and only the rest reaches the balance', () => {
  it.each(SEEDS)('seed %i', (seed) => {
    const data = randomBill(seed);
    const total = totalsOf(data.draft).totalPaise;
    if (total < 2) return;
    const paid = 1 + Math.floor(rng(seed * 7)() * (total - 1));
    const before = balanceOf(data.ledger, RAMESH);
    const { data: after, bill } = commitSplitBill(data, { paidPaise: paid, paidMethod: 'cash', restMethod: 'credit', customerId: RAMESH }, NOW);
    const parts = bill.split!;
    expect(parts.cashPaise + parts.upiPaise + parts.creditPaise).toBe(total);
    expect(parts.cashPaise).toBe(paid);
    expect(balanceOf(after.ledger, RAMESH)).toBe(before + total - paid);
    expect(() => commitSplitBill(after, { paidPaise: paid, paidMethod: 'cash', restMethod: 'credit', customerId: RAMESH }, NOW, data.draft.id)).toThrow();
  });
});

describe('a payment lowers the balance by exactly the amount, and reversing it restores it', () => {
  it.each(SEEDS)('seed %i', (seed) => {
    const withDebt = commitCreditBill(randomBill(seed), RAMESH, NOW).data;
    const owed = balanceOf(withDebt.ledger, RAMESH);
    const amount = 1 + Math.floor(rng(seed * 13)() * owed);
    const { data: paid, payment, balancePaise } = recordPayment(withDebt, RAMESH, amount, NOW + 1);
    expect(balancePaise).toBe(owed - amount);
    expect(balanceOf(paid.ledger, RAMESH)).toBe(owed - amount);
    const back = reversePayment(paid, payment.id, NOW + 2);
    expect(balanceOf(back.ledger, RAMESH)).toBe(owed);
  });
});
