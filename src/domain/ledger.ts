import type { AppData, Bill, Customer, LedgerEntry, Payment } from '../types';
import { newId } from '../utils/id';
import { emptyDraft, finalizeBill } from './billing';
import { rememberRates } from './catalog';
import { diffPrices, reversalMovements, saleMovements } from './inventory';

export type LedgerErrorCode =
  | 'DUPLICATE_BILL'
  | 'EMPTY_BILL'
  | 'CUSTOMER_NOT_FOUND'
  | 'INVALID_AMOUNT'
  | 'OVERPAYMENT'
  | 'NOTHING_OWED'
  | 'ALREADY_REVERSED'
  | 'NOT_FOUND'
  | 'DUPLICATE_CUSTOMER'
  | 'INVALID_NAME';

export class LedgerError extends Error {
  constructor(public code: LedgerErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'LedgerError';
  }
}

/** Outstanding balance is always derived from ledger entries, never stored. */
export function balanceOf(ledger: LedgerEntry[], customerId: string): number {
  let sum = 0;
  for (const e of ledger) if (e.customerId === customerId) sum += e.amountPaise;
  return sum;
}

export function allBalances(data: Pick<AppData, 'ledger' | 'customers'>): Map<string, number> {
  const map = new Map<string, number>(data.customers.map((c) => [c.id, 0]));
  for (const e of data.ledger) map.set(e.customerId, (map.get(e.customerId) ?? 0) + e.amountPaise);
  return map;
}

export function totalOutstanding(data: Pick<AppData, 'ledger' | 'customers'>): number {
  let sum = 0;
  for (const v of allBalances(data).values()) sum += Math.max(0, v);
  return sum;
}

export function customerEntries(ledger: LedgerEntry[], customerId: string): LedgerEntry[] {
  return ledger.filter((e) => e.customerId === customerId).sort((a, b) => b.createdAt - a.createdAt);
}

function requireCustomer(data: AppData, customerId: string): Customer {
  const c = data.customers.find((x) => x.id === customerId);
  if (!c) throw new LedgerError('CUSTOMER_NOT_FOUND');
  return c;
}

function nextBillNumber(data: AppData): number {
  return data.billCounter + 1;
}

/** Catalogue memory, price history and stock movements that follow a saved bill. */
function afterSale(data: AppData, bill: Bill, now: number): Pick<AppData, 'products' | 'priceHistory' | 'movements'> {
  const products = rememberRates(data.products, bill.items, now);
  return {
    products,
    priceHistory: [...data.priceHistory, ...diffPrices(data.products, products, 'bill', now)],
    movements: [...data.movements, ...saleMovements(products, bill, now)],
  };
}

/**
 * Save the current draft as a cash bill. The bill, catalogue memory and the
 * fresh draft are produced in one new AppData value, so persistence writes all
 * of it atomically.
 */
/** Save the draft as a paid bill (cash or UPI). The draft id is the bill id, so a retry never saves twice. */
export function commitCashBill(data: AppData, now: number, method: 'cash' | 'upi' = 'cash'): { data: AppData; bill: Bill } {
  if (data.bills.some((b) => b.id === data.draft.id)) throw new LedgerError('DUPLICATE_BILL');
  if (!data.draft.items.length) throw new LedgerError('EMPTY_BILL');
  const number = nextBillNumber(data);
  const bill = finalizeBill(data.draft, number, method, null, now);
  return {
    bill,
    data: {
      ...data,
      bills: [...data.bills, bill],
      ...afterSale(data, bill, now),
      billCounter: number,
      draft: emptyDraft(now),
      draftHistory: [],
    },
  };
}

/** Save the draft as a credit (udhaar) bill and its ledger entry together. */
export function commitCreditBill(data: AppData, customerId: string, now: number, expectedDraftId?: string): { data: AppData; bill: Bill; balancePaise: number } {
  if (expectedDraftId && expectedDraftId !== data.draft.id) throw new LedgerError('DUPLICATE_BILL');
  if (data.bills.some((b) => b.id === data.draft.id)) throw new LedgerError('DUPLICATE_BILL');
  if (!data.draft.items.length) throw new LedgerError('EMPTY_BILL');
  requireCustomer(data, customerId);
  const number = nextBillNumber(data);
  const bill = finalizeBill(data.draft, number, 'credit', customerId, now);
  const entry: LedgerEntry = {
    id: newId('led'),
    customerId,
    kind: 'credit',
    amountPaise: bill.totalPaise,
    billId: bill.id,
    note: `Bill #${number}`,
    createdAt: now,
  };
  const ledger = [...data.ledger, entry];
  return {
    bill,
    balancePaise: balanceOf(ledger, customerId),
    data: {
      ...data,
      bills: [...data.bills, bill],
      ledger,
      ...afterSale(data, bill, now),
      billCounter: number,
      draft: emptyDraft(now),
      draftHistory: [],
    },
  };
}

/** Record a repayment. Overpayments are rejected; callers must cap explicitly. */
export function recordPayment(data: AppData, customerId: string, amountPaise: number, now: number): { data: AppData; payment: Payment; balancePaise: number } {
  requireCustomer(data, customerId);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new LedgerError('INVALID_AMOUNT');
  const before = balanceOf(data.ledger, customerId);
  if (before <= 0) throw new LedgerError('NOTHING_OWED');
  if (amountPaise > before) throw new LedgerError('OVERPAYMENT');
  const payment: Payment = { id: newId('pay'), customerId, amountPaise, createdAt: now };
  const entry: LedgerEntry = {
    id: newId('led'),
    customerId,
    kind: 'payment',
    amountPaise: -amountPaise,
    paymentId: payment.id,
    note: 'Payment received',
    createdAt: now,
  };
  const ledger = [...data.ledger, entry];
  return { payment, balancePaise: balanceOf(ledger, customerId), data: { ...data, payments: [...data.payments, payment], ledger } };
}

/** A payment of the same amount from the same customer within this window is flagged. */
export const DUPLICATE_WINDOW_MS = 2 * 60 * 1000;

export function isLikelyDuplicatePayment(data: AppData, customerId: string, amountPaise: number, now: number): boolean {
  return data.payments.some(
    (p) => !p.voidedAt && p.customerId === customerId && p.amountPaise === amountPaise && now - p.createdAt < DUPLICATE_WINDOW_MS,
  );
}

/**
 * Reverse a committed bill. Nothing is deleted: the bill is marked voided and,
 * for credit bills, an equal and opposite ledger entry is appended.
 */
export function reverseBill(data: AppData, billId: string, now: number): AppData {
  const bill = data.bills.find((b) => b.id === billId);
  if (!bill) throw new LedgerError('NOT_FOUND');
  if (bill.voidedAt) throw new LedgerError('ALREADY_REVERSED');
  const bills = data.bills.map((b) => (b.id === billId ? { ...b, voidedAt: now } : b));
  let ledger = data.ledger;
  if (bill.method === 'credit' && bill.customerId) {
    const original = data.ledger.find((e) => e.billId === billId && e.kind === 'credit');
    ledger = [
      ...ledger,
      {
        id: newId('led'),
        customerId: bill.customerId,
        kind: 'reversal',
        amountPaise: -bill.totalPaise,
        billId,
        reversesId: original?.id,
        note: `Reversal of bill #${bill.number}`,
        createdAt: now,
      },
    ];
  }
  return { ...data, bills, ledger, movements: [...data.movements, ...reversalMovements(data, bill, now)] };
}

export function reversePayment(data: AppData, paymentId: string, now: number): AppData {
  const payment = data.payments.find((p) => p.id === paymentId);
  if (!payment) throw new LedgerError('NOT_FOUND');
  if (payment.voidedAt) throw new LedgerError('ALREADY_REVERSED');
  const original = data.ledger.find((e) => e.paymentId === paymentId && e.kind === 'payment');
  return {
    ...data,
    payments: data.payments.map((p) => (p.id === paymentId ? { ...p, voidedAt: now } : p)),
    ledger: [
      ...data.ledger,
      {
        id: newId('led'),
        customerId: payment.customerId,
        kind: 'reversal',
        amountPaise: payment.amountPaise,
        paymentId,
        reversesId: original?.id,
        note: 'Reversal of payment',
        createdAt: now,
      },
    ],
  };
}

export function findCustomerByName(customers: Customer[], name: string): Customer | undefined {
  const n = name.trim().toLowerCase();
  return customers.find((c) => c.name.trim().toLowerCase() === n);
}

export function createCustomer(data: AppData, name: string, phone: string | null, now: number): { data: AppData; customer: Customer } {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 40) throw new LedgerError('INVALID_NAME');
  if (findCustomerByName(data.customers, clean)) throw new LedgerError('DUPLICATE_CUSTOMER');
  const customer: Customer = { id: newId('cust'), name: clean, phone, createdAt: now };
  return { customer, data: { ...data, customers: [...data.customers, customer] } };
}

export function updateCustomerPhone(data: AppData, customerId: string, phone: string | null): AppData {
  requireCustomer(data, customerId);
  return { ...data, customers: data.customers.map((c) => (c.id === customerId ? { ...c, phone } : c)) };
}

/** Most recent non-voided committed transaction, used by voice "undo" after a save. */
export function lastCommitted(data: AppData): { type: 'bill' | 'payment'; id: string; at: number } | null {
  const bill = [...data.bills].filter((b) => !b.voidedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
  const pay = [...data.payments].filter((p) => !p.voidedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!bill && !pay) return null;
  if (bill && (!pay || bill.createdAt >= pay.createdAt)) return { type: 'bill', id: bill.id, at: bill.createdAt };
  return { type: 'payment', id: pay!.id, at: pay!.createdAt };
}
