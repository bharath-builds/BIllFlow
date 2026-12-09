import type { AppData, Bill, BillSplit, Customer, LedgerEntry, PaidMethod, Payment, PaymentMethod } from '../types';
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
  | 'INVALID_NAME'
  | 'SAME_CUSTOMER'
  | 'NOT_CREDIT_BILL'
  | 'NO_ADVANCE'
  | 'REFUND_TOO_MUCH';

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

/** Money the shop holds for customers who paid more than they owed (after a reversal or a move). */
export function totalAdvances(data: Pick<AppData, 'ledger' | 'customers'>): number {
  let sum = 0;
  for (const v of allBalances(data).values()) sum += Math.max(0, -v);
  return sum;
}

/** The advance one customer has with the shop: what the shop owes back. Zero when they owe or are square. */
export function advanceOf(ledger: LedgerEntry[], customerId: string): number {
  return Math.max(0, -balanceOf(ledger, customerId));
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
/** Void the original bill when saving an edited replacement bill. */
function prepareCommitBase(data: AppData, now: number): AppData {
  const editId = data.draft.editingBillId;
  if (!editId) return data;
  const old = data.bills.find((b) => b.id === editId);
  if (!old || old.voidedAt) return data;
  return reverseBill(data, editId, now, 'edited');
}

/** Save the draft as a paid bill (cash or UPI). The draft id is the bill id, so a retry never saves twice. */
export function commitCashBill(data: AppData, now: number, method: 'cash' | 'upi' = 'cash'): { data: AppData; bill: Bill } {
  if (data.bills.some((b) => b.id === data.draft.id)) throw new LedgerError('DUPLICATE_BILL');
  if (!data.draft.items.length) throw new LedgerError('EMPTY_BILL');
  const base = prepareCommitBase(data, now);
  const number = nextBillNumber(base);
  const bill = finalizeBill(base.draft, number, method, null, now, Boolean(base.settings.taxEnabled));
  return {
    bill,
    data: {
      ...base,
      bills: [...base.bills, bill],
      ...afterSale(base, bill, now),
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
  const base = prepareCommitBase(data, now);
  const number = nextBillNumber(base);
  const bill = finalizeBill(base.draft, number, 'credit', customerId, now, Boolean(base.settings.taxEnabled));
  const entry: LedgerEntry = {
    id: newId('led'),
    customerId,
    kind: 'credit',
    amountPaise: bill.totalPaise,
    billId: bill.id,
    note: `Bill #${number}`,
    createdAt: now,
  };
  const ledger = [...base.ledger, entry];
  return {
    bill,
    balancePaise: balanceOf(ledger, customerId),
    data: {
      ...base,
      bills: [...base.bills, bill],
      ledger,
      ...afterSale(base, bill, now),
      billCounter: number,
      draft: emptyDraft(now),
      draftHistory: [],
    },
  };
}

/** How a bill was settled: cash, UPI and udhaar parts that always add up to its total. */
export function billParts(bill: Pick<Bill, 'method' | 'totalPaise' | 'split'>): BillSplit {
  if (bill.split) return bill.split;
  return {
    cashPaise: bill.method === 'cash' ? bill.totalPaise : 0,
    upiPaise: bill.method === 'upi' ? bill.totalPaise : 0,
    creditPaise: bill.method === 'credit' ? bill.totalPaise : 0,
  };
}

export interface SplitInput {
  /** Paid now, at the counter. */
  paidPaise: number;
  paidMethod: PaidMethod;
  /** Where the rest goes: the customer's udhaar, or the other paid mode. */
  restMethod: PaymentMethod;
  customerId: string | null;
}

/** The parts a split settles into. Throws when the numbers do not add up to a real split. */
export function splitParts(totalPaise: number, input: Pick<SplitInput, 'paidPaise' | 'paidMethod' | 'restMethod'>): BillSplit {
  const { paidPaise, paidMethod, restMethod } = input;
  if (!Number.isInteger(paidPaise) || paidPaise <= 0) throw new LedgerError('INVALID_AMOUNT');
  // Paying more than the bill is not a split (no advance credit in this version).
  if (paidPaise > totalPaise) throw new LedgerError('OVERPAYMENT');
  const rest = totalPaise - paidPaise;
  const parts: BillSplit = { cashPaise: 0, upiPaise: 0, creditPaise: 0 };
  const key = (m: PaymentMethod) => (m === 'cash' ? 'cashPaise' : m === 'upi' ? 'upiPaise' : 'creditPaise');
  parts[key(paidMethod)] += paidPaise;
  parts[key(restMethod)] += rest;
  // Invariant checked before anything is saved: bill total = received + due.
  if (parts.cashPaise + parts.upiPaise + parts.creditPaise !== totalPaise) throw new LedgerError('INVALID_AMOUNT');
  return parts;
}

/**
 * Save the draft as a bill paid in two ways ("₹100 cash, baaki udhaar" or "₹100 cash, baaki UPI").
 * The bill, the udhaar ledger entry (if any) and the fresh draft are one new AppData value.
 */
export function commitSplitBill(data: AppData, input: SplitInput, now: number, expectedDraftId?: string): { data: AppData; bill: Bill; balancePaise: number | null } {
  if (expectedDraftId && expectedDraftId !== data.draft.id) throw new LedgerError('DUPLICATE_BILL');
  if (data.bills.some((b) => b.id === data.draft.id)) throw new LedgerError('DUPLICATE_BILL');
  if (!data.draft.items.length) throw new LedgerError('EMPTY_BILL');
  if (input.restMethod === 'credit') {
    if (!input.customerId) throw new LedgerError('CUSTOMER_NOT_FOUND');
    requireCustomer(data, input.customerId);
  }
  const base = prepareCommitBase(data, now);
  const number = nextBillNumber(base);
  const probe = finalizeBill(base.draft, number, 'cash', null, now, Boolean(base.settings.taxEnabled));
  const split = splitParts(probe.totalPaise, input);
  const onCredit = split.creditPaise > 0;
  if (onCredit) {
    if (!input.customerId) throw new LedgerError('CUSTOMER_NOT_FOUND');
    requireCustomer(base, input.customerId);
  }
  const method: PaymentMethod = onCredit ? 'credit' : split.cashPaise > 0 ? 'cash' : 'upi';
  // A "split" where everything went one way is an ordinary bill.
  const single = [split.cashPaise, split.upiPaise, split.creditPaise].filter((v) => v > 0).length === 1;
  const bill: Bill = { ...probe, method, customerId: onCredit ? input.customerId : null, ...(single ? {} : { split }) };
  let ledger = base.ledger;
  if (onCredit) {
    const paidLabel = input.paidMethod === 'upi' ? 'UPI' : 'cash';
    ledger = [
      ...ledger,
      {
        id: newId('led'),
        customerId: input.customerId!,
        kind: 'credit',
        amountPaise: split.creditPaise,
        billId: bill.id,
        note: single ? `Bill #${number}` : `Bill #${number} (₹${bill.totalPaise / 100} total, ₹${input.paidPaise / 100} paid by ${paidLabel})`,
        createdAt: now,
      },
    ];
  }
  return {
    bill,
    balancePaise: onCredit ? balanceOf(ledger, input.customerId!) : null,
    data: {
      ...base,
      bills: [...base.bills, bill],
      ledger,
      ...afterSale(base, bill, now),
      billCounter: number,
      draft: emptyDraft(now),
      draftHistory: [],
    },
  };
}

/** Load an existing non-voided bill into the draft for editing & reissuing. */
export function loadBillForEdit(data: AppData, billId: string, now: number): AppData {
  const bill = data.bills.find((b) => b.id === billId);
  if (!bill) throw new LedgerError('NOT_FOUND');
  if (bill.voidedAt) throw new LedgerError('ALREADY_REVERSED');
  const nextDraft = {
    id: newId('bill'),
    items: bill.items.map((it) => ({ ...it, id: newId('item') })),
    discountPaise: bill.discountPaise,
    createdAt: now,
    editingBillId: bill.id,
  };
  return {
    ...data,
    draft: nextDraft,
    draftHistory: data.draft.items.length ? [...data.draftHistory, data.draft].slice(-30) : data.draftHistory,
  };
}

/** Record a repayment. Overpayments are rejected; callers must cap explicitly. */
export function recordPayment(data: AppData, customerId: string, amountPaise: number, now: number, method: PaidMethod = 'cash'): { data: AppData; payment: Payment; balancePaise: number } {
  requireCustomer(data, customerId);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new LedgerError('INVALID_AMOUNT');
  const before = balanceOf(data.ledger, customerId);
  if (before <= 0) throw new LedgerError('NOTHING_OWED');
  if (amountPaise > before) throw new LedgerError('OVERPAYMENT');
  const payment: Payment = { id: newId('pay'), customerId, amountPaise, createdAt: now, method };
  const entry: LedgerEntry = {
    id: newId('led'),
    customerId,
    kind: 'payment',
    amountPaise: -amountPaise,
    paymentId: payment.id,
    note: method === 'upi' ? 'Payment received (UPI)' : 'Payment received (cash)',
    createdAt: now,
  };
  const ledger = [...data.ledger, entry];
  return { payment, balancePaise: balanceOf(ledger, customerId), data: { ...data, payments: [...data.payments, payment], ledger } };
}

/**
 * Hand back a customer's advance (they paid for a bill that was later reversed or moved).
 * Appends a 'refund' ledger entry that brings the balance back towards zero; nothing is edited.
 * Only what the shop actually holds for the customer can be refunded.
 */
export function refundAdvance(data: AppData, customerId: string, amountPaise: number, now: number, method: PaidMethod = 'cash'): { data: AppData; entry: LedgerEntry; balancePaise: number } {
  requireCustomer(data, customerId);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new LedgerError('INVALID_AMOUNT');
  const advance = advanceOf(data.ledger, customerId);
  if (advance <= 0) throw new LedgerError('NO_ADVANCE');
  if (amountPaise > advance) throw new LedgerError('REFUND_TOO_MUCH');
  const entry: LedgerEntry = {
    id: newId('led'),
    customerId,
    kind: 'refund',
    amountPaise,
    method,
    note: method === 'upi' ? 'Advance refunded (UPI)' : 'Advance refunded (cash)',
    createdAt: now,
  };
  const ledger = [...data.ledger, entry];
  return { entry, balancePaise: balanceOf(ledger, customerId), data: { ...data, ledger } };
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
export function reverseBill(data: AppData, billId: string, now: number, reason?: string): AppData {
  const bill = data.bills.find((b) => b.id === billId);
  if (!bill) throw new LedgerError('NOT_FOUND');
  if (bill.voidedAt) throw new LedgerError('ALREADY_REVERSED');
  const why = reason?.trim().slice(0, 80) || undefined;
  const bills = data.bills.map((b) => (b.id === billId ? { ...b, voidedAt: now, ...(why ? { voidReason: why } : {}) } : b));
  let ledger = data.ledger;
  const credit = billParts(bill).creditPaise;
  if (credit > 0 && bill.customerId) {
    const original = data.ledger.find((e) => e.billId === billId && e.kind === 'credit');
    ledger = [
      ...ledger,
      {
        id: newId('led'),
        customerId: bill.customerId,
        kind: 'reversal',
        // Only the part that went on the account comes off it; the cash part never touched the ledger.
        amountPaise: -(original?.amountPaise ?? credit),
        billId,
        reversesId: original?.id,
        note: `Reversal of bill #${bill.number}${why ? ` (${why})` : ''}`,
        createdAt: now,
      },
    ];
  }
  return { ...data, bills, ledger, movements: [...data.movements, ...reversalMovements(data, bill, now)] };
}

/**
 * "Yeh bill Ramesh ka nahi, Suresh ka hai": the udhaar went to the wrong customer.
 * Nothing is edited: the old bill is reversed (its ledger entry undone, with the reason) and the
 * same items are saved again as a new bill on the right customer's account. Stock is unchanged overall.
 */
export function moveBillToCustomer(data: AppData, billId: string, customerId: string, now: number): { data: AppData; bill: Bill; balancePaise: number } {
  const old = data.bills.find((b) => b.id === billId);
  if (!old) throw new LedgerError('NOT_FOUND');
  if (old.voidedAt) throw new LedgerError('ALREADY_REVERSED');
  if (billParts(old).creditPaise <= 0 || !old.customerId) throw new LedgerError('NOT_CREDIT_BILL');
  if (old.customerId === customerId) throw new LedgerError('SAME_CUSTOMER');
  const to = requireCustomer(data, customerId);
  const fromName = data.customers.find((c) => c.id === old.customerId)?.name ?? '';
  const reversed = reverseBill(data, billId, now, `wrong customer: moved from ${fromName} to ${to.name}`);
  const number = reversed.billCounter + 1;
  const bill: Bill = {
    ...old,
    id: newId('bill'),
    number,
    items: old.items.map((i) => ({ ...i, id: newId('item') })),
    customerId,
    // The sale happened when the old bill was made: reports keep it on that day.
    createdAt: old.createdAt,
    correctionOf: old.id,
  };
  delete bill.voidedAt;
  delete bill.voidReason;
  const credit = billParts(old).creditPaise;
  const ledger = [
    ...reversed.ledger,
    { id: newId('led'), customerId, kind: 'credit' as const, amountPaise: credit, billId: bill.id, note: `Bill #${number} (moved from bill #${old.number})`, createdAt: now },
  ];
  return {
    bill,
    balancePaise: balanceOf(ledger, customerId),
    data: {
      ...reversed,
      bills: [...reversed.bills, bill],
      ledger,
      movements: [...reversed.movements, ...saleMovements(reversed.products, bill, now)],
      billCounter: number,
    },
  };
}

/** Customers whose name or first name is the same as this one ("Ramesh" → Ramesh Kumar, Ramesh Gupta). */
export function sameNameCustomers(customers: Customer[], name: string): Customer[] {
  const first = name.trim().toLowerCase().split(/\s+/)[0];
  return customers.filter((c) => c.name.trim().toLowerCase().split(/\s+/)[0] === first);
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

export function createCustomer(data: AppData, name: string, phone: string | null, now: number, note?: string | null): { data: AppData; customer: Customer } {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 40) throw new LedgerError('INVALID_NAME');
  if (findCustomerByName(data.customers, clean)) throw new LedgerError('DUPLICATE_CUSTOMER');
  const cleanNote = note?.trim().slice(0, 40) || null;
  const customer: Customer = { id: newId('cust'), name: clean, phone, createdAt: now, ...(cleanNote ? { note: cleanNote } : {}) };
  return { customer, data: { ...data, customers: [...data.customers, customer] } };
}

export function updateCustomerNote(data: AppData, customerId: string, note: string | null): AppData {
  requireCustomer(data, customerId);
  const clean = note?.trim().slice(0, 40) || null;
  return { ...data, customers: data.customers.map((c) => (c.id === customerId ? { ...c, note: clean } : c)) };
}

export function updateCustomerPhone(data: AppData, customerId: string, phone: string | null): AppData {
  requireCustomer(data, customerId);
  return { ...data, customers: data.customers.map((c) => (c.id === customerId ? { ...c, phone } : c)) };
}

/** The most recent bill that has not been reversed. */
export function lastBill(data: AppData): Bill | null {
  return [...data.bills].filter((b) => !b.voidedAt).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
}

/** Most recent non-voided committed transaction, used by voice "undo" after a save. */
export function lastCommitted(data: AppData): { type: 'bill' | 'payment'; id: string; at: number } | null {
  const bill = [...data.bills].filter((b) => !b.voidedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
  const pay = [...data.payments].filter((p) => !p.voidedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!bill && !pay) return null;
  if (bill && (!pay || bill.createdAt >= pay.createdAt)) return { type: 'bill', id: bill.id, at: bill.createdAt };
  return { type: 'payment', id: pay!.id, at: pay!.createdAt };
}
