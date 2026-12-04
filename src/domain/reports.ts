import type { AppData, PaymentMethod } from '../types';
import { dayKey, lastDayKeys } from '../utils/time';
import { totalOutstanding } from './ledger';

export interface DailySummary {
  day: string;
  /** Revenue: value of goods sold today (cash + credit bills). */
  salesPaise: number;
  billCount: number;
  cashSalesPaise: number;
  /** Paid by UPI: in the bank, not the drawer. */
  upiSalesPaise: number;
  creditSalesPaise: number;
  /** Collections against old udhaar. Not revenue. */
  repaymentsPaise: number;
  /** Money that actually came into the drawer: cash sales + repayments. */
  cashReceivedPaise: number;
  /** Total udhaar still pending across customers (all-time). */
  outstandingPaise: number;
}

/** Figures are computed from stored transactions only; voided records are excluded. */
export function dailySummary(data: AppData, day: string): DailySummary {
  let salesPaise = 0;
  let billCount = 0;
  let cashSalesPaise = 0;
  let upiSalesPaise = 0;
  let creditSalesPaise = 0;
  for (const b of data.bills) {
    if (b.voidedAt || dayKey(b.createdAt) !== day) continue;
    billCount++;
    salesPaise += b.totalPaise;
    if (b.method === 'cash') cashSalesPaise += b.totalPaise;
    else if (b.method === 'upi') upiSalesPaise += b.totalPaise;
    else creditSalesPaise += b.totalPaise;
  }
  let repaymentsPaise = 0;
  for (const p of data.payments) {
    if (p.voidedAt || dayKey(p.createdAt) !== day) continue;
    repaymentsPaise += p.amountPaise;
  }
  return {
    day,
    salesPaise,
    billCount,
    cashSalesPaise,
    upiSalesPaise,
    creditSalesPaise,
    repaymentsPaise,
    cashReceivedPaise: cashSalesPaise + repaymentsPaise,
    outstandingPaise: totalOutstanding(data),
  };
}

export function todaySummary(data: AppData, now: number): DailySummary {
  return dailySummary(data, dayKey(now));
}

export interface DaySales {
  day: string;
  salesPaise: number;
  billCount: number;
}

export function salesByDay(data: AppData, now: number, days = 7): DaySales[] {
  const keys = lastDayKeys(now, days);
  const map = new Map(keys.map((k) => [k, { day: k, salesPaise: 0, billCount: 0 }]));
  for (const b of data.bills) {
    if (b.voidedAt) continue;
    const row = map.get(dayKey(b.createdAt));
    if (row) {
      row.salesPaise += b.totalPaise;
      row.billCount++;
    }
  }
  return keys.map((k) => map.get(k)!);
}

export type ActivityKind = 'bill' | 'payment' | 'opening' | 'reversal';

export interface Activity {
  id: string;
  kind: ActivityKind;
  at: number;
  amountPaise: number;
  title: string;
  method?: PaymentMethod;
  customerId: string | null;
  billId?: string;
  paymentId?: string;
  voided: boolean;
  itemCount?: number;
}

/** Unified, newest-first timeline of bills, payments, opening balances and reversals. */
export function activityFeed(data: AppData): Activity[] {
  const nameOf = (id: string | null) => data.customers.find((c) => c.id === id)?.name ?? '';
  const out: Activity[] = [];
  for (const b of data.bills) {
    out.push({
      id: b.id,
      kind: 'bill',
      at: b.createdAt,
      amountPaise: b.totalPaise,
      title: b.method === 'credit' ? `Bill #${b.number} · Udhaar · ${nameOf(b.customerId)}` : `Bill #${b.number} · ${b.method === 'upi' ? 'UPI' : 'Cash'}`,
      method: b.method,
      customerId: b.customerId,
      billId: b.id,
      voided: Boolean(b.voidedAt),
      itemCount: b.items.length,
    });
  }
  for (const p of data.payments) {
    out.push({
      id: p.id,
      kind: 'payment',
      at: p.createdAt,
      amountPaise: p.amountPaise,
      title: `Payment · ${nameOf(p.customerId)}`,
      customerId: p.customerId,
      paymentId: p.id,
      voided: Boolean(p.voidedAt),
    });
  }
  for (const e of data.ledger) {
    if (e.kind === 'opening' || e.kind === 'reversal') {
      out.push({
        id: e.id,
        kind: e.kind,
        at: e.createdAt,
        amountPaise: e.amountPaise,
        title: e.kind === 'opening' ? `Opening balance · ${nameOf(e.customerId)}` : `${e.note ?? 'Reversal'} · ${nameOf(e.customerId)}`,
        customerId: e.customerId,
        voided: false,
      });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}
