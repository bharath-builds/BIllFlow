/**
 * Core domain types for BillFlow.
 * All money is stored as integer paise. All quantities are stored as integer
 * thousandths of the item's unit ("milli-units") so arithmetic stays exact.
 */

export type Lang = 'hi' | 'te' | 'ta' | 'mr' | 'bn' | 'en';

/** metre: cloth by length; strip: a medicine strip (patta); pair: shoes, socks (jodi). */
export type Unit = 'kg' | 'g' | 'l' | 'ml' | 'packet' | 'piece' | 'dozen' | 'metre' | 'strip' | 'pair';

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

export type LearnedKind = 'product_name' | 'customer_nickname' | 'preferred_unit';

/**
 * Something the assistant learned for this shop: another name for a product,
 * a nickname for a customer, or the unit a product is sold in when no unit is
 * said ("doodh" = packet). Learned only from an explicit confirmation or added
 * by hand in Settings. Never removed: deleting sets the status to 'deleted'.
 */
export interface LearnedItem {
  id: string;
  kind: LearnedKind;
  /** The words as the shopkeeper says them ("small rice", "pappu"); for a unit, the product's name as heard. */
  phrase: string;
  /** Product id (product_name, preferred_unit) or customer id (customer_nickname). */
  targetId: string;
  /** Only for preferred_unit. */
  unit?: Unit;
  source: 'confirmation' | 'manual';
  status: 'active' | 'deleted';
  createdAt: number;
  updatedAt: number;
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
  /**
   * Where the rate came from when it was not the catalogue's: 'derived' = worked out from a spoken
   * line total ("daal 2 kilo 180"); 'amount' = the catalogue rate with the quantity worked out from a
   * spoken amount ("50 ka chawal"). A derived rate never silently replaces a catalogue price.
   */
  rateFrom?: 'derived' | 'amount';
  /** Tax rate in basis points (e.g. 500 = 5%) copied from product when tax is enabled. */
  taxRateBp?: number;
  /** Tax amount in minor units for this line when tax is enabled. */
  taxPaise?: number;
  /** Size or colour said for this line ("XL", "size 32, blue"). The same product in another size is another line. */
  variant?: string;
}

export interface DraftBill {
  /** Doubles as the idempotency key of the bill this draft becomes. */
  id: string;
  items: BillItem[];
  discountPaise: number;
  createdAt: number;
  /** When editing an existing saved bill, saving voids the old bill and links via correctionOf. */
  editingBillId?: string;
}

/** How a bill was paid: cash in the drawer, UPI (any UPI app), or udhaar on the customer's account. */
export type PaymentMethod = 'cash' | 'upi' | 'credit';

/** How a bill's total was settled when it was paid in more than one way. Always sums to the bill total. */
export interface BillSplit {
  cashPaise: number;
  upiPaise: number;
  /** Put on the customer's udhaar account. */
  creditPaise: number;
}

export interface Bill {
  id: string;
  number: number;
  items: BillItem[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise?: number;
  totalPaise: number;
  method: PaymentMethod;
  customerId: string | null;
  createdAt: number;
  /** Set when the bill was reversed through an auditable reversal entry. */
  voidedAt?: number;
  /** Why it was reversed ("wrong customer", "customer returned goods"). */
  voidReason?: string;
  /** Paid in more than one way (cash + udhaar, cash + UPI). Absent: the whole total was paid by `method`. */
  split?: BillSplit;
  /** This bill replaces an earlier, reversed bill (for example, moved to the right customer). */
  correctionOf?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  createdAt: number;
  /** Tells two customers with similar names apart ("next street", "teacher"). */
  note?: string | null;
}

/**
 * 'refund' = money handed back to a customer who had paid more than they owed (an advance),
 * for example after a bill they had already paid for was reversed. It brings the balance back up to zero.
 */
export type LedgerKind = 'opening' | 'credit' | 'payment' | 'reversal' | 'refund';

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
  /** For 'refund' entries: how the money was handed back. */
  method?: PaidMethod;
  createdAt: number;
}

export interface Payment {
  id: string;
  customerId: string;
  amountPaise: number;
  createdAt: number;
  voidedAt?: number;
  /** How the repayment came in. Absent on records made before this was asked: treated as cash. */
  method?: PaidMethod;
}

export type CurrencyCode = 'INR' | 'USD' | 'GBP' | 'AED' | 'SGD' | 'CAD' | 'AUD';
export type DiasporaRegion = 'IN' | 'US' | 'UK' | 'UAE' | 'SG' | 'CA' | 'AU';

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
  currency?: CurrencyCode;
  /** Country/diaspora preset used for currency symbol, phone validation and digital pay label. */
  diasporaRegion?: DiasporaRegion;
  address?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  /** The shop's UPI ID or digital payment handle, added to payment reminders. Kept on this device. */
  upiId?: string | null;
  /** Owner PIN lock on this device: salted SHA-256 of the PIN. Never synced. Absent = no lock. */
  pinHash?: string | null;
  /** Opt-in item-level GST/tax calculation on bills (default false). */
  taxEnabled?: boolean;
}

/**
 * The kinds of shop onboarding offers today: kirana/grocery, clothing, medical and other.
 * The older values are still read (shops created before) and treated as the closest of the four.
 */
export type ShopCategory = 'grocery' | 'clothing' | 'medical' | 'other' | 'supermarket' | 'vegetables' | 'stationery' | 'tea_stall' | 'general';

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
  /** Names, nicknames and units learned for this shop (v3). */
  learned: LearnedItem[];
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
  | 'SAVE_UPI_BILL'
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
  | 'CREATE_PRODUCT'
  | 'HELP'
  /** "total", "total kitna hua": say the current bill's total. */
  | 'BILL_TOTAL'
  /** "cheeni nahi, gud", "not lux, dettol": swap one bill line for another product. */
  | 'REPLACE_ITEM'
  /** "305 ka bill, 100 cash, baaki udhaar": part paid now, the rest on the customer's account or by another mode. */
  | 'SAVE_SPLIT_BILL'
  /** "aaj UPI mein kitna aaya", "total outstanding", "is hafte ki bikri": a figure from saved records. */
  | 'REPORT_QUERY'
  /** "pichla bill cancel karo": reverse the last saved bill (asks first). */
  | 'CANCEL_LAST_BILL'
  /** "bas", "ho gaya", "that's all": items are done. Reads the total back and asks how it was paid; never saves by itself. */
  | 'FINISH_BILL'
  /** "dobara bolo", "repeat that": say the last reply again. Changes nothing. */
  | 'REPEAT'
  /** "namaste", "hello": a greeting. */
  | 'GREETING'
  /** "shukriya", "thank you", "theek hai": an acknowledgement. */
  | 'THANKS'
  /** "ruko", "ek minute", "wait": hold on; the open question stays open. */
  | 'PAUSE'
  /** "haan bolo", "continue", "aage": carry on with what was open. */
  | 'CONTINUE'
  /** "kaise hua", "explain", "samjhao": explain the last answer (how a total or balance was worked out). */
  | 'EXPLAIN'
  /** "pichla bill dikhao", "show last bill": read out the last saved bill. */
  | 'SHOW_LAST_BILL'
  /** "Ramesh ko 80 wapas diye": money handed back to a customer who has an advance. Asks first. */
  | 'RECORD_REFUND'
  /** A request BillFlow does not do ("gaana sunao", "Ramesh ko 500 bhej do"): said plainly, never read as a product. */
  | 'UNSUPPORTED'
  /** "doodh ka rate kya hai", "price of rice", "how much is sugar": the rate is read out. Changes nothing. */
  | 'PRICE_QUERY'
  /** "who owes me the most", "sabse zyada kya bika", "stock of rice", "low stock": read from the books. Changes nothing. */
  | 'INSIGHT'
  /** "customers dikhao", "settings kholo": open a screen. Changes nothing. */
  | 'NAVIGATE'
  /** "Telugu mein baat karo", "switch to Hindi": change the speaking language. */
  | 'SET_LANGUAGE'
  /** "receipt bhejo", "bill WhatsApp karo": open the last saved bill's receipt to share or print. */
  | 'SHOW_RECEIPT'
  /** "mic band karo", "stop listening": end hands-free listening. */
  | 'STOP_LISTENING'
  | 'UNKNOWN';

export type ReportMetric = 'sales' | 'cash' | 'upi' | 'credit' | 'repayments' | 'outstanding' | 'bills';
export type ReportPeriod = 'today' | 'yesterday' | 'week' | 'month';
export type PaidMethod = 'cash' | 'upi';

export type PriceKind = 'total' | 'rate';

export interface ProductMatch {
  productId: string | null;
  /** 0..1 similarity of the best candidate. */
  score: number;
  /** Close runner-up product ids when the match is ambiguous. */
  alternatives: string[];
  /**
   * Content words that were said but are not part of the matched name
   * ("ketchup" in "tomato ketchup", "cake" in "white flour for cake"). The
   * match may be the wrong product, so it is asked about, never just added.
   */
  extra?: string[];
  /** Ask about a weak phonetic match before putting it on the bill. */
  confirmName?: boolean;
}

export interface ParsedItem {
  raw: string;
  name: string;
  match: ProductMatch;
  qtyMilli: number | null;
  unit: Unit | null;
  pricePaise: number | null;
  priceKind: PriceKind | null;
  /** A line already worked out by a follow-up answer ("kitne?" → "3"): placed as is. */
  preset?: Omit<BillItem, 'id'>;
  /** Size or colour said with the item ("shirt XL", "jeans 32 size", "neeli saree"). */
  variant?: string;
}

export interface CustomerRef {
  /** Name as heard. */
  name: string;
  customerId: string | null;
  score: number;
  /** When no customer matched well enough: the closest one, to ask "Do you mean …?". */
  suggestedId?: string;
  /** Two or more customers match equally well ("Ramesh" with Ramesh Kumar and Ramesh Gupta): ask which. */
  candidates?: string[];
}

/** A product being added by voice, before it is confirmed. */
export interface ProductDraft {
  name: string;
  unit: Unit | null;
  sellPaise: number | null;
  costPaise: number | null;
  /** Opening stock in milli-units of `unit`. */
  stockMilli: number | null;
}

/** Something the assistant will remember once the action it belongs to is confirmed. */
export type LearnRequest =
  | { kind: 'product_name'; phrase: string; targetId: string }
  | { kind: 'customer_nickname'; phrase: string; targetId: string }
  | { kind: 'preferred_unit'; phrase: string; targetId: string; unit: Unit };

export type CommandSource = 'voice' | 'text' | 'demo' | 'manual';

export interface VoiceCommand {
  intent: Intent;
  /** NAVIGATE: the screen to open. */
  screen?: import('../voice/languages/navigation').Screen;
  /** SET_LANGUAGE: the language to switch to. */
  switchLang?: Lang;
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
  /** For CREATE_PRODUCT: what was said about the new product. */
  newProduct?: ProductDraft;
  /** The shopkeeper said to remember this ("hamesha", "yaad rakho", "always"). */
  remember?: boolean;
  /** "wahi", "same", "last wala": the target is the bill's last line, not a named product. */
  ref?: 'last';
  /** "ek aur" adds to the line's quantity; "ek kilo kam" takes away from it. */
  qtyChange?: 'add' | 'sub';
  /** "nahi, chawal teen kilo": the correction word came before the product (a correction of it, not "don't want it"). */
  correctionFirst?: boolean;
  /** "wo nahi chahiye": the thing just said is refused; with a question open, that question. */
  refusal?: boolean;
  /** A pronoun ("unke", "her") stood for the customer: the one just talked about may be meant. */
  byPronoun?: boolean;
  /** SAVE_SPLIT_BILL: how the amount said (amountPaise) was paid now. */
  paidMethod?: PaidMethod;
  /** SAVE_SPLIT_BILL: where the rest of the bill goes. */
  restMethod?: PaymentMethod;
  /** SAVE_SPLIT_BILL: the bill total the shopkeeper said ("bill 305"), checked against the real total. */
  statedTotalPaise?: number;
  /** SAVE_SPLIT_BILL: "aadha cash, aadha udhaar": half the bill is paid now. */
  paidHalf?: boolean;
  /** REPORT_QUERY */
  metric?: ReportMetric;
  period?: ReportPeriod;
  /** A minus sign or "minus" was said with the amount: never used as a positive amount. */
  negativeAmount?: boolean;
  /** UNSUPPORTED: what kind of request it was, for a fitting reply. */
  unsupported?: 'send_money' | 'entertainment' | 'delete_all' | 'other';
  /** INSIGHT: which figure was asked for. `stock` uses `target` for the product. */
  insight?: InsightKind;
  /** "bill dikhao", "kya kya liya": read the lines back, not just the total. */
  listItems?: boolean;
}

export type InsightKind = 'top_debtors' | 'top_products' | 'stock' | 'low_stock';

export type PendingAction =
  | { kind: 'need_rate'; item: Omit<BillItem, 'ratePaise' | 'totalPaise' | 'id'>; queue: ParsedItem[]; /** "50 ka dhaniya" with no known rate: once the rate is said, the quantity is this amount's worth. */ amountPaise?: number }
  /** "15 ka biscuit" at ₹10 a packet: the amount does not buy a whole number of packets, so ask how many. */
  | { kind: 'need_qty'; item: Omit<BillItem, 'totalPaise' | 'id' | 'qtyMilli'>; amountPaise: number; queue: ParsedItem[] }
  /** Items are done ("bas"): the total was read back; a yes saves it as cash, "UPI" as UPI, "udhaar" puts it on an account. */
  | { kind: 'confirm_save'; draftId: string; fingerprint: string; totalPaise: number }
  /** Money handed back to a customer with an advance. */
  | { kind: 'confirm_refund'; customerId: string; amountPaise: number; method: PaidMethod }
  | { kind: 'choose_product'; options: string[]; parsed: ParsedItem; queue: ParsedItem[]; learnable?: boolean; /** Asked because words were left over, not because names tie. */ doubt?: boolean }
  | { kind: 'price_kind'; parsed: ParsedItem; queue: ParsedItem[] }
  | { kind: 'confirm_credit'; draftId: string; customerId: string; totalPaise: number; fingerprint: string; learn?: LearnRequest[] }
  | { kind: 'create_customer'; name: string; phone: string | null; then: 'credit' | 'none'; split?: { paidPaise: number; paidMethod: PaidMethod } }
  /** "Naya customer banao" with no name: the next answer is the new customer's name. */
  | { kind: 'need_customer_name'; phone: string | null }
  | { kind: 'confirm_split'; draftId: string; fingerprint: string; customerId: string | null; paidPaise: number; paidMethod: PaidMethod; restMethod: PaymentMethod; totalPaise: number; learn?: LearnRequest[] }
  | { kind: 'choose_customer'; options: string[]; command: VoiceCommand }
  | { kind: 'confirm_payment'; customerId: string; amountPaise: number; requestedPaise: number; duplicate: boolean; learn?: LearnRequest[]; method?: PaidMethod }
  | { kind: 'confirm_uncertain'; itemIds: string[]; learn?: LearnRequest[]; /** Asked because the line is unusually large ("150 litre tel"), not because it was hard to hear. */ large?: boolean }
  | { kind: 'confirm_customer'; heard: string; customerId: string; command: VoiceCommand; learnable: boolean }
  | { kind: 'confirm_learn'; learn: LearnRequest[] }
  /** "chawal ka rate 70 kar do" with no chawal on the bill: change the saved rate, once confirmed. */
  | { kind: 'confirm_rate'; productId: string; ratePaise: number }
  | { kind: 'create_product'; draft: ProductDraft; awaiting: 'name' | 'price' | 'unit' | 'confirm' }
  | { kind: 'confirm_reverse'; target: { type: 'bill' | 'payment'; id: string }; reason?: string };

export interface ConversationContext {
  pending: PendingAction | null;
  /** Last customer mentioned; lets "unko yaad dilao" style follow-ups work. */
  lastCustomerId: string | null;
  /** The bill line last added or changed: "nahi, 3 kilo" corrects this one, not simply the bottom line. */
  lastItemId?: string;
  /** The last reply said, for "dobara bolo" (repeat). Set by the store after each turn. */
  lastReply?: string;
  /** How the last answer was worked out, for "kaise?" (explain). */
  lastExplain?: string;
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
  /** A bill was just saved: the UI can show its receipt. */
  receiptBillId?: string;
  /** SHOW_RECEIPT: open this bill's receipt sheet. */
  openReceipt?: string;
  /** STOP_LISTENING: end hands-free listening after this reply. */
  stopListening?: boolean;
  /** Internal: a repeat or explanation, so the reply remembered for "dobara bolo" stays the earlier one. */
  keepReply?: boolean;
}
