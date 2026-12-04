/**
 * Core domain types for BillFlow.
 * All money is stored as integer paise. All quantities are stored as integer
 * thousandths of the item's unit ("milli-units") so arithmetic stays exact.
 */

export type Lang = 'hi' | 'te' | 'ta' | 'mr' | 'bn' | 'en';

export type Unit = 'kg' | 'g' | 'l' | 'ml' | 'packet' | 'piece' | 'dozen';

export interface Product {
  id: string;
  name: string;
  /** Localised display names keyed by language. */
  names: Partial<Record<Lang, string>>;
  /** Spoken / written aliases across scripts and transliterations. */
  aliases: string[];
  unit: Unit;
  /** Last confirmed rate per unit, in paise. null when never confirmed. */
  ratePaise: number | null;
  updatedAt: number;
  /** Removed from the catalogue. Kept so past bills still resolve; never matched again. */
  archivedAt?: number;
  /** Short per-shop code (P001, P002…), assigned when the product is created. */
  code?: string;
  sku?: string | null;
  barcode?: string | null;
  category?: string | null;
  brand?: string | null;
  /** Purchase (cost) price per unit, in paise. */
  costPaise?: number | null;
  /** Count stock for this product from its movements. */
  trackStock?: boolean;
  /** Warn when stock falls to this level (milli-units). */
  minStockMilli?: number | null;
  /** GST rate in basis points (500 = 5%). Recorded only; bills do not add tax yet. */
  taxRateBp?: number | null;
  /**
   * Regional names generated from the grocery dictionary ("chawal", "బియ్యం" for
   * a rice product). Matched like other names, but an other name the shop typed
   * always wins over a generated one.
   */
  autoAliases?: string[];
}

export type PriceSource = 'manual' | 'import' | 'bill';

/** One change of a product's selling or purchase price. Never edited. */
export interface PriceChange {
  id: string;
  productId: string;
  kind: 'selling' | 'purchase';
  oldPaise: number | null;
  newPaise: number | null;
  source: PriceSource;
  createdAt: number;
}

export type MovementKind = 'opening' | 'sale' | 'sale_reversal' | 'adjustment';

/** A change in stock on hand. Stock is the sum of a product's movements; nothing is overwritten. */
export interface StockMovement {
  id: string;
  productId: string;
  kind: MovementKind;
  /** Signed, in the product's unit: positive adds stock, negative removes it. */
  qtyMilli: number;
  billId?: string;
  importJobId?: string;
  note?: string;
  createdAt: number;
}

/** What one catalogue import did, kept for audit. */
export interface ImportJob {
  id: string;
  fileName: string;
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  empty: number;
  createdAt: number;
}

export interface BillItem {
  id: string;
  productId: string | null;
  name: string;
  qtyMilli: number;
  unit: Unit;
  ratePaise: number;
  totalPaise: number;
  /** True when recognition or matching was unsure; shown highlighted. */
  uncertain?: boolean;
}

export interface DraftBill {
  /** Doubles as the idempotency key of the bill this draft becomes. */
  id: string;
  items: BillItem[];
  discountPaise: number;
  createdAt: number;
}

export type PaymentMethod = 'cash' | 'credit';

export interface Bill {
  id: string;
  number: number;
  items: BillItem[];
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  method: PaymentMethod;
  customerId: string | null;
  createdAt: number;
  /** Set when the bill was reversed through an auditable reversal entry. */
  voidedAt?: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  createdAt: number;
}

export type LedgerKind = 'opening' | 'credit' | 'payment' | 'reversal';

/**
 * A ledger entry changes what a customer owes. Positive amounts increase the
 * outstanding balance (credit sales), negative amounts reduce it (payments).
 */
export interface LedgerEntry {
  id: string;
  customerId: string;
  kind: LedgerKind;
  amountPaise: number;
  billId?: string;
  paymentId?: string;
  reversesId?: string;
  note?: string;
  createdAt: number;
}

export interface Payment {
  id: string;
  customerId: string;
  amountPaise: number;
  createdAt: number;
  voidedAt?: number;
}

export interface ShopSettings {
  shopName: string;
  lang: Lang;
  speak: boolean;
  onboarded: boolean;
  demoMode: boolean;
  /** Voice chosen in Settings; null = best available for the language. */
  voiceURI?: string | null;
  /** Speaking speed, 0.7–1.3. */
  speechRate?: number;
  /** Shop profile collected at onboarding (real shops only). */
  category?: ShopCategory;
  ownerName?: string;
  currency?: 'INR';
  address?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
}

export type ShopCategory = 'grocery' | 'supermarket' | 'vegetables' | 'clothing' | 'stationery' | 'tea_stall' | 'general' | 'other';

export interface AppData {
  version: number;
  settings: ShopSettings;
  products: Product[];
  customers: Customer[];
  bills: Bill[];
  ledger: LedgerEntry[];
  payments: Payment[];
  draft: DraftBill;
  /** Snapshots of earlier draft states for draft-level undo. */
  draftHistory: DraftBill[];
  billCounter: number;
  /** Price changes, oldest first. */
  priceHistory: PriceChange[];
  /** Stock movements, oldest first. */
  movements: StockMovement[];
  importJobs: ImportJob[];
}

export type Intent =
  | 'ADD_ITEM'
  | 'ADD_MULTIPLE_ITEMS'
  | 'REMOVE_ITEM'
  | 'UPDATE_QUANTITY'
  | 'UPDATE_PRICE'
  | 'APPLY_DISCOUNT'
  | 'REMOVE_DISCOUNT'
  | 'CLEAR_BILL'
  | 'SAVE_CASH_BILL'
  | 'SAVE_CREDIT_BILL'
  | 'CREATE_CUSTOMER'
  | 'CHECK_BALANCE'
  | 'RECORD_PAYMENT'
  | 'DAILY_SUMMARY'
  | 'GENERATE_REMINDER'
  | 'UNDO'
  | 'CONFIRM'
  | 'CANCEL'
  | 'CHOOSE'
  | 'HELP'
  | 'UNKNOWN';

export type PriceKind = 'total' | 'rate';

export interface ProductMatch {
  productId: string | null;
  /** 0..1 similarity of the best candidate. */
  score: number;
  /** Close runner-up product ids when the match is ambiguous. */
  alternatives: string[];
}

export interface ParsedItem {
  raw: string;
  name: string;
  match: ProductMatch;
  qtyMilli: number | null;
  unit: Unit | null;
  pricePaise: number | null;
  priceKind: PriceKind | null;
}

export interface CustomerRef {
  /** Name as heard. */
  name: string;
  customerId: string | null;
  score: number;
}

export type CommandSource = 'voice' | 'text' | 'demo' | 'manual';

export interface VoiceCommand {
  intent: Intent;
  raw: string;
  normalized: string;
  items?: ParsedItem[];
  target?: ParsedItem;
  amountPaise?: number;
  percent?: number;
  customer?: CustomerRef;
  /** For CHOOSE: index of the chosen option. For CHOOSE via price: kind. */
  index?: number;
  priceKind?: PriceKind;
  phone?: string;
  confidence?: number;
  source: CommandSource;
}

export type PendingAction =
  | { kind: 'need_rate'; item: Omit<BillItem, 'ratePaise' | 'totalPaise' | 'id'>; queue: ParsedItem[] }
  | { kind: 'choose_product'; options: string[]; parsed: ParsedItem; queue: ParsedItem[] }
  | { kind: 'price_kind'; parsed: ParsedItem; queue: ParsedItem[] }
  | { kind: 'confirm_credit'; draftId: string; customerId: string; totalPaise: number }
  | { kind: 'create_customer'; name: string; phone: string | null; then: 'credit' | 'none' }
  | { kind: 'confirm_payment'; customerId: string; amountPaise: number; requestedPaise: number; duplicate: boolean }
  | { kind: 'confirm_uncertain'; itemIds: string[] }
  | { kind: 'confirm_reverse'; target: { type: 'bill' | 'payment'; id: string } };

export interface ConversationContext {
  pending: PendingAction | null;
  /** Last customer mentioned; lets "unko yaad dilao" style follow-ups work. */
  lastCustomerId: string | null;
}

export type ResultTone = 'success' | 'info' | 'question' | 'warning' | 'error';

export interface ReminderDraft {
  customerId: string;
  message: string;
}

export interface CommandResult {
  intent: Intent;
  tone: ResultTone;
  /** Message shown on screen (and spoken when speech is on). */
  message: string;
  /** Item ids touched by the command; used for highlighting. */
  touchedItemIds?: string[];
  reminder?: ReminderDraft;
  /** Route the UI should show after the command, if any. */
  navigate?: string;
  /** True when financial data changed. */
  mutated: boolean;
}
