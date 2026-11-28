import type { Lang, Unit } from '../../types';

/** Keyword groups used for intent detection. Phrases may be Latin or native script. */
export type KeywordGroup =
  | 'confirm'
  | 'cancel'
  | 'undo'
  | 'clear'
  | 'summary'
  | 'reminder'
  | 'balance'
  | 'payment'
  | 'credit'
  | 'cash'
  | 'createCustomer'
  | 'removeDiscount'
  | 'discount'
  | 'remove'
  | 'update'
  | 'rateWord'
  | 'totalWord'
  | 'addMore'
  | 'separator'
  | 'help'
  | 'filler';

export interface Messages {
  itemsAdded(count: number, total: string): string;
  itemAdded(name: string, qty: string, unit: string, line: string): string;
  totalIs(total: string): string;
  needRate(name: string): string;
  chooseProduct(a: string, b: string): string;
  priceKind(price: string, unit: string): string;
  uncertain(names: string): string;
  itemRemoved(name: string, total: string): string;
  itemNotInBill(name: string): string;
  qtyUpdated(name: string, qty: string, unit: string, total: string): string;
  rateUpdated(name: string, rate: string, total: string): string;
  discountApplied(amount: string, total: string): string;
  discountRemoved(total: string): string;
  discountTooHigh(subtotal: string): string;
  billCleared: string;
  billEmpty: string;
  whichCustomer: string;
  confirmCredit(name: string, prev: string, bill: string, next: string): string;
  creditSaved(name: string, amount: string, balance: string): string;
  cashSaved(total: string): string;
  alreadySaved: string;
  balance(name: string, amount: string): string;
  noBalance(name: string): string;
  confirmPayment(name: string, amount: string, next: string): string;
  duplicatePayment(name: string, amount: string): string;
  overpayment(name: string, balance: string): string;
  paymentSaved(name: string, amount: string, balance: string): string;
  needAmount: string;
  customerNotFound(name: string): string;
  customerCreated(name: string): string;
  customerExists(name: string): string;
  summary(sales: string, bills: number, cash: string): string;
  reminderReady(name: string): string;
  undone(total: string): string;
  nothingToUndo: string;
  confirmReverse(label: string): string;
  reversed: string;
  cancelled: string;
  nothingToConfirm: string;
  unknown: string;
  noSpeech: string;
  invalid: string;
  uncertainConfirmed: string;
  /** What the assistant can do, with example phrases. */
  help: string;
}

export interface UiStrings {
  tapAndSpeak: string;
  listening: string;
  greeting: Record<'morning' | 'afternoon' | 'evening', string>;
}

export interface LanguagePack {
  code: Lang;
  /** English name of the language. */
  label: string;
  /** Name of the language in its own script. */
  nativeLabel: string;
  /** BCP-47 locale for SpeechRecognition and SpeechSynthesis. */
  speechLocale: string;
  /** Single-word numbers. Multi-word compounds are built by the number parser. */
  numbers: Record<string, number>;
  /** Words that multiply what came before them (hundred, thousand). */
  multipliers: Record<string, number>;
  /** Standalone fractional quantities (aadha = 0.5, dedh = 1.5). */
  fractions: Record<string, number>;
  /** Prefixes that adjust the following number (saadhe = +0.5, paune = −0.25). */
  numberPrefixes: Record<string, number>;
  /** Number words that double as ordinary words and only count before a quantity. */
  ambiguousNumbers: string[];
  units: Record<string, Unit>;
  currency: string[];
  /** Words that mark "per unit" pricing (per, prati, har). */
  perWords: string[];
  keywords: Record<KeywordGroup, string[]>;
  /** Words for units when speaking back. */
  unitNames: Record<Unit, string>;
  /** Count words used in "Chaar items added". Index = count. */
  countWords?: string[];
  messages: Messages;
  reminder(name: string, amount: string, shop: string): string;
  ui: UiStrings;
}
