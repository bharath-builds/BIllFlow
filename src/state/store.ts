import { useSyncExternalStore } from 'react';
import { businessOf } from '../domain/business';
import { addItem, BillingError, removeItem, setDiscount, updateQty, updateRate } from '../domain/billing';
import { createCustomer, LedgerError, loadBillForEdit, moveBillToCustomer, updateCustomerNote, updateCustomerPhone, balanceOf } from '../domain/ledger';
import { buildReminder, normalizePhone } from '../domain/reminders';
import { archiveProduct, CatalogError, createProduct, updateProduct, type ProductInput } from '../domain/catalog';
import { assist } from '../assistant/assist';
import { llmProvider, resetVoiceDefaults, semanticIndex, setAiHealth } from '../assistant/device';
import { OllamaProvider } from '../assistant/llm';
import { createEmptyData, createSeedData } from '../data/seed';
import { editLearned, forgetLearned, learn, LearningError } from '../domain/learning';
import { clearData, getActiveScope, hasSavedData, keyFor, loadData, saveData, setActiveScope, type Scope } from '../storage/persistence';
import type { AppData, CommandResult, LearnRequest, Unit, CommandSource, ConversationContext, Intent, Lang, PaidMethod, PaymentMethod, PriceKind, ReminderDraft, ShopSettings, VoiceCommand } from '../types';
import { getCurrencyMeta } from '../utils/money';
import { recordCommand } from './metrics';
import { emptyContext, executeCommand, requestReversal, runText, structured, withDraft, type ExecOutput } from './executor';
import { navigate } from './router';
import { turns } from './turns';
import { turnMessages } from '../voice/languages/turns';

export type VoiceStatus = 'idle' | 'listening' | 'transcribing' | 'processing' | 'clarify' | 'speaking' | 'success' | 'error';

export interface Exchange {
  id: number;
  /** What the shopkeeper said or typed. Empty for button-driven actions. */
  heard: string;
  source: CommandSource;
  result: CommandResult;
  at: number;
  /** How this turn was understood: BillFlow's own parser, the local AI (checked before use), or the parser after the AI failed. */
  via?: 'parser' | 'llm' | 'basic';
  /** How long understanding and acting took, in ms. */
  ms?: number;
}

export interface Toast {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export interface UiState {
  /** Which shop's books are open: the demo shop or a real shop id. */
  scope: Scope;
  data: AppData;
  ctx: ConversationContext;
  storageStatus: 'loaded' | 'seeded' | 'recovered';
  exchanges: Exchange[];
  assistantOpen: boolean;
  /** Focus the text box when the assistant opens (keyboard entry). */
  assistantTyping: boolean;
  reminder: ReminderDraft | null;
  highlight: string[];
  toast: Toast | null;
  voice: { status: VoiceStatus; interim: string; error: string | null };
  demoProgress: number[];
  /** The bill saved most recently in this session (shown as "Bill saved — receipt"). */
  lastReceipt: string | null;
  /** Bill whose receipt is open. */
  receiptOpen: string | null;
}

type Listener = () => void;

function initialScope(): Scope {
  const s = getActiveScope();
  return s !== 'demo' && !hasSavedData(s) ? 'demo' : s;
}
const startScope = initialScope();
const loaded = loadData(undefined, Date.now(), keyFor(startScope));
let state: UiState = {
  scope: startScope,
  data: loaded.data,
  ctx: emptyContext(),
  storageStatus: loaded.status,
  exchanges: [],
  assistantOpen: false,
  assistantTyping: false,
  reminder: null,
  highlight: [],
  toast: null,
  voice: { status: 'idle', interim: '', error: null },
  demoProgress: [],
  lastReceipt: null,
  receiptOpen: null,
};
const listeners = new Set<Listener>();
let seq = 0;

export function getState(): UiState {
  return state;
}

/**
 * Change the UI state. New books are written to this device first; if that write fails the
 * change is rolled back (the screen keeps showing what is actually stored) and the shopkeeper is
 * told. Returns false when a data change could not be saved.
 */
function set(patch: Partial<UiState>): boolean {
  const prevData = state.data;
  state = { ...state, ...patch };
  let ok = true;
  if (patch.data && patch.data !== prevData) {
    ok = saveData(state.data, undefined, keyFor(state.scope));
    if (!ok) {
      // Never fail silently and never show a bill as saved when it is not.
      state = { ...state, data: prevData, toast: { id: ++seq, message: 'Not saved: this phone could not store the change (storage full or blocked). Nothing changed. Free up space or back up, then try again.', tone: 'error' } };
    }
  }
  listeners.forEach((l) => l());
  return ok;
}

/**
 * Open another shop's books on this device. With `data`, those books are saved
 * as that shop's copy (new shop or cloud restore); otherwise they are loaded.
 */
export function switchScope(scope: Scope, data?: AppData) {
  const next = data ?? loadData(undefined, Date.now(), keyFor(scope)).data;
  setActiveScope(scope);
  state = { ...state, scope };
  set({ data: next, ctx: emptyContext(), exchanges: [], highlight: [], reminder: null, demoProgress: [], lastReceipt: null, receiptOpen: null });
}

export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(selector: (s: UiState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

// ------------------------------------------------------------------ helpers

export function toast(message: string, tone: Toast['tone'] = 'info') {
  set({ toast: { id: ++seq, message, tone } });
}

export function setVoice(patch: Partial<UiState['voice']>) {
  set({ voice: { ...state.voice, ...patch } });
}

/** Apply an executor result to the UI: data, conversation, history and navigation. */
function apply(out: ExecOutput, heard: string, source: CommandSource, trace: { via?: Exchange['via']; ms?: number } = {}): CommandResult {
  recordCommand(state.scope, state.data, out, source);
  const exchange: Exchange = { id: ++seq, heard, source, result: out.result, at: Date.now(), ...trace };
  const patch: Partial<UiState> = {
    data: out.data,
    ctx: out.ctx,
    exchanges: [...state.exchanges, exchange].slice(-20),
    highlight: out.result.touchedItemIds ?? state.highlight,
    ...(out.result.receiptBillId ? { lastReceipt: out.result.receiptBillId } : {}),
    ...(out.result.openReceipt ? { receiptOpen: out.result.openReceipt, assistantOpen: false } : {}),
  };
  // Questions and confirmations must be visible, wherever they came from.
  if (out.ctx.pending || out.result.tone === 'question') patch.assistantOpen = true;
  if (out.result.reminder) {
    // The reminder review sheet takes over from the assistant.
    patch.reminder = out.result.reminder;
    patch.assistantOpen = false;
  }
  const prevCtx = state.ctx;
  const prevReceipt = state.lastReceipt;
  if (!set(patch)) {
    // Rolled back: the reply says so (and is spoken), and the open question stays as it was, so "haan" can be said again.
    const result: CommandResult = { ...out.result, tone: 'error', message: turnMessages(state.data.settings.lang).saveFailed, mutated: false };
    delete result.receiptBillId;
    set({ ctx: prevCtx, exchanges: [...state.exchanges.slice(0, -1), { ...exchange, result }], lastReceipt: prevReceipt, assistantOpen: true });
    return result;
  }
  const nav = out.result.navigate;
  if (nav && source !== 'manual') navigate(nav);
  return out.result;
}

// ------------------------------------------------------------------ commands

/** Parse and run free text — the same path for speech, typing and demo chips. */
export function submitText(text: string, source: CommandSource, confidence?: number): CommandResult | null {
  const clean = text.trim();
  if (!clean) return null;
  const t0 = performance.now();
  const out = runText({ data: state.data, ctx: state.ctx }, clean, { source, confidence });
  return apply(out, clean, source, { via: 'parser', ms: Math.round(performance.now() - t0) });
}

/**
 * The recogniser's best guess, unless the app cannot understand it and one of
 * its other guesses it can: then that one. Only a dry run; nothing changes.
 */
export function bestHeard(text: string, alternatives: string[] = []): string {
  const understood = (t: string) => runText({ data: state.data, ctx: state.ctx }, t, { source: 'voice' }).result.intent !== 'UNKNOWN';
  if (!alternatives.length || understood(text)) return text;
  return alternatives.find((a) => a.trim() && understood(a)) ?? text;
}

/**
 * Same as submitText, but when the parser does not understand and local AI is
 * on, the local model gets one try (see assistant/assist.ts). Falls back to the
 * parser's answer when the model is off, slow or proposes something invalid.
 */
export async function submitTextAssisted(text: string, source: CommandSource, confidence?: number): Promise<CommandResult | null | undefined> {
  const clean = text.trim();
  if (!clean) return null;
  const turn = turns.begin();
  const llm = llmProvider();
  if (!llm) return submitText(clean, source, confidence);
  const t0 = performance.now();
  const before = { data: state.data, ctx: state.ctx };
  const history = state.exchanges.slice(-6).map((e) => ({ heard: e.heard, reply: e.result.message }));
  const out = await assist(before, clean, { llm, source, confidence, history, signal: turn.signal, semantic: semanticIndex() });
  // A newer turn started while the model was thinking. Nothing was applied
  // (assist only proposes; apply() commits), so dropping this is safe.
  // `undefined` tells the caller to say nothing: the newer turn owns the voice.
  if (!turns.isCurrent(turn.id)) return undefined;
  // Local AI only: the hosted one keeps its own pause after a failure (cloud/ai.ts).
  if (llm instanceof OllamaProvider) {
    if (out.via === 'basic') setAiHealth('down');
    else if (out.via === 'llm') setAiHealth('ok');
  }
  // The books changed while the model was thinking (a tap elsewhere): answer from the parser on the new state.
  if (state.data !== before.data || state.ctx !== before.ctx) return submitText(clean, source, confidence);
  return apply(out, clean, source, { via: out.via, ms: Math.round(performance.now() - t0) });
}

export function runCommand(intent: Intent, extra: Partial<VoiceCommand> = {}, heard = ''): CommandResult {
  const out = executeCommand({ data: state.data, ctx: state.ctx }, structured(intent, extra));
  return apply(out, heard, 'manual');
}

export const confirmPending = () => runCommand('CONFIRM');
export const cancelPending = () => runCommand('CANCEL');
export const chooseOption = (index: number) => runCommand('CHOOSE', { index });
export const choosePriceKind = (priceKind: PriceKind) => runCommand('CHOOSE', { priceKind });
export const answerRate = (amountPaise: number) => runCommand('CHOOSE', { amountPaise, priceKind: 'rate' });
/** "₹25 mein kitne?": a whole count, the same path as saying the number. */
export const answerQty = (count: number) => runCommand('UNKNOWN', { amountPaise: count * 100 });
/** The finish-bill question, answered with a tap: cash ("haan") or UPI. */
export const saveAsUpi = () => runCommand('SAVE_UPI_BILL');
/** The new customer's name, typed into the question panel: the same path as saying "naya customer Suresh". */
export const answerCustomerName = (name: string) => runCommand('CREATE_CUSTOMER', { customer: { name, customerId: null, score: 0 } });

export function requestCredit(customerId: string) {
  const c = state.data.customers.find((x) => x.id === customerId);
  if (!c) return;
  runCommand('SAVE_CREDIT_BILL', { customer: { name: c.name, customerId: c.id, score: 1 } });
}

export function requestPayment(customerId: string, amountPaise: number, method: PaidMethod = 'cash') {
  const c = state.data.customers.find((x) => x.id === customerId);
  if (!c) return;
  runCommand('RECORD_PAYMENT', { customer: { name: c.name, customerId: c.id, score: 1 }, amountPaise, paidMethod: method });
}

/** Give back part or all of a customer's advance (asks first, like a payment). */
export function requestRefund(customerId: string, amountPaise: number, method: PaidMethod = 'cash') {
  const c = state.data.customers.find((x) => x.id === customerId);
  if (!c) return;
  runCommand('RECORD_REFUND', { customer: { name: c.name, customerId: c.id, score: 1 }, amountPaise, paidMethod: method });
}

/** Split payment from the bill screen: part paid now (cash or UPI), the rest on a customer's udhaar or by the other mode. */
export function requestSplit(paidPaise: number, paidMethod: PaidMethod, restMethod: PaymentMethod, customerId: string | null) {
  const c = customerId ? state.data.customers.find((x) => x.id === customerId) : undefined;
  return runCommand('SAVE_SPLIT_BILL', {
    amountPaise: paidPaise,
    paidMethod,
    restMethod,
    ...(c ? { customer: { name: c.name, customerId: c.id, score: 1 } } : {}),
  });
}

/** The udhaar went on the wrong customer's account: reverse it and post it to the right one. */
export function moveBill(billId: string, customerId: string): boolean {
  try {
    const r = moveBillToCustomer(state.data, billId, customerId, Date.now());
    if (!set({ data: r.data })) return false;
    const name = state.data.customers.find((c) => c.id === customerId)?.name ?? '';
    toast(`Moved to ${name} as bill #${r.bill.number}. The old bill is kept as reversed.`, 'success');
    return true;
  } catch (e) {
    if (e instanceof LedgerError) {
      const msg: Record<string, string> = { SAME_CUSTOMER: 'That is already the customer on this bill.', NOT_CREDIT_BILL: 'Only an udhaar bill can be moved to another customer.', ALREADY_REVERSED: 'This bill was already reversed.' };
      toast(msg[e.code] ?? 'Could not move this bill.', 'error');
      return false;
    }
    throw e;
  }
}

export function saveCustomerNote(customerId: string, note: string) {
  set({ data: updateCustomerNote(state.data, customerId, note || null) });
}

export function saveCashBill() {
  return runCommand('SAVE_CASH_BILL');
}

export function saveUpiBill() {
  return runCommand('SAVE_UPI_BILL');
}

export const openReceipt = (billId: string) => set({ receiptOpen: billId });
export const closeReceipt = () => set({ receiptOpen: null });

export function undoDraft() {
  return runCommand('UNDO');
}

export function startEditBill(billId: string): boolean {
  try {
    const next = loadBillForEdit(state.data, billId, Date.now());
    const old = state.data.bills.find((b) => b.id === billId);
    if (!set({ data: next, ctx: emptyContext(), highlight: [] })) return false;
    navigate('billing');
    if (old) toast(`Editing Bill #${old.number}. Saving will void #${old.number} and issue a replacement.`, 'info');
    return true;
  } catch {
    toast('Only active bills can be edited.', 'error');
    return false;
  }
}

export function cancelEditBill() {
  if (!state.data.draft.editingBillId) return;
  const { editingBillId: _drop, ...rest } = state.data.draft;
  void _drop;
  set({ data: { ...state.data, draft: rest } });
}

export function reverseTransaction(type: 'bill' | 'payment', id: string, reason?: string) {
  const out = requestReversal({ data: state.data, ctx: state.ctx }, type, id);
  if (reason && out.ctx.pending?.kind === 'confirm_reverse') out.ctx = { ...out.ctx, pending: { ...out.ctx.pending, reason } };
  apply(out, '', 'manual');
}

// -------------------------------------------------------------- manual draft

function draftEdit(fn: (d: AppData['draft']) => AppData['draft'], touched?: string): boolean {
  try {
    const next = fn(state.data.draft);
    set({ data: withDraft(state.data, next), highlight: touched ? [touched] : state.highlight });
    return true;
  } catch (e) {
    if (e instanceof BillingError) {
      const msg: Record<string, string> = {
        INVALID_QTY: 'Quantity must be more than zero.',
        INVALID_RATE: 'Rate must be zero or more.',
        INVALID_DISCOUNT: 'Discount must be zero or more.',
        DISCOUNT_EXCEEDS_SUBTOTAL: 'Discount cannot be more than the subtotal.',
        TOO_MANY_ITEMS: 'A bill can hold up to 100 items.',
      };
      toast(msg[e.code] ?? 'That change is not valid.', 'error');
      return false;
    }
    throw e;
  }
}

export function addProductManual(productId: string, qtyMilli: number, ratePaise: number) {
  const p = state.data.products.find((x) => x.id === productId);
  if (!p) return false;
  let id = '';
  const ok = draftEdit((d) => {
    const r = addItem(d, { productId, name: p.name, qtyMilli, unit: p.unit, ratePaise, ...(p.taxRateBp ? { taxRateBp: p.taxRateBp } : {}) });
    id = r.item.id;
    return r.draft;
  });
  if (ok) set({ highlight: [id] });
  return ok;
}

export const setItemQty = (itemId: string, qtyMilli: number) => draftEdit((d) => updateQty(d, itemId, qtyMilli), itemId);
export const setItemRate = (itemId: string, ratePaise: number) => draftEdit((d) => updateRate(d, itemId, ratePaise), itemId);
export const removeDraftItem = (itemId: string) => draftEdit((d) => removeItem(d, itemId));
export const setDraftDiscount = (paise: number) => draftEdit((d) => setDiscount(d, paise));
export const clearDraft = () => runCommand('CLEAR_BILL');

// ---------------------------------------------------------------- customers

export function addCustomer(name: string, phoneInput: string, note?: string): string | null {
  const region = state.data.settings.diasporaRegion ?? getCurrencyMeta(state.data.settings.currency).region;
  const phone = phoneInput.trim() ? normalizePhone(phoneInput, region) : null;
  if (phoneInput.trim() && !phone) {
    toast(region === 'IN' ? 'Enter a valid 10-digit Indian mobile number.' : 'Enter a valid phone number with country code.', 'error');
    return null;
  }
  try {
    const r = createCustomer(state.data, name, phone, Date.now(), note);
    if (!set({ data: r.data })) return null;
    toast(`${r.customer.name} added.`, 'success');
    return r.customer.id;
  } catch (e) {
    if (e instanceof LedgerError) toast(e.code === 'DUPLICATE_CUSTOMER' ? 'A customer with this name already exists. Add a surname or area to tell them apart.' : 'Enter a name of 2–40 letters.', 'error');
    return null;
  }
}

export function savePhone(customerId: string, phoneInput: string): boolean {
  const region = state.data.settings.diasporaRegion ?? getCurrencyMeta(state.data.settings.currency).region;
  const phone = phoneInput.trim() ? normalizePhone(phoneInput, region) : null;
  if (phoneInput.trim() && !phone) {
    toast(region === 'IN' ? 'Enter a valid 10-digit Indian mobile number.' : 'Enter a valid phone number with country code.', 'error');
    return false;
  }
  set({ data: updateCustomerPhone(state.data, customerId, phone) });
  return true;
}

export function openReminder(customerId: string) {
  const c = state.data.customers.find((x) => x.id === customerId);
  if (!c) return;
  const bal = balanceOf(state.data.ledger, customerId);
  set({ reminder: { customerId, message: buildReminder(state.data.settings.lang, c.name, bal, state.data.settings.shopName, state.data.settings.upiId, state.data.settings.currency) } });
}

export const closeReminder = () => set({ reminder: null });

// ----------------------------------------------------------------- products

function catalogMessage(e: unknown): string {
  if (!(e instanceof CatalogError)) throw e;
  switch (e.code) {
    case 'INVALID_NAME':
      return 'Enter a product name of 2–60 letters.';
    case 'INVALID_RATE':
      return 'Price must be zero or more (up to ₹1,00,000).';
    case 'INVALID_UNIT':
      return 'Choose a unit.';
    case 'DUPLICATE_PRODUCT':
      return `“${e.detail}” already uses that name. Use a different name.`;
    default:
      return 'That product was not found.';
  }
}

/** Replace the shop's books with the result of a catalogue import (built from the current data). */
export function setImportedData(data: AppData) {
  set({ data });
}

/** Returns an error message, or null when saved. */
export function saveNewProduct(input: ProductInput): string | null {
  try {
    const r = createProduct(state.data, input, Date.now());
    if (!set({ data: r.data })) return 'Not saved: storage is full or blocked.';
    toast(`${r.product.name} added.`, 'success');
    return null;
  } catch (e) {
    return catalogMessage(e);
  }
}

export function saveProduct(id: string, input: ProductInput): string | null {
  try {
    if (!set({ data: updateProduct(state.data, id, input, Date.now()) })) return 'Not saved: storage is full or blocked.';
    toast('Product saved.', 'success');
    return null;
  } catch (e) {
    return catalogMessage(e);
  }
}

export function removeProduct(id: string): string | null {
  try {
    const name = state.data.products.find((p) => p.id === id)?.name ?? 'Product';
    if (!set({ data: archiveProduct(state.data, id, Date.now()) })) return 'Not saved: storage is full or blocked.';
    toast(`${name} removed from your products.`, 'success');
    return null;
  } catch (e) {
    return catalogMessage(e);
  }
}

// ------------------------------------------------------------ what it knows

function learningMessage(e: unknown): string {
  if (!(e instanceof LearningError)) throw e;
  switch (e.code) {
    case 'INVALID_PHRASE':
      return 'Enter 2–40 letters.';
    case 'INVALID_UNIT':
      return 'Choose a unit.';
    case 'TAKEN':
      return `“${e.detail}” already answers to that name. Use different words.`;
    default:
      return 'That was not found.';
  }
}

/** Teach a name, nickname or unit by hand (Settings). Returns an error message, or null when saved. */
export function teach(req: LearnRequest): string | null {
  try {
    const r = learn(state.data, req, Date.now(), 'manual');
    if (r.known) return 'The assistant already knows that.';
    if (!set({ data: r.data })) return 'Not saved: storage is full or blocked.';
    toast('Saved. The assistant will use it from now on.', 'success');
    return null;
  } catch (e) {
    return learningMessage(e);
  }
}

export function editLearnedItem(id: string, patch: { phrase?: string; unit?: Unit }): string | null {
  try {
    if (!set({ data: editLearned(state.data, id, patch, Date.now()) })) return 'Not saved: storage is full or blocked.';
    toast('Saved.', 'success');
    return null;
  } catch (e) {
    return learningMessage(e);
  }
}

export function forgetLearnedItem(id: string): string | null {
  try {
    if (!set({ data: forgetLearned(state.data, id, Date.now()) })) return 'Not saved: storage is full or blocked.';
    toast('Forgotten. It will not be matched again.', 'success');
    return null;
  } catch (e) {
    return learningMessage(e);
  }
}

// ------------------------------------------------------------------ settings

export function updateSettings(patch: Partial<ShopSettings>) {
  set({ data: { ...state.data, settings: { ...state.data.settings, ...patch } } });
}

export function setLanguage(lang: Lang) {
  updateSettings({ lang });
}

/** Replace this shop's books with a backup file's (Settings → Restore). The shop name and language here are kept. */
export function restoreBackup(data: AppData) {
  const keep = state.data.settings;
  set({
    data: { ...data, settings: { ...data.settings, shopName: keep.shopName, lang: keep.lang, onboarded: true, demoMode: keep.demoMode } },
    ctx: emptyContext(),
    exchanges: [],
    highlight: [],
    reminder: null,
    lastReceipt: null,
    receiptOpen: null,
  });
  toast(`Backup restored: ${data.bills.length} bills, ${data.customers.length} customers.`, 'success');
}

/** Empty the demo shop: no bills, payments, customers or products. Try Demo on the landing page sets it up again. */
export function resetDemoData() {
  // Only the demo shop can be reset; a real shop's books are never wiped from here.
  if (state.scope !== 'demo') return;
  const keep = state.data.settings;
  clearData();
  const empty = createEmptyData(Date.now(), keep);
  set({
    data: { ...empty, settings: { ...keep, onboarded: true, demoMode: true } },
    ctx: emptyContext(),
    exchanges: [],
    highlight: [],
    reminder: null,
    demoProgress: [],
    lastReceipt: null,
    receiptOpen: null,
  });
  toast('Demo shop emptied. Try Demo on the welcome page sets it up again.', 'success');
}

/**
 * Try Demo, shop step: open the demo shop with the (prefilled) profile and empty books.
 * Products and regular customers are added on the next step, like a real shop's catalogue.
 */
export function startDemoShop(settings: ShopSettings) {
  // Every demo starts with the default voices: the browser's voice for Hindi and English, OmniVoice for the rest.
  resetVoiceDefaults();
  settings = { ...settings, voiceURI: null };
  clearData(); // the demo key
  const empty = createEmptyData(Date.now(), settings);
  switchScope('demo', { ...empty, settings: { ...settings, onboarded: true, demoMode: true } });
}

/** Try Demo, last step: the sample catalogue and regular customers (with their old udhaar). No bills yet. */
export function fillDemoShop() {
  if (state.scope !== 'demo') return;
  // The sample shop for the kind of shop chosen on the setup screen (kirana, clothing, medical or other).
  const seed = createSeedData(Date.now(), businessOf(state.data.settings.category));
  set({
    data: { ...state.data, products: seed.products, customers: seed.customers, ledger: seed.ledger },
    ctx: emptyContext(),
    exchanges: [],
    highlight: [],
    reminder: null,
    demoProgress: [],
  });
}

// ----------------------------------------------------------------- assistant

export function openAssistant(typing = false) {
  set({ assistantOpen: true, assistantTyping: typing });
}

export function closeAssistant() {
  set({ assistantOpen: false, assistantTyping: false });
}

export function markDemoStep(index: number) {
  if (!state.demoProgress.includes(index)) set({ demoProgress: [...state.demoProgress, index] });
}
