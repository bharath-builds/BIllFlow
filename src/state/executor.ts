import {
  BillingError,
  findItemByProduct,
  markItemsCertain,
  percentDiscount,
  removeItem,
  setDiscount,
  totalsOf,
  updateQty,
  updateRate,
  addItem as addDraftItem,
  makeItem,
} from '../domain/billing';
import { activeProducts, productName } from '../domain/catalog';
import {
  balanceOf,
  commitCashBill,
  commitCreditBill,
  createCustomer,
  isLikelyDuplicatePayment,
  lastCommitted,
  LedgerError,
  recordPayment,
  reverseBill,
  reversePayment,
} from '../domain/ledger';
import { buildReminder } from '../domain/reminders';
import { todaySummary } from '../domain/reports';
import type {
  AppData,
  BillItem,
  CommandResult,
  CommandSource,
  ConversationContext,
  Customer,
  DraftBill,
  Intent,
  ParsedItem,
  PendingAction,
  Product,
  ResultTone,
  Unit,
  VoiceCommand,
} from '../types';
import { convertQty, formatINR, formatQty, rateFromTotal, spokenAmount } from '../utils/money';
import { getLexicon, getPack, type Messages } from '../voice/languages';
import { findPhrase, normalize } from '../voice/normalizer';
import { MATCH_CONFIDENT, matchProduct, parseChoiceIndex, parseCommand } from '../voice/parser';

export const MAX_DRAFT_HISTORY = 30;
export const LOW_CONFIDENCE = 0.6;
/** Most products offered in one "which one?" question. */
export const MAX_CHOICES = 4;

export interface ExecState {
  data: AppData;
  ctx: ConversationContext;
}

export interface ExecOutput extends ExecState {
  result: CommandResult;
}

export const emptyContext = (): ConversationContext => ({ pending: null, lastCustomerId: null });

/** Replace the draft and remember the previous one for draft-level undo. */
export function withDraft(data: AppData, draft: DraftBill): AppData {
  if (draft === data.draft) return data;
  return { ...data, draft, draftHistory: [...data.draftHistory, data.draft].slice(-MAX_DRAFT_HISTORY) };
}

class Exec {
  data: AppData;
  ctx: ConversationContext;
  readonly m: Messages;
  readonly now: number;

  constructor(state: ExecState, now: number) {
    this.data = state.data;
    this.ctx = state.ctx;
    this.m = getPack(state.data.settings.lang).messages;
    this.now = now;
  }

  get lang() {
    return this.data.settings.lang;
  }

  out(intent: Intent, tone: ResultTone, message: string, extra: Partial<CommandResult> = {}): ExecOutput {
    return { data: this.data, ctx: this.ctx, result: { intent, tone, message, mutated: false, ...extra } };
  }

  setPending(p: PendingAction | null) {
    this.ctx = { ...this.ctx, pending: p };
  }

  total(): string {
    return spokenAmount(totalsOf(this.data.draft).totalPaise);
  }

  product(id: string | null): Product | undefined {
    return id ? this.data.products.find((p) => p.id === id) : undefined;
  }

  itemName(item: Pick<BillItem, 'productId' | 'name'>): string {
    const p = this.product(item.productId);
    if (p) return productName(p, this.lang);
    return item.name ? item.name.charAt(0).toUpperCase() + item.name.slice(1) : '—';
  }

  unitName(u: Unit): string {
    return getPack(this.lang).unitNames[u];
  }

  customer(id: string): Customer | undefined {
    return this.data.customers.find((c) => c.id === id);
  }

  // ------------------------------------------------------------------ items

  /** Resolve a parsed item into a concrete bill line, or a follow-up question. */
  resolveItem(
    it: ParsedItem,
    uncertain: boolean,
  ):
    | { kind: 'ok'; item: Omit<BillItem, 'id'> }
    | { kind: 'need_rate'; partial: Omit<BillItem, 'ratePaise' | 'totalPaise' | 'id'> }
    | { kind: 'price_kind' } {
    const product = this.product(it.match.productId);
    const baseUnit: Unit = product?.unit ?? it.unit ?? 'piece';
    let qtyMilli = it.qtyMilli ?? 1000;
    let unit = baseUnit;
    if (it.unit && it.unit !== baseUnit) {
      const converted = convertQty(qtyMilli, it.unit, baseUnit);
      if (converted !== null) qtyMilli = converted;
      else unit = it.unit;
    }
    const common = { productId: product?.id ?? null, name: product?.name ?? it.name, qtyMilli, unit, ...(uncertain ? { uncertain: true } : {}) };
    if (it.pricePaise === null) {
      const remembered = product && product.unit === unit ? product.ratePaise : null;
      if (remembered === null || remembered === undefined) return { kind: 'need_rate', partial: common };
      return { kind: 'ok', item: { ...common, ratePaise: remembered, totalPaise: Math.round((qtyMilli * remembered) / 1000) } };
    }
    let kind = it.priceKind;
    if (kind === null) {
      // A trailing price is a line total, unless it equals the remembered unit
      // rate for a multi-unit quantity — then the speaker could mean either.
      const ambiguous = product?.ratePaise === it.pricePaise && qtyMilli !== 1000 && product?.unit === unit;
      if (ambiguous) return { kind: 'price_kind' };
      kind = 'total';
    }
    if (kind === 'rate') {
      return { kind: 'ok', item: { ...common, ratePaise: it.pricePaise, totalPaise: Math.round((qtyMilli * it.pricePaise) / 1000) } };
    }
    return { kind: 'ok', item: { ...common, ratePaise: rateFromTotal(it.pricePaise, qtyMilli), totalPaise: it.pricePaise } };
  }

  /** Put a resolved line on the draft. Mentioning a product already on the bill corrects that line. */
  placeItem(draft: DraftBill, line: Omit<BillItem, 'id'>): { draft: DraftBill; item: BillItem; replaced: boolean } {
    const existing = line.productId ? findItemByProduct(draft, line.productId) : undefined;
    if (existing) {
      const fresh = makeItem({ ...line, totalPaise: line.totalPaise });
      const item = { ...fresh, id: existing.id };
      return { draft: { ...draft, items: draft.items.map((i) => (i.id === existing.id ? item : i)) }, item, replaced: true };
    }
    const r = addDraftItem(draft, { ...line, totalPaise: line.totalPaise });
    return { ...r, replaced: false };
  }

  addItems(cmd: VoiceCommand, items: ParsedItem[]): ExecOutput {
    let draft = this.data.draft;
    const added: BillItem[] = [];
    let replaced = 0;
    let question: string | null = null;
    const lowConfidence = cmd.confidence !== undefined && cmd.confidence < LOW_CONFIDENCE;
    const queue = [...items];
    try {
      while (queue.length) {
        const it = queue.shift()!;
        if (it.match.productId && it.match.alternatives.length) {
          const options = [it.match.productId, ...it.match.alternatives].slice(0, MAX_CHOICES);
          this.setPending({ kind: 'choose_product', options, parsed: it, queue });
          question = this.chooseQuestion(options);
          break;
        }
        const uncertain = lowConfidence || (it.match.productId !== null && it.match.score < MATCH_CONFIDENT);
        const r = this.resolveItem(it, uncertain);
        if (r.kind === 'need_rate') {
          this.setPending({ kind: 'need_rate', item: r.partial, queue });
          question = this.m.needRate(this.itemName(r.partial));
          break;
        }
        if (r.kind === 'price_kind') {
          this.setPending({ kind: 'price_kind', parsed: it, queue });
          question = this.m.priceKind(spokenAmount(it.pricePaise!), this.unitName(this.product(it.match.productId)!.unit));
          break;
        }
        const placed = this.placeItem(draft, r.item);
        draft = placed.draft;
        added.push(placed.item);
        if (placed.replaced) replaced++;
      }
    } catch (e) {
      if (e instanceof BillingError) return this.out(cmd.intent, 'error', this.m.invalid);
      throw e;
    }
    this.data = withDraft(this.data, draft);
    const t = this.total();
    const parts: string[] = [];
    if (added.length === 1) {
      const a = added[0];
      if (replaced) parts.push(this.m.qtyUpdated(this.itemName(a), formatQty(a.qtyMilli), this.unitName(a.unit), t));
      else {
        parts.push(this.m.itemAdded(this.itemName(a), formatQty(a.qtyMilli), this.unitName(a.unit), spokenAmount(a.totalPaise)));
        if (totalsOf(draft).totalPaise !== a.totalPaise) parts.push(this.m.totalIs(t));
      }
    } else if (added.length > 1) {
      parts.push(this.m.itemsAdded(added.length, t));
    }
    const unsure = added.filter((a) => a.uncertain);
    if (question) parts.push(question);
    else if (unsure.length) {
      this.setPending({ kind: 'confirm_uncertain', itemIds: unsure.map((u) => u.id) });
      parts.push(this.m.uncertain(unsure.map((u) => this.itemName(u)).join(', ')));
    }
    const intent: Intent = replaced && added.length === 1 ? 'UPDATE_QUANTITY' : added.length > 1 ? 'ADD_MULTIPLE_ITEMS' : 'ADD_ITEM';
    return this.out(intent, question || unsure.length ? 'question' : 'success', parts.join(' '), {
      touchedItemIds: added.map((a) => a.id),
      mutated: added.length > 0,
      navigate: 'billing',
    });
  }

  findLine(target: ParsedItem | undefined): BillItem | undefined {
    if (!target) return undefined;
    return findItemByProduct(this.data.draft, target.match.productId, target.name);
  }

  // --------------------------------------------------------------- handlers

  removeItem(cmd: VoiceCommand): ExecOutput {
    const line = this.findLine(cmd.target);
    if (!line) return this.out('REMOVE_ITEM', 'warning', this.m.itemNotInBill(cmd.target ? this.itemName({ productId: cmd.target.match.productId, name: cmd.target.name }) : '—'));
    this.data = withDraft(this.data, removeItem(this.data.draft, line.id));
    return this.out('REMOVE_ITEM', 'success', this.m.itemRemoved(this.itemName(line), this.total()), { mutated: true, navigate: 'billing' });
  }

  updateQuantity(cmd: VoiceCommand): ExecOutput {
    const target = cmd.target!;
    const line = this.findLine(target);
    if (!line) return this.addItems(cmd, [target]);
    let qty = target.qtyMilli!;
    let unit = line.unit;
    if (target.unit && target.unit !== line.unit) {
      const c = convertQty(qty, target.unit, line.unit);
      if (c === null) unit = target.unit;
      else qty = c;
    }
    try {
      this.data = withDraft(this.data, updateQty(this.data.draft, line.id, qty, unit));
    } catch {
      return this.out('UPDATE_QUANTITY', 'error', this.m.invalid);
    }
    return this.out('UPDATE_QUANTITY', 'success', this.m.qtyUpdated(this.itemName(line), formatQty(qty), this.unitName(unit), this.total()), {
      touchedItemIds: [line.id],
      mutated: true,
      navigate: 'billing',
    });
  }

  updatePrice(cmd: VoiceCommand): ExecOutput {
    const line = this.findLine(cmd.target);
    if (!line) return this.out('UPDATE_PRICE', 'warning', this.m.itemNotInBill(this.itemName({ productId: cmd.target?.match.productId ?? null, name: cmd.target?.name ?? '' })));
    try {
      this.data = withDraft(this.data, updateRate(this.data.draft, line.id, cmd.amountPaise!));
    } catch {
      return this.out('UPDATE_PRICE', 'error', this.m.invalid);
    }
    return this.out('UPDATE_PRICE', 'success', this.m.rateUpdated(this.itemName(line), spokenAmount(cmd.amountPaise!), this.total()), {
      touchedItemIds: [line.id],
      mutated: true,
      navigate: 'billing',
    });
  }

  applyDiscount(cmd: VoiceCommand): ExecOutput {
    const draft = this.data.draft;
    if (!draft.items.length) return this.out('APPLY_DISCOUNT', 'warning', this.m.billEmpty);
    try {
      const amount = cmd.percent !== undefined ? percentDiscount(draft, cmd.percent) : cmd.amountPaise!;
      this.data = withDraft(this.data, setDiscount(draft, amount));
      return this.out('APPLY_DISCOUNT', 'success', this.m.discountApplied(spokenAmount(amount), this.total()), { mutated: true, navigate: 'billing' });
    } catch (e) {
      if (e instanceof BillingError && e.code === 'DISCOUNT_EXCEEDS_SUBTOTAL') {
        return this.out('APPLY_DISCOUNT', 'error', this.m.discountTooHigh(spokenAmount(totalsOf(draft).subtotalPaise)));
      }
      return this.out('APPLY_DISCOUNT', 'error', this.m.invalid);
    }
  }

  removeDiscount(): ExecOutput {
    if (!this.data.draft.discountPaise) return this.out('REMOVE_DISCOUNT', 'info', this.m.totalIs(this.total()));
    this.data = withDraft(this.data, setDiscount(this.data.draft, 0));
    return this.out('REMOVE_DISCOUNT', 'success', this.m.discountRemoved(this.total()), { mutated: true, navigate: 'billing' });
  }

  clearBill(): ExecOutput {
    if (!this.data.draft.items.length && !this.data.draft.discountPaise) return this.out('CLEAR_BILL', 'info', this.m.billEmpty);
    this.data = withDraft(this.data, { ...this.data.draft, items: [], discountPaise: 0 });
    return this.out('CLEAR_BILL', 'success', this.m.billCleared, { mutated: true, navigate: 'billing' });
  }

  uncertainGate(intent: Intent): ExecOutput | null {
    const unsure = this.data.draft.items.filter((i) => i.uncertain);
    if (!unsure.length) return null;
    this.setPending({ kind: 'confirm_uncertain', itemIds: unsure.map((u) => u.id) });
    return this.out(intent, 'question', this.m.uncertain(unsure.map((u) => this.itemName(u)).join(', ')), { navigate: 'billing' });
  }

  saveCash(): ExecOutput {
    if (!this.data.draft.items.length) return this.out('SAVE_CASH_BILL', 'warning', this.m.billEmpty);
    const gate = this.uncertainGate('SAVE_CASH_BILL');
    if (gate) return gate;
    try {
      const r = commitCashBill(this.data, this.now);
      this.data = r.data;
      this.setPending(null);
      return this.out('SAVE_CASH_BILL', 'success', this.m.cashSaved(spokenAmount(r.bill.totalPaise)), { mutated: true });
    } catch (e) {
      if (e instanceof LedgerError && e.code === 'DUPLICATE_BILL') return this.out('SAVE_CASH_BILL', 'warning', this.m.alreadySaved);
      return this.out('SAVE_CASH_BILL', 'error', this.m.billEmpty);
    }
  }

  /** Resolve a customer reference; falls back to the last customer discussed. */
  resolveCustomer(cmd: VoiceCommand): { customer?: Customer; unknownName?: string } {
    const ref = cmd.customer;
    if (ref?.customerId) {
      const c = this.customer(ref.customerId);
      if (c) return { customer: c };
    }
    if (ref?.name) return { unknownName: ref.name };
    if (this.ctx.lastCustomerId) {
      const c = this.customer(this.ctx.lastCustomerId);
      if (c) return { customer: c };
    }
    return {};
  }

  remember(c: Customer) {
    this.ctx = { ...this.ctx, lastCustomerId: c.id };
  }

  askCreate(intent: Intent, name: string, then: 'credit' | 'none', phone: string | null = null): ExecOutput {
    this.setPending({ kind: 'create_customer', name, phone, then });
    return this.out(intent, 'question', this.m.customerNotFound(name));
  }

  saveCredit(cmd: VoiceCommand): ExecOutput {
    if (!this.data.draft.items.length) return this.out('SAVE_CREDIT_BILL', 'warning', this.m.billEmpty);
    const gate = this.uncertainGate('SAVE_CREDIT_BILL');
    if (gate) return gate;
    // Credit always needs an explicitly named customer; never assume the last one.
    const ref = cmd.customer;
    if (!ref) return this.out('SAVE_CREDIT_BILL', 'question', this.m.whichCustomer);
    const customer = ref.customerId ? this.customer(ref.customerId) : undefined;
    if (!customer) return this.askCreate('SAVE_CREDIT_BILL', ref.name, 'credit');
    return this.askCreditConfirm(customer);
  }

  askCreditConfirm(customer: Customer): ExecOutput {
    const prev = balanceOf(this.data.ledger, customer.id);
    const bill = totalsOf(this.data.draft).totalPaise;
    this.remember(customer);
    this.setPending({ kind: 'confirm_credit', draftId: this.data.draft.id, customerId: customer.id, totalPaise: bill });
    return this.out(
      'SAVE_CREDIT_BILL',
      'question',
      this.m.confirmCredit(customer.name, spokenAmount(prev), spokenAmount(bill), spokenAmount(prev + bill)),
    );
  }

  checkBalance(cmd: VoiceCommand): ExecOutput {
    const { customer, unknownName } = this.resolveCustomer(cmd);
    if (!customer) {
      if (unknownName) return this.askCreate('CHECK_BALANCE', unknownName, 'none');
      return this.out('CHECK_BALANCE', 'question', this.m.whichCustomer);
    }
    this.remember(customer);
    const bal = balanceOf(this.data.ledger, customer.id);
    const msg = bal > 0 ? this.m.balance(customer.name, spokenAmount(bal)) : this.m.noBalance(customer.name);
    return this.out('CHECK_BALANCE', 'info', msg, { navigate: `customers/${customer.id}` });
  }

  payment(cmd: VoiceCommand): ExecOutput {
    const { customer, unknownName } = this.resolveCustomer(cmd);
    if (!customer) {
      if (unknownName) return this.askCreate('RECORD_PAYMENT', unknownName, 'none');
      return this.out('RECORD_PAYMENT', 'question', this.m.whichCustomer);
    }
    this.remember(customer);
    const amount = cmd.amountPaise;
    if (amount === undefined) return this.out('RECORD_PAYMENT', 'question', this.m.needAmount);
    if (!Number.isInteger(amount) || amount <= 0) return this.out('RECORD_PAYMENT', 'error', this.m.invalid);
    const bal = balanceOf(this.data.ledger, customer.id);
    if (bal <= 0) return this.out('RECORD_PAYMENT', 'warning', this.m.noBalance(customer.name));
    if (amount > bal) {
      this.setPending({ kind: 'confirm_payment', customerId: customer.id, amountPaise: bal, requestedPaise: amount, duplicate: false });
      return this.out('RECORD_PAYMENT', 'warning', this.m.overpayment(customer.name, spokenAmount(bal)));
    }
    const duplicate = isLikelyDuplicatePayment(this.data, customer.id, amount, this.now);
    this.setPending({ kind: 'confirm_payment', customerId: customer.id, amountPaise: amount, requestedPaise: amount, duplicate });
    const msg = duplicate
      ? this.m.duplicatePayment(customer.name, spokenAmount(amount))
      : this.m.confirmPayment(customer.name, spokenAmount(amount), spokenAmount(bal - amount));
    return this.out('RECORD_PAYMENT', duplicate ? 'warning' : 'question', msg);
  }

  summary(): ExecOutput {
    const s = todaySummary(this.data, this.now);
    return this.out('DAILY_SUMMARY', 'info', this.m.summary(spokenAmount(s.salesPaise), s.billCount, spokenAmount(s.cashReceivedPaise)), {
      navigate: 'transactions',
    });
  }

  reminder(cmd: VoiceCommand): ExecOutput {
    const { customer, unknownName } = this.resolveCustomer(cmd);
    if (!customer) {
      if (unknownName) return this.askCreate('GENERATE_REMINDER', unknownName, 'none');
      return this.out('GENERATE_REMINDER', 'question', this.m.whichCustomer);
    }
    this.remember(customer);
    const bal = balanceOf(this.data.ledger, customer.id);
    if (bal <= 0) return this.out('GENERATE_REMINDER', 'info', this.m.noBalance(customer.name));
    return this.out('GENERATE_REMINDER', 'success', this.m.reminderReady(customer.name), {
      reminder: { customerId: customer.id, message: buildReminder(this.lang, customer.name, bal, this.data.settings.shopName) },
    });
  }

  createCustomerCmd(cmd: VoiceCommand): ExecOutput {
    const name = cmd.customer?.name;
    if (!name) return this.out('CREATE_CUSTOMER', 'question', this.m.whichCustomer);
    try {
      const r = createCustomer(this.data, name, cmd.phone ?? null, this.now);
      this.data = r.data;
      this.remember(r.customer);
      return this.out('CREATE_CUSTOMER', 'success', this.m.customerCreated(r.customer.name), { mutated: true });
    } catch (e) {
      if (e instanceof LedgerError && e.code === 'DUPLICATE_CUSTOMER') return this.out('CREATE_CUSTOMER', 'info', this.m.customerExists(name));
      return this.out('CREATE_CUSTOMER', 'error', this.m.invalid);
    }
  }

  undo(): ExecOutput {
    const history = this.data.draftHistory;
    if (history.length) {
      const prev = history[history.length - 1];
      this.data = { ...this.data, draft: prev, draftHistory: history.slice(0, -1) };
      this.setPending(null);
      return this.out('UNDO', 'success', this.m.undone(this.total()), { mutated: true, navigate: 'billing' });
    }
    const last = lastCommitted(this.data);
    if (!last) return this.out('UNDO', 'info', this.m.nothingToUndo);
    this.setPending({ kind: 'confirm_reverse', target: { type: last.type, id: last.id } });
    return this.out('UNDO', 'question', this.m.confirmReverse(this.describeTarget(last.type, last.id)));
  }

  describeTarget(type: 'bill' | 'payment', id: string): string {
    if (type === 'bill') {
      const b = this.data.bills.find((x) => x.id === id)!;
      return `Bill #${b.number} (${formatINR(b.totalPaise)})`;
    }
    const p = this.data.payments.find((x) => x.id === id)!;
    return `${this.customer(p.customerId)?.name ?? ''} payment (${formatINR(p.amountPaise)})`;
  }

  requestReverse(type: 'bill' | 'payment', id: string): ExecOutput {
    this.setPending({ kind: 'confirm_reverse', target: { type, id } });
    return this.out('UNDO', 'question', this.m.confirmReverse(this.describeTarget(type, id)));
  }

  confirm(): ExecOutput {
    const p = this.ctx.pending;
    if (!p) return this.out('CONFIRM', 'info', this.m.nothingToConfirm);
    switch (p.kind) {
      case 'confirm_credit': {
        this.setPending(null);
        if (p.draftId !== this.data.draft.id) return this.out('CONFIRM', 'warning', this.m.alreadySaved);
        try {
          const r = commitCreditBill(this.data, p.customerId, this.now, p.draftId);
          this.data = r.data;
          const c = this.customer(p.customerId)!;
          return this.out('SAVE_CREDIT_BILL', 'success', this.m.creditSaved(c.name, spokenAmount(r.bill.totalPaise), spokenAmount(r.balancePaise)), {
            mutated: true,
          });
        } catch (e) {
          if (e instanceof LedgerError && e.code === 'DUPLICATE_BILL') return this.out('CONFIRM', 'warning', this.m.alreadySaved);
          return this.out('CONFIRM', 'error', this.m.billEmpty);
        }
      }
      case 'create_customer': {
        this.setPending(null);
        try {
          const r = createCustomer(this.data, p.name, p.phone, this.now);
          this.data = r.data;
          this.remember(r.customer);
          const created = this.m.customerCreated(r.customer.name);
          if (p.then === 'credit' && this.data.draft.items.length) {
            const next = this.askCreditConfirm(r.customer);
            return { ...next, result: { ...next.result, message: `${created} ${next.result.message}`, mutated: true } };
          }
          return this.out('CREATE_CUSTOMER', 'success', created, { mutated: true });
        } catch {
          return this.out('CREATE_CUSTOMER', 'error', this.m.invalid);
        }
      }
      case 'confirm_payment': {
        this.setPending(null);
        try {
          const r = recordPayment(this.data, p.customerId, p.amountPaise, this.now);
          this.data = r.data;
          const c = this.customer(p.customerId)!;
          return this.out('RECORD_PAYMENT', 'success', this.m.paymentSaved(c.name, spokenAmount(p.amountPaise), spokenAmount(r.balancePaise)), {
            mutated: true,
          });
        } catch {
          return this.out('RECORD_PAYMENT', 'error', this.m.invalid);
        }
      }
      case 'confirm_uncertain': {
        this.setPending(null);
        this.data = withDraft(this.data, markItemsCertain(this.data.draft, p.itemIds));
        return this.out('CONFIRM', 'success', `${this.m.uncertainConfirmed} ${this.m.totalIs(this.total())}`, { mutated: true });
      }
      case 'confirm_reverse': {
        this.setPending(null);
        try {
          this.data = p.target.type === 'bill' ? reverseBill(this.data, p.target.id, this.now) : reversePayment(this.data, p.target.id, this.now);
          return this.out('UNDO', 'success', this.m.reversed, { mutated: true });
        } catch {
          return this.out('UNDO', 'warning', this.m.nothingToUndo);
        }
      }
      default:
        // Questions that need an answer, not a yes.
        return this.out('CONFIRM', 'question', this.repeatQuestion(p));
    }
  }

  /** "Sona Masoori ₹60 ya Basmati ₹120? Kaun sa?" — names with the shop's price, so similar products can be told apart. */
  chooseQuestion(options: string[]): string {
    const labels = options.map((id) => {
      const p = this.product(id);
      const name = this.itemName({ productId: id, name: p?.name ?? '' });
      return p?.ratePaise != null ? `${name} ₹${spokenAmount(p.ratePaise)}` : name;
    });
    return this.m.chooseProduct(labels.slice(0, -1).join(', '), labels[labels.length - 1]);
  }

  repeatQuestion(p: PendingAction): string {
    if (p.kind === 'need_rate') return this.m.needRate(this.itemName(p.item));
    if (p.kind === 'choose_product') return this.chooseQuestion(p.options);
    if (p.kind === 'price_kind') return this.m.priceKind(spokenAmount(p.parsed.pricePaise!), this.unitName(this.product(p.parsed.match.productId)?.unit ?? 'kg'));
    return this.m.nothingToConfirm;
  }

  cancel(): ExecOutput {
    const p = this.ctx.pending;
    this.setPending(null);
    if (p?.kind === 'confirm_uncertain') {
      let draft = this.data.draft;
      for (const id of p.itemIds) if (draft.items.some((i) => i.id === id)) draft = removeItem(draft, id);
      this.data = withDraft(this.data, draft);
      return this.out('CANCEL', 'info', `${this.m.cancelled} ${this.m.totalIs(this.total())}`, { mutated: true });
    }
    return this.out('CANCEL', 'info', this.m.cancelled);
  }

  /** Answer to an open follow-up question. Returns null if the reply is unrelated. */
  followUp(cmd: VoiceCommand): ExecOutput | null {
    const p = this.ctx.pending;
    if (!p) return null;
    if (p.kind === 'need_rate') {
      if (cmd.intent === 'CHOOSE' || (cmd.intent === 'UNKNOWN' && cmd.amountPaise !== undefined)) {
        const kind = cmd.priceKind ?? 'rate';
        const amount = cmd.amountPaise!;
        if (!amount || amount <= 0) return this.out('UPDATE_PRICE', 'error', this.m.invalid);
        const parsed: ParsedItem = {
          raw: cmd.raw,
          name: p.item.name,
          match: { productId: p.item.productId, score: 1, alternatives: [] },
          qtyMilli: p.item.qtyMilli,
          unit: p.item.unit,
          pricePaise: amount,
          priceKind: kind,
        };
        this.setPending(null);
        return this.addItems({ ...cmd, intent: 'ADD_ITEM' }, [parsed, ...p.queue]);
      }
      return null;
    }
    if (p.kind === 'choose_product') {
      let index = cmd.intent === 'CHOOSE' ? (cmd.index ?? null) : parseChoiceIndex(cmd.normalized);
      if (index === null && cmd.amountPaise !== undefined && !cmd.items?.some((i) => i.qtyMilli !== null)) {
        // "120 wala": the option with that price.
        const byPrice = p.options.filter((id) => this.product(id)?.ratePaise === cmd.amountPaise);
        if (byPrice.length === 1) index = p.options.indexOf(byPrice[0]);
      }
      if (index === null) {
        const words = cmd.normalized.split(' ');
        const m = matchProduct(words, this.data.products.filter((x) => p.options.includes(x.id)));
        if (m.productId && m.score >= MATCH_CONFIDENT && !cmd.items?.some((i) => i.qtyMilli !== null)) index = p.options.indexOf(m.productId);
      }
      if (index === null || index < 0 || index >= p.options.length) return null;
      const chosen = { ...p.parsed, match: { productId: p.options[index], score: 1, alternatives: [] } };
      this.setPending(null);
      return this.addItems({ ...cmd, intent: 'ADD_ITEM' }, [chosen, ...p.queue]);
    }
    if (p.kind === 'price_kind') {
      const lex = getLexicon(this.lang);
      let kind = cmd.intent === 'CHOOSE' ? cmd.priceKind : undefined;
      if (!kind) {
        if (findPhrase(cmd.normalized, lex.keywords.totalWord)) kind = 'total';
        else if (findPhrase(cmd.normalized, lex.keywords.rateWord) || /\b(per|prati|har)\b/.test(cmd.normalized)) kind = 'rate';
      }
      if (!kind) return null;
      this.setPending(null);
      return this.addItems({ ...cmd, intent: 'ADD_ITEM' }, [{ ...p.parsed, priceKind: kind }, ...p.queue]);
    }
    return null;
  }

  run(cmd: VoiceCommand): ExecOutput {
    const answered = this.followUp(cmd);
    if (answered) return answered;
    if (cmd.intent === 'CONFIRM') return this.confirm();
    if (cmd.intent === 'CANCEL') return this.cancel();
    if (cmd.intent === 'CHOOSE') return this.out('CHOOSE', 'info', this.m.nothingToConfirm);
    if (cmd.intent !== 'UNKNOWN') this.setPending(null);
    switch (cmd.intent) {
      case 'ADD_ITEM':
      case 'ADD_MULTIPLE_ITEMS':
        return this.addItems(cmd, cmd.items ?? []);
      case 'REMOVE_ITEM':
        return this.removeItem(cmd);
      case 'UPDATE_QUANTITY':
        return this.updateQuantity(cmd);
      case 'UPDATE_PRICE':
        return this.updatePrice(cmd);
      case 'APPLY_DISCOUNT':
        return this.applyDiscount(cmd);
      case 'REMOVE_DISCOUNT':
        return this.removeDiscount();
      case 'CLEAR_BILL':
        return this.clearBill();
      case 'SAVE_CASH_BILL':
        return this.saveCash();
      case 'SAVE_CREDIT_BILL':
        return this.saveCredit(cmd);
      case 'CREATE_CUSTOMER':
        return this.createCustomerCmd(cmd);
      case 'CHECK_BALANCE':
        return this.checkBalance(cmd);
      case 'RECORD_PAYMENT':
        return this.payment(cmd);
      case 'DAILY_SUMMARY':
        return this.summary();
      case 'GENERATE_REMINDER':
        return this.reminder(cmd);
      case 'UNDO':
        return this.undo();
      case 'HELP':
        return this.out('HELP', 'info', this.m.help);
      default:
        // Unknown input never touches financial records.
        return this.out('UNKNOWN', 'error', this.m.unknown);
    }
  }
}

/** Execute an already-structured command (voice, text, demo chip or manual button). */
export function executeCommand(state: ExecState, cmd: VoiceCommand, now = Date.now()): ExecOutput {
  return new Exec(state, now).run(cmd);
}

/** Parse free text in the shop's language and execute it. */
export function runText(
  state: ExecState,
  text: string,
  opts: { source?: CommandSource; confidence?: number; now?: number } = {},
): ExecOutput & { command: VoiceCommand } {
  const { data } = state;
  const command = parseCommand(text, {
    lang: data.settings.lang,
    products: activeProducts(data.products),
    customers: data.customers,
    source: opts.source ?? 'text',
    confidence: opts.confidence,
  });
  return { ...executeCommand(state, command, opts.now), command };
}

/** Build a structured command for buttons that bypass free-text parsing. */
export function structured(intent: Intent, extra: Partial<VoiceCommand> = {}): VoiceCommand {
  return { intent, raw: '', normalized: normalize(extra.raw ?? ''), source: 'manual', ...extra };
}

/** Start the reversal confirmation for a committed bill or payment (Transactions screen). */
export function requestReversal(state: ExecState, type: 'bill' | 'payment', id: string, now = Date.now()): ExecOutput {
  return new Exec(state, now).requestReverse(type, id);
}
