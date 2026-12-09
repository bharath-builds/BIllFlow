import { generateAliases } from '../domain/aliases';
import { emptyDraft } from '../domain/billing';
import { SCHEMA_VERSION } from '../data/seed';
import type { AppData, Bill, Customer, ImportJob, LearnedItem, LedgerEntry, Payment, PriceChange, Product, ShopSettings, StockMovement, Unit } from '../types';

/**
 * Pure conversion between the app's local data and the Supabase table rows.
 * Timestamps are epoch milliseconds locally and ISO strings in Postgres.
 */

const iso = (ms: number) => new Date(ms).toISOString();
const ms = (s: string) => Date.parse(s);
const msOrUndef = (s: string | null) => (s ? Date.parse(s) : undefined);

export interface ProductRow {
  shop_id: string; id: string; name: string; names: Product['names']; aliases: string[]; unit: Unit; rate_paise: number | null; updated_at: string; archived_at: string | null;
  code: string | null; sku: string | null; barcode: string | null; category: string | null; brand: string | null; cost_paise: number | null;
  track_stock: boolean; min_stock_milli: number | null; tax_rate_bp: number | null; auto_aliases: string[];
}
export interface PriceRow { shop_id: string; id: string; product_id: string; kind: PriceChange['kind']; old_paise: number | null; new_paise: number | null; source: PriceChange['source']; created_at: string }
export interface MovementRow {
  shop_id: string; id: string; product_id: string; kind: StockMovement['kind']; qty_milli: number; bill_id: string | null; import_job_id: string | null; note: string | null; created_at: string;
}
export interface ImportJobRow {
  shop_id: string; id: string; file_name: string; total_rows: number; created: number; updated: number; skipped: number; failed: number; empty: number; created_at: string;
}
export interface LearnedRow {
  shop_id: string; id: string; kind: LearnedItem['kind']; phrase: string; target_id: string; unit: Unit | null;
  source: LearnedItem['source']; status: LearnedItem['status']; created_at: string; updated_at: string;
}
export interface CustomerRow { shop_id: string; id: string; name: string; phone: string | null; created_at: string; note?: string | null }
export interface BillRow {
  shop_id: string; id: string; number: number; subtotal_paise: number; discount_paise: number; tax_paise?: number | null; total_paise: number;
  method: Bill['method']; customer_id: string | null; created_at: string; voided_at: string | null;
  cash_paise?: number | null; upi_paise?: number | null; credit_paise?: number | null; void_reason?: string | null; correction_of?: string | null;
}
export interface BillItemRow {
  shop_id: string; bill_id: string; line_no: number; item_id: string; product_id: string | null; name: string;
  qty_milli: number; unit: Unit; rate_paise: number; total_paise: number; uncertain: boolean;
  rate_from?: 'derived' | 'amount' | null;
  tax_rate_bp?: number | null;
  tax_paise?: number | null;
}
export interface PaymentRow { shop_id: string; id: string; customer_id: string; amount_paise: number; created_at: string; voided_at: string | null; method?: 'cash' | 'upi' | null }
export interface LedgerRow {
  shop_id: string; id: string; customer_id: string; kind: LedgerEntry['kind']; amount_paise: number;
  bill_id: string | null; payment_id: string | null; reverses_id: string | null; note: string | null; created_at: string;
  method?: 'cash' | 'upi' | null;
}

export interface CloudRows {
  products: ProductRow[];
  customers: CustomerRow[];
  bills: BillRow[];
  bill_items: BillItemRow[];
  payments: PaymentRow[];
  ledger_entries: LedgerRow[];
  product_import_jobs: ImportJobRow[];
  product_price_history: PriceRow[];
  inventory_movements: MovementRow[];
  learned_items: LearnedRow[];
}

/** Tables in foreign-key order: parents before children. */
export const TABLE_ORDER: (keyof CloudRows)[] = [
  'customers', 'products', 'bills', 'bill_items', 'payments', 'ledger_entries', 'product_import_jobs', 'product_price_history', 'inventory_movements', 'learned_items',
];

/** Primary-key columns per table, used for upserts. */
export const CONFLICT_KEYS: Record<keyof CloudRows, string> = {
  products: 'shop_id,id',
  customers: 'shop_id,id',
  bills: 'shop_id,id',
  bill_items: 'shop_id,bill_id,line_no',
  payments: 'shop_id,id',
  ledger_entries: 'shop_id,id',
  product_import_jobs: 'shop_id,id',
  product_price_history: 'shop_id,id',
  inventory_movements: 'shop_id,id',
  learned_items: 'shop_id,id',
};

/** A bill line's name as stored ("Shirt (XL)"): split back into the product's name and the size or colour. */
function nameAndVariant(stored: string, productId: string | null, products: Product[]): { name: string; variant?: string } {
  const p = productId ? products.find((x) => x.id === productId) : undefined;
  const m = /^(.*) \(([^()]+)\)$/.exec(stored);
  if (p && m && m[1] === p.name && stored !== p.name) return { name: m[1], variant: m[2] };
  return { name: stored };
}

export function rowKey(table: keyof CloudRows, row: CloudRows[keyof CloudRows][number]): string {
  return table === 'bill_items' ? `${table}:${(row as BillItemRow).bill_id}:${(row as BillItemRow).line_no}` : `${table}:${(row as { id: string }).id}`;
}

export function toRows(data: AppData, shopId: string): CloudRows {
  return {
    products: data.products.map((p) => ({
      shop_id: shopId, id: p.id, name: p.name, names: p.names, aliases: p.aliases, unit: p.unit, rate_paise: p.ratePaise, updated_at: iso(p.updatedAt), archived_at: p.archivedAt ? iso(p.archivedAt) : null,
      code: p.code ?? null, sku: p.sku ?? null, barcode: p.barcode ?? null, category: p.category ?? null, brand: p.brand ?? null, cost_paise: p.costPaise ?? null,
      track_stock: Boolean(p.trackStock), min_stock_milli: p.minStockMilli ?? null, tax_rate_bp: p.taxRateBp ?? null, auto_aliases: p.autoAliases ?? [],
    })),
    customers: data.customers.map((c) => ({ shop_id: shopId, id: c.id, name: c.name, phone: c.phone, created_at: iso(c.createdAt), note: c.note ?? null })),
    bills: data.bills.map((b) => ({
      shop_id: shopId, id: b.id, number: b.number, subtotal_paise: b.subtotalPaise, discount_paise: b.discountPaise,
      ...(b.taxPaise != null ? { tax_paise: b.taxPaise } : {}),
      total_paise: b.totalPaise,
      method: b.method, customer_id: b.customerId, created_at: iso(b.createdAt), voided_at: b.voidedAt ? iso(b.voidedAt) : null,
      cash_paise: b.split?.cashPaise ?? null, upi_paise: b.split?.upiPaise ?? null, credit_paise: b.split?.creditPaise ?? null,
      void_reason: b.voidReason ?? null, correction_of: b.correctionOf ?? null,
    })),
    bill_items: data.bills.flatMap((b) =>
      b.items.map((i, idx) => ({
        shop_id: shopId, bill_id: b.id, line_no: idx + 1, item_id: i.id, product_id: i.productId, name: i.variant ? `${i.name} (${i.variant})` : i.name,
        qty_milli: i.qtyMilli, unit: i.unit, rate_paise: i.ratePaise, total_paise: i.totalPaise, uncertain: Boolean(i.uncertain),
        ...(i.rateFrom ? { rate_from: i.rateFrom } : {}),
        ...(i.taxRateBp != null ? { tax_rate_bp: i.taxRateBp } : {}),
        ...(i.taxPaise != null ? { tax_paise: i.taxPaise } : {}),
      })),
    ),
    payments: data.payments.map((p) => ({
      shop_id: shopId, id: p.id, customer_id: p.customerId, amount_paise: p.amountPaise, created_at: iso(p.createdAt), voided_at: p.voidedAt ? iso(p.voidedAt) : null,
      ...(p.method ? { method: p.method } : {}),
    })),
    ledger_entries: data.ledger.map((e) => ({
      shop_id: shopId, id: e.id, customer_id: e.customerId, kind: e.kind, amount_paise: e.amountPaise,
      bill_id: e.billId ?? null, payment_id: e.paymentId ?? null, reverses_id: e.reversesId ?? null, note: e.note ?? null, created_at: iso(e.createdAt),
      ...(e.method ? { method: e.method } : {}),
    })),
    product_import_jobs: data.importJobs.map((j) => ({
      shop_id: shopId, id: j.id, file_name: j.fileName, total_rows: j.totalRows, created: j.created, updated: j.updated, skipped: j.skipped, failed: j.failed, empty: j.empty, created_at: iso(j.createdAt),
    })),
    product_price_history: data.priceHistory.map((c) => ({
      shop_id: shopId, id: c.id, product_id: c.productId, kind: c.kind, old_paise: c.oldPaise, new_paise: c.newPaise, source: c.source, created_at: iso(c.createdAt),
    })),
    inventory_movements: data.movements.map((m) => ({
      shop_id: shopId, id: m.id, product_id: m.productId, kind: m.kind, qty_milli: m.qtyMilli, bill_id: m.billId ?? null, import_job_id: m.importJobId ?? null, note: m.note ?? null, created_at: iso(m.createdAt),
    })),
    learned_items: (data.learned ?? []).map((l) => ({
      shop_id: shopId, id: l.id, kind: l.kind, phrase: l.phrase, target_id: l.targetId, unit: l.unit ?? null,
      source: l.source, status: l.status, created_at: iso(l.createdAt), updated_at: iso(l.updatedAt),
    })),
  };
}

/** Rebuild local app data from cloud rows. The open draft always starts empty. */
export function fromRows(rows: CloudRows, settings: ShopSettings, now: number): AppData {
  const products: Product[] = rows.products.map((r) => ({
    id: r.id, name: r.name, names: r.names ?? {}, aliases: r.aliases ?? [], unit: r.unit, ratePaise: r.rate_paise === null ? null : Number(r.rate_paise), updatedAt: ms(r.updated_at),
    ...(r.archived_at ? { archivedAt: ms(r.archived_at) } : {}),
    ...(r.code ? { code: r.code } : {}),
    ...(r.sku != null ? { sku: r.sku } : {}),
    ...(r.barcode != null ? { barcode: r.barcode } : {}),
    ...(r.category != null ? { category: r.category } : {}),
    ...(r.brand != null ? { brand: r.brand } : {}),
    ...(r.cost_paise != null ? { costPaise: Number(r.cost_paise) } : {}),
    ...(r.track_stock ? { trackStock: true } : {}),
    ...(r.min_stock_milli != null ? { minStockMilli: Number(r.min_stock_milli) } : {}),
    ...(r.tax_rate_bp != null ? { taxRateBp: Number(r.tax_rate_bp) } : {}),
    ...(r.auto_aliases?.length ? { autoAliases: r.auto_aliases } : {}),
  })).map((p) => {
    // Generated names follow the current grocery dictionary.
    const autoAliases = generateAliases(p);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropped on purpose
    const { autoAliases: _old, ...rest } = p;
    return autoAliases.length ? { ...rest, autoAliases } : rest;
  });
  const byTime = <T extends { created_at: string }>(rs: T[] | undefined) => [...(rs ?? [])].sort((a, b) => ms(a.created_at) - ms(b.created_at));
  const priceHistory: PriceChange[] = byTime(rows.product_price_history).map((r) => ({
    id: r.id, productId: r.product_id, kind: r.kind, oldPaise: r.old_paise === null ? null : Number(r.old_paise), newPaise: r.new_paise === null ? null : Number(r.new_paise), source: r.source, createdAt: ms(r.created_at),
  }));
  const movements: StockMovement[] = byTime(rows.inventory_movements).map((r) => ({
    id: r.id, productId: r.product_id, kind: r.kind, qtyMilli: Number(r.qty_milli), createdAt: ms(r.created_at),
    ...(r.bill_id ? { billId: r.bill_id } : {}),
    ...(r.import_job_id ? { importJobId: r.import_job_id } : {}),
    ...(r.note ? { note: r.note } : {}),
  }));
  const importJobs: ImportJob[] = byTime(rows.product_import_jobs).map((r) => ({
    id: r.id, fileName: r.file_name, totalRows: r.total_rows, created: r.created, updated: r.updated, skipped: r.skipped, failed: r.failed, empty: r.empty, createdAt: ms(r.created_at),
  }));
  const learned: LearnedItem[] = byTime(rows.learned_items).map((r) => ({
    id: r.id, kind: r.kind, phrase: r.phrase, targetId: r.target_id, ...(r.unit ? { unit: r.unit } : {}),
    source: r.source, status: r.status, createdAt: ms(r.created_at), updatedAt: ms(r.updated_at),
  }));
  const customers: Customer[] = rows.customers.map((r) => ({ id: r.id, name: r.name, phone: r.phone, createdAt: ms(r.created_at), ...(r.note ? { note: r.note } : {}) }));
  const itemsByBill = new Map<string, BillItemRow[]>();
  for (const it of rows.bill_items) itemsByBill.set(it.bill_id, [...(itemsByBill.get(it.bill_id) ?? []), it]);
  const bills: Bill[] = rows.bills
    .map((r) => ({
      id: r.id,
      number: r.number,
      items: (itemsByBill.get(r.id) ?? [])
        .sort((a, b) => a.line_no - b.line_no)
        .map((i) => ({
          id: i.item_id, productId: i.product_id, ...nameAndVariant(i.name, i.product_id, products), qtyMilli: Number(i.qty_milli), unit: i.unit,
          ratePaise: Number(i.rate_paise), totalPaise: Number(i.total_paise), ...(i.uncertain ? { uncertain: true } : {}),
          ...(i.rate_from ? { rateFrom: i.rate_from } : {}),
          ...(i.tax_rate_bp != null ? { taxRateBp: Number(i.tax_rate_bp) } : {}),
          ...(i.tax_paise != null ? { taxPaise: Number(i.tax_paise) } : {}),
        })),
      subtotalPaise: Number(r.subtotal_paise),
      discountPaise: Number(r.discount_paise),
      ...(r.tax_paise != null ? { taxPaise: Number(r.tax_paise) } : {}),
      totalPaise: Number(r.total_paise),
      method: r.method,
      customerId: r.customer_id,
      createdAt: ms(r.created_at),
      ...(r.voided_at ? { voidedAt: ms(r.voided_at) } : {}),
      ...(r.void_reason ? { voidReason: r.void_reason } : {}),
      ...(r.correction_of ? { correctionOf: r.correction_of } : {}),
      ...(r.cash_paise != null && r.upi_paise != null && r.credit_paise != null
        ? { split: { cashPaise: Number(r.cash_paise), upiPaise: Number(r.upi_paise), creditPaise: Number(r.credit_paise) } }
        : {}),
    }))
    .sort((a, b) => a.number - b.number || a.createdAt - b.createdAt);
  const payments: Payment[] = [...rows.payments].sort((a, b) => ms(a.created_at) - ms(b.created_at)).map((r) => ({
    id: r.id, customerId: r.customer_id, amountPaise: Number(r.amount_paise), createdAt: ms(r.created_at), ...(r.voided_at ? { voidedAt: msOrUndef(r.voided_at) } : {}),
    ...(r.method ? { method: r.method } : {}),
  }));
  const ledger: LedgerEntry[] = rows.ledger_entries
    .map((r) => ({
      id: r.id, customerId: r.customer_id, kind: r.kind, amountPaise: Number(r.amount_paise), createdAt: ms(r.created_at),
      ...(r.bill_id ? { billId: r.bill_id } : {}),
      ...(r.payment_id ? { paymentId: r.payment_id } : {}),
      ...(r.reverses_id ? { reversesId: r.reverses_id } : {}),
      ...(r.method ? { method: r.method } : {}),
      ...(r.note ? { note: r.note } : {}),
    }))
    .sort((a, b) => a.createdAt - b.createdAt);
  return {
    version: SCHEMA_VERSION,
    settings,
    products,
    customers,
    bills,
    ledger,
    payments,
    draft: emptyDraft(now),
    draftHistory: [],
    billCounter: bills.reduce((max, b) => Math.max(max, b.number), 0),
    priceHistory,
    movements,
    importJobs,
    learned,
  };
}
