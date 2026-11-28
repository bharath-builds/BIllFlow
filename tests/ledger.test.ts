import { describe, expect, it } from 'vitest';
import { addItem } from '../src/domain/billing';
import { balanceOf, commitCashBill, commitCreditBill, createCustomer, LedgerError, recordPayment, reverseBill, reversePayment, totalOutstanding } from '../src/domain/ledger';
import { dailySummary, salesByDay } from '../src/domain/reports';
import { dayKey } from '../src/utils/time';
import { fresh, NOW } from './helpers';

const withItems = () => {
  const s = fresh();
  const draft = addItem(s.data.draft, { productId: 'p_daal', name: 'Daal', qtyMilli: 2000, unit: 'kg', ratePaise: 9000 }).draft;
  return { ...s.data, draft };
};

describe('customer ledger', () => {
  it('derives seeded balances from opening entries', () => {
    const { data } = fresh();
    expect(balanceOf(data.ledger, 'cust_ramesh')).toBe(25000);
    expect(balanceOf(data.ledger, 'cust_sunita')).toBe(12000);
    expect(balanceOf(data.ledger, 'cust_imran')).toBe(0);
    expect(data.ledger.every((e) => e.kind === 'opening')).toBe(true);
    expect(totalOutstanding(data)).toBe(37000);
  });

  it('saves a credit bill and its ledger entry together', () => {
    const r = commitCreditBill(withItems(), 'cust_ramesh', NOW);
    expect(r.bill.method).toBe('credit');
    expect(r.balancePaise).toBe(25000 + 18000);
    expect(r.data.ledger.filter((e) => e.billId === r.bill.id)).toHaveLength(1);
    expect(r.data.draft.items).toHaveLength(0);
  });

  it('prevents duplicate bills from the same draft', () => {
    const data = withItems();
    const once = commitCreditBill(data, 'cust_ramesh', NOW);
    expect(() => commitCreditBill({ ...once.data, draft: data.draft }, 'cust_ramesh', NOW)).toThrow(/DUPLICATE_BILL/);
    expect(() => commitCreditBill(once.data, 'cust_ramesh', NOW, data.draft.id)).toThrow(/DUPLICATE_BILL/);
    expect(() => commitCashBill(once.data, NOW)).toThrow(/EMPTY_BILL/);
  });

  it('records repayments without counting them as sales', () => {
    const { data } = fresh();
    const r = recordPayment(data, 'cust_ramesh', 20000, NOW);
    expect(r.balancePaise).toBe(5000);
    const s = dailySummary(r.data, dayKey(NOW));
    expect(s.salesPaise).toBe(0);
    expect(s.repaymentsPaise).toBe(20000);
    expect(s.cashReceivedPaise).toBe(20000);
  });

  it('rejects overpayment and payment from customers who owe nothing', () => {
    const { data } = fresh();
    expect(() => recordPayment(data, 'cust_ramesh', 25001, NOW)).toThrow(/OVERPAYMENT/);
    expect(() => recordPayment(data, 'cust_imran', 100, NOW)).toThrow(/NOTHING_OWED/);
    expect(() => recordPayment(data, 'cust_ramesh', 0, NOW)).toThrow(LedgerError);
  });

  it('reverses bills and payments with auditable entries', () => {
    const credit = commitCreditBill(withItems(), 'cust_ramesh', NOW);
    const reversed = reverseBill(credit.data, credit.bill.id, NOW + 1);
    expect(balanceOf(reversed.ledger, 'cust_ramesh')).toBe(25000);
    expect(reversed.bills.find((b) => b.id === credit.bill.id)!.voidedAt).toBe(NOW + 1);
    expect(reversed.ledger.some((e) => e.kind === 'reversal' && e.amountPaise === -18000)).toBe(true);
    expect(() => reverseBill(reversed, credit.bill.id, NOW)).toThrow(/ALREADY_REVERSED/);
    expect(dailySummary(reversed, dayKey(NOW)).salesPaise).toBe(0);

    const paid = recordPayment(reversed, 'cust_ramesh', 5000, NOW);
    const unpaid = reversePayment(paid.data, paid.payment.id, NOW);
    expect(balanceOf(unpaid.ledger, 'cust_ramesh')).toBe(25000);
  });

  it('rejects duplicate customer names', () => {
    const { data } = fresh();
    expect(() => createCustomer(data, ' ramesh ', null, NOW)).toThrow(/DUPLICATE_CUSTOMER/);
    expect(createCustomer(data, 'Suresh', '9876501234', NOW).customer.name).toBe('Suresh');
  });
});

describe('daily reports', () => {
  it('separates cash and credit sales', () => {
    const cash = commitCashBill(withItems(), NOW);
    const s = dailySummary(cash.data, dayKey(NOW));
    expect(s).toMatchObject({ salesPaise: 18000, billCount: 1, cashSalesPaise: 18000, creditSalesPaise: 0, cashReceivedPaise: 18000 });
  });
  it('uses Asia/Kolkata day boundaries', () => {
    // 23:45 IST on 27 Nov is still "27 Nov" even though it is 18:15 UTC.
    expect(dayKey(Date.UTC(2026, 10, 27, 18, 15))).toBe('2026-11-27');
    // 00:15 IST on 28 Nov is 18:45 UTC on 27 Nov.
    expect(dayKey(Date.UTC(2026, 10, 27, 18, 45))).toBe('2026-11-28');
  });
  it('builds a seven-day series from stored bills only', () => {
    const series = salesByDay(fresh().data, NOW);
    expect(series).toHaveLength(7);
    expect(series[6].salesPaise).toBe(0); // nothing seeded for today
    expect(series.slice(0, 6).some((d) => d.salesPaise > 0)).toBe(true);
  });
});
