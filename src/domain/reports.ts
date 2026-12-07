import type { AppData, PaymentMethod, ReportPeriod } from '../types';
import { dayKey, lastDayKeys } from '../utils/time';
import { billParts, totalOutstanding } from './ledger';

export interface DailySummary {
  day: string;
  /** Revenue: value of goods sold today (cash + credit bills). */
  salesPaise: number;
  billCount: number;
  cashSalesPaise: number;
  /** Paid by UPI: in the bank, not the drawer. */
  upiSalesPaise: number;
  creditSalesPaise: number;
  /** Bills with a UPI part / an udhaar part. */
  upiBillCount: number;
  creditBillCount: number;
  /** Collections against old udhaar. Not revenue. */
  repaymentsPaise: number;
  repaymentCount: number;
  /** Repayments by how they came in. Records from before the method was asked count as cash. */
  cashRepaymentsPaise: number;
  upiRepaymentsPaise: number;
  /** Advances handed back to customers. */
  refundsPaise: number;
  cashRefundsPaise: number;
  upiRefundsPaise: number;
  /** Net cash in the drawer: cash sales + cash repayments − cash refunds. UPI never counts here. */
  cashReceivedPaise: number;
  /** Net money into the bank: UPI sales + UPI repayments − UPI refunds. */
  upiReceivedPaise: number;
  /** Total udhaar still pending across customers (all-time). */
  outstandingPaise: number;
}

/** The day keys ("YYYY-MM-DD", shop time) a reporting period covers. */
export function periodDays(period: ReportPeriod, now: number): Set<string> {
  if (period === 'today') return new Set([dayKey(now)]);
  if (period === 'yesterday') return new Set([dayKey(now - 86_400_000)]);
  if (period === 'week') return new Set(lastDayKeys(now, 7));
  const month = dayKey(now).slice(0, 7);
  return new Set(lastDayKeys(now, 31).filter((k) => k.startsWith(month)));
}

/**
 * Figures for a set of days, computed from stored transactions only; reversed records are excluded.
 * A repayment reduces udhaar; it is never counted as a sale.
 */
export function summaryForDays(data: AppData, days: Set<string>, label: string): DailySummary {
  let salesPaise = 0;
  let billCount = 0;
  let cashSalesPaise = 0;
  let upiSalesPaise = 0;
  let creditSalesPaise = 0;
  let upiBillCount = 0;
  let creditBillCount = 0;
  for (const b of data.bills) {
    if (b.voidedAt || !days.has(dayKey(b.createdAt))) continue;
    billCount++;
    salesPaise += b.totalPaise;
    const parts = billParts(b);
    cashSalesPaise += parts.cashPaise;
    upiSalesPaise += parts.upiPaise;
    creditSalesPaise += parts.creditPaise;
    if (parts.upiPaise) upiBillCount++;
    if (parts.creditPaise) creditBillCount++;
  }
  let repaymentsPaise = 0;
  let repaymentCount = 0;
  let upiRepaymentsPaise = 0;
  for (const p of data.payments) {
    if (p.voidedAt || !days.has(dayKey(p.createdAt))) continue;
    repaymentsPaise += p.amountPaise;
    repaymentCount++;
    if (p.method === 'upi') upiRepaymentsPaise += p.amountPaise;
  }
  let cashRefundsPaise = 0;
  let upiRefundsPaise = 0;
  for (const e of data.ledger) {
    if (e.kind !== 'refund' || !days.has(dayKey(e.createdAt))) continue;
    if (e.method === 'upi') upiRefundsPaise += e.amountPaise;
    else cashRefundsPaise += e.amountPaise;
  }
  const cashRepaymentsPaise = repaymentsPaise - upiRepaymentsPaise;
  return {
    day: label,
    salesPaise,
    billCount,
    cashSalesPaise,
    upiSalesPaise,
    creditSalesPaise,
    upiBillCount,
    creditBillCount,
    repaymentsPaise,
    repaymentCount,
    cashRepaymentsPaise,
    upiRepaymentsPaise,
    refundsPaise: cashRefundsPaise + upiRefundsPaise,
    cashRefundsPaise,
    upiRefundsPaise,
    cashReceivedPaise: cashSalesPaise + cashRepaymentsPaise - cashRefundsPaise,
    upiReceivedPaise: upiSalesPaise + upiRepaymentsPaise - upiRefundsPaise,
    outstandingPaise: totalOutstanding(data),
  };
}

export function dailySummary(data: AppData, day: string): DailySummary {
  return summaryForDays(data, new Set([day]), day);
}

export function periodSummary(data: AppData, period: ReportPeriod, now: number): DailySummary {
  return summaryForDays(data, periodDays(period, now), period);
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

export type ActivityKind = 'bill' | 'payment' | 'opening' | 'reversal' | 'refund';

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
      title: billTitle(b, nameOf(b.customerId)),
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
      title: `Payment${p.method === 'upi' ? ' (UPI)' : p.method === 'cash' ? ' (cash)' : ''} · ${nameOf(p.customerId)}`,
      customerId: p.customerId,
      paymentId: p.id,
      voided: Boolean(p.voidedAt),
    });
  }
  for (const e of data.ledger) {
    if (e.kind === 'opening' || e.kind === 'reversal' || e.kind === 'refund') {
      out.push({
        id: e.id,
        kind: e.kind,
        at: e.createdAt,
        amountPaise: e.amountPaise,
        title: e.kind === 'opening' ? `Opening balance · ${nameOf(e.customerId)}` : `${e.note ?? (e.kind === 'refund' ? 'Advance refunded' : 'Reversal')} · ${nameOf(e.customerId)}`,
        customerId: e.customerId,
        voided: false,
      });
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/** "Bill #12 · Cash ₹100 + Udhaar ₹205 · Ramesh" */
export function billTitle(b: AppData['bills'][number], customerName: string): string {
  const head = `Bill #${b.number}`;
  if (b.split) {
    const p = b.split;
    const bits = [p.cashPaise ? `Cash ₹${p.cashPaise / 100}` : '', p.upiPaise ? `UPI ₹${p.upiPaise / 100}` : '', p.creditPaise ? `Udhaar ₹${p.creditPaise / 100}` : ''].filter(Boolean);
    return `${head} · ${bits.join(' + ')}${p.creditPaise ? ` · ${customerName}` : ''}`;
  }
  if (b.method === 'credit') return `${head} · Udhaar · ${customerName}`;
  return `${head} · ${b.method === 'upi' ? 'UPI' : 'Cash'}`;
}
