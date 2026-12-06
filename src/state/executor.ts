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
  draftFingerprint,
} from '../domain/billing';
import { activeProducts, CatalogError, ownNames, productName } from '../domain/catalog';
import {
  balanceOf,
  commitCashBill,
  commitCreditBill,
  commitSplitBill,
  createCustomer,
  lastBill,
  isLikelyDuplicatePayment,
  lastCommitted,
  LedgerError,
  recordPayment,
  reverseBill,
  reversePayment,
} from '../domain/ledger';
import { addDraftProduct, fillFromReply } from '../assistant/productCreation';
import { foldNumbers } from '../voice/numbers';
import { stockOf } from '../domain/inventory';
import { lastRateInUnit, learn, LearningError, preferredUnit, salesCounts } from '../domain/learning';
import { buildReminder } from '../domain/reminders';
import { periodSummary, todaySummary } from '../domain/reports';
import { finaleMessages, type FinaleMessages } from '../voice/languages/finale';
import type {
  AppData,
  BillItem,
  CommandResult,
  CommandSource,
  ConversationContext,
  Customer,
  DraftBill,
  Intent,
  LearnRequest,
  PaidMethod,
  ParsedItem,
  ProductDraft,
  PendingAction,
  Product,
  ResultTone,
  Unit,
  VoiceCommand,
} from '../types';
import { convertQty, formatINR, formatQty, rateFromTotal, spokenAmount } from '../utils/money';
import { getLexicon, getPack, type Messages } from '../voice/languages';
import { findPhrase, normalize, tokenize } from '../voice/normalizer';
import { MATCH_CONFIDENT, matchProduct, parseChoiceIndex, parseCommand } from '../voice/parser';
import { splitAtJoiner, splitRequests } from '../voice/references';
import { repairTranscript } from '../voice/repair';

export const MAX_DRAFT_HISTORY = 30;
export const LOW_CONFIDENCE = 0.6;
/**
 * Browsers report modest confidence for Indian speech even when every word is right, so a low
 * score alone does not ask "did I hear that right?". It asks when the score is very low, or when
 * it is low and the words only loosely match a product. Learning still needs LOW_CONFIDENCE or better.
 */
export const VERY_LOW_CONFIDENCE = 0.3;
const STRONG_MATCH = 0.95;
/** Most products offered in one "which one?" question. */
export const MAX_CHOICES = 4;

export interface ExecState {
  data: AppData;
  ctx: ConversationContext;
}

export interface ExecOutput extends ExecState {
  result: CommandResult;
}

const isLowConfidence = (cmd: VoiceCommand) => cmd.confidence !== undefined && cmd.confidence < LOW_CONFIDENCE;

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
  readonly f: FinaleMessages;
  readonly now: number;

  constructor(state: ExecState, now: number) {
    this.data = state.data;
    this.ctx = state.ctx;
    this.m = getPack(state.data.settings.lang).messages;
    this.f = finaleMessages(state.data.settings.lang);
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
    // No unit said: the unit this shop taught for the product ("doodh" = packet), if any.
    const said: Unit | null = it.unit ?? (product ? preferredUnit(this.data.learned, product.id) : null);
    const baseUnit: Unit = product?.unit ?? said ?? 'piece';
    let qtyMilli = it.qtyMilli ?? 1000;
    let unit = baseUnit;
    if (said && said !== baseUnit) {
      const converted = convertQty(qtyMilli, said, baseUnit);
      if (converted !== null) qtyMilli = converted;
      else unit = said;
    }
    const common = { productId: product?.id ?? null, name: product?.name ?? it.name, qtyMilli, unit, ...(uncertain ? { uncertain: true } : {}) };
    if (it.pricePaise === null) {
      // The product's rate in its own unit; in another unit, the rate it was last sold at in that unit.
      const remembered = !product ? null : product.unit === unit ? product.ratePaise : lastRateInUnit(this.data.bills, product.id, unit);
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

  /** The bill's last line: what "wahi", "same" and "last wala" point to. */
  lastLine(): BillItem | undefined {
    const items = this.data.draft.items;
    return items[items.length - 1];
  }

  /** "ek aur" / "one more": the quantity said (one if none) on top of the line already on the bill. */
  withAddedQty(it: ParsedItem, line: BillItem): ParsedItem {
    let add = it.qtyMilli ?? 1000;
    if (it.unit && it.unit !== line.unit) add = convertQty(add, it.unit, line.unit) ?? add;
    return { ...it, qtyMilli: line.qtyMilli + add, unit: line.unit };
  }

  addItems(cmd: VoiceCommand, items: ParsedItem[], offerUnitLearning = false): ExecOutput {
    if (cmd.ref === 'last') {
      const line = this.lastLine();
      if (!line) return this.out(cmd.intent, 'warning', this.m.billEmpty);
      const said = items[0] ?? { raw: cmd.raw, name: '', match: { productId: null, score: 0, alternatives: [] }, qtyMilli: null, unit: null, pricePaise: null, priceKind: null };
      const it: ParsedItem = { ...said, name: line.name, match: { productId: line.productId, score: 1, alternatives: [] } };
      items = [this.withAddedQty(it, line)];
    } else if (cmd.qtyChange === 'add') {
      items = items.map((it) => {
        const line = this.findLine(it);
        return line ? this.withAddedQty(it, line) : it;
      });
    }
    let draft = this.data.draft;
    const added: BillItem[] = [];
    /** Names matched with low certainty (not from unclear speech): learnable if the shopkeeper confirms with "yaad rakho". */
    const learnable: LearnRequest[] = [];
    const units: LearnRequest[] = [];
    let replaced = 0;
    let question: string | null = null;
    const lowConfidence = cmd.confidence !== undefined && cmd.confidence < LOW_CONFIDENCE;
    const queue = [...items];
    try {
      while (queue.length) {
        const it = queue.shift()!;
        if (it.match.productId && it.match.alternatives.length) {
          const options = [it.match.productId, ...it.match.alternatives].slice(0, MAX_CHOICES);
          this.setPending({ kind: 'choose_product', options, parsed: it, queue, learnable: !lowConfidence });
          question = this.chooseQuestion(options);
          break;
        }
        // Part of what was said is not in the product's name ("tomato ketchup"): ask, never add a guess.
        if (it.match.productId && it.match.extra?.length) {
          this.setPending({ kind: 'choose_product', options: [it.match.productId], parsed: it, queue, learnable: !lowConfidence, doubt: true });
          question = this.chooseQuestion([it.match.productId]);
          break;
        }
        const veryLow = cmd.confidence !== undefined && cmd.confidence < VERY_LOW_CONFIDENCE;
        const strongMatch = it.match.productId !== null && it.match.score >= STRONG_MATCH;
        const uncertain = veryLow || (lowConfidence && !strongMatch) || (it.match.productId !== null && it.match.score < MATCH_CONFIDENT);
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
        const pid = it.match.productId;
        if (pid && it.name && uncertain && !lowConfidence) learnable.push({ kind: 'product_name', phrase: it.name, targetId: pid });
        if (pid && offerUnitLearning && it.unit && !uncertain && !lowConfidence && preferredUnit(this.data.learned, pid) !== it.unit)
          units.push({ kind: 'preferred_unit', phrase: it.name, targetId: pid, unit: it.unit });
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
    // Stock check: warn (never block) when the shop counts stock and has less than the bill asks for.
    for (const a of added) {
      const p = this.product(a.productId);
      if (!p?.trackStock || p.unit !== a.unit) continue;
      const onHand = stockOf(this.data.movements, p.id);
      if (a.qtyMilli > onHand) parts.push(this.m.stockLow(this.itemName(a), formatQty(Math.max(0, onHand)), this.unitName(p.unit)));
    }
    const unsure = added.filter((a) => a.uncertain);
    if (question) parts.push(question);
    else if (unsure.length) {
      this.setPending({ kind: 'confirm_uncertain', itemIds: unsure.map((u) => u.id), ...(learnable.length ? { learn: learnable } : {}) });
      parts.push(this.m.uncertain(unsure.map((u) => this.itemName(u)).join(', ')));
    } else if (cmd.remember && units.length) {
      // "doodh 2 packet, hamesha": ask once before remembering the unit.
      this.setPending({ kind: 'confirm_learn', learn: units });
      parts.push(this.m.askRememberUnit(this.itemName({ productId: units[0].targetId, name: units[0].phrase }), this.unitName((units[0] as Extract<LearnRequest, { kind: 'preferred_unit' }>).unit)));
      question = parts[parts.length - 1];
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

  /** A bill line whose name is said in the command: items added by name that are not in the catalogue ("maggi"). */
  lineNamedIn(normalized: string): BillItem | undefined {
    const said = ` ${normalized.toLowerCase()} `;
    let best: BillItem | undefined;
    for (const line of this.data.draft.items) {
      const name = line.name.trim().toLowerCase();
      if (name && said.includes(` ${name} `) && (!best || name.length >= best.name.trim().length)) best = line;
    }
    return best;
  }

  removeItem(cmd: VoiceCommand): ExecOutput {
    const line = cmd.ref === 'last' ? this.lastLine() : (this.findLine(cmd.target) ?? this.lineNamedIn(cmd.normalized));
    if (!line && cmd.ref === 'last') return this.out('REMOVE_ITEM', 'warning', this.m.billEmpty);
    if (!line) return this.out('REMOVE_ITEM', 'warning', this.m.itemNotInBill(cmd.target ? this.itemName({ productId: cmd.target.match.productId, name: cmd.target.name }) : '—'));
    this.data = withDraft(this.data, removeItem(this.data.draft, line.id));
    return this.out('REMOVE_ITEM', 'success', this.m.itemRemoved(this.itemName(line), this.total()), { mutated: true, navigate: 'billing' });
  }

  updateQuantity(cmd: VoiceCommand): ExecOutput {
    const target = cmd.target!;
    const line = cmd.ref === 'last' ? this.lastLine() : this.findLine(target);
    if (!line && (cmd.ref === 'last' || cmd.qtyChange === 'sub')) return this.out('UPDATE_QUANTITY', 'warning', this.m.billEmpty);
    if (!line) return this.addItems(cmd, [target]);
    let qty = target.qtyMilli!;
    let unit = line.unit;
    if (target.unit && target.unit !== line.unit) {
      const c = convertQty(qty, target.unit, line.unit);
      if (c === null) unit = target.unit;
      else qty = c;
    }
    if (cmd.qtyChange === 'sub') {
      // "ek kilo kam kar do": take it off; taking off all of it removes the line.
      if (unit !== line.unit) return this.out('UPDATE_QUANTITY', 'error', this.m.invalid);
      qty = line.qtyMilli - qty;
      if (qty <= 0) return this.removeItem({ ...cmd, intent: 'REMOVE_ITEM', ref: undefined, target: { ...target, match: { productId: line.productId, score: 1, alternatives: [] }, name: line.name } });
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

  /**
   * "cheeni nahi, gud chahiye", "not lux, dettol", "nahi, basmati", "lux nahi chahiye".
   * The new product takes the old line's quantity unless one is said. If the new product
   * needs a question first, nothing is removed until it is answered.
   */
  replaceItem(cmd: VoiceCommand): ExecOutput {
    const items = cmd.items ?? [];
    const onBill = items.filter((i) => this.findLine(i));
    let old: BillItem | undefined;
    let neu: ParsedItem | undefined;
    if (items.length === 2) {
      // The parser puts the item taken back first ("saridon nahi, moov"). If it is not on the
      // bill, the wanted one is simply added; the other is never added.
      old = this.findLine(items[0]);
      neu = items[1];
    } else if (items.length === 1) {
      if (onBill.length) return this.removeItem({ ...cmd, intent: 'REMOVE_ITEM', target: items[0] }); // "lux nahi chahiye"
      old = this.lastLine();
      neu = items[0];
    }
    if (!neu) return this.out('REPLACE_ITEM', 'error', this.m.unknown);
    if (!old || old.productId === neu.match.productId) return this.addItems({ ...cmd, intent: 'ADD_ITEM' }, [neu]);
    const qty = neu.qtyMilli ?? old.qtyMilli;
    const unit = neu.qtyMilli !== null ? neu.unit : old.unit;
    const added = this.addItems({ ...cmd, intent: 'ADD_ITEM' }, [{ ...neu, qtyMilli: qty, unit }]);
    if (this.ctx.pending || !added.result.mutated) return added;
    this.data = withDraft(this.data, removeItem(this.data.draft, old.id));
    const msg = `${this.m.itemRemoved(this.itemName(old), this.total())} ${added.result.message}`;
    return this.out('REPLACE_ITEM', 'success', msg, { touchedItemIds: added.result.touchedItemIds, mutated: true, navigate: 'billing' });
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

  saveCash(method: 'cash' | 'upi' = 'cash'): ExecOutput {
    const intent: Intent = method === 'upi' ? 'SAVE_UPI_BILL' : 'SAVE_CASH_BILL';
    if (!this.data.draft.items.length) return this.out(intent, 'warning', this.m.billEmpty);
    const gate = this.uncertainGate(intent);
    if (gate) return gate;
    try {
      const r = commitCashBill(this.data, this.now, method);
      this.data = r.data;
      this.setPending(null);
      const total = spokenAmount(r.bill.totalPaise);
      return this.out(intent, 'success', method === 'upi' ? this.m.upiSaved(total) : this.m.cashSaved(total), { mutated: true, receiptBillId: r.bill.id });
    } catch (e) {
      if (e instanceof LedgerError && e.code === 'DUPLICATE_BILL') return this.out(intent, 'warning', this.m.alreadySaved);
      return this.out(intent, 'error', this.m.billEmpty);
    }
  }

  /** Resolve a customer reference; falls back to the last customer discussed. */
  resolveCustomer(cmd: VoiceCommand): { customer?: Customer; unknownName?: string; suggested?: Customer; candidates?: string[] } {
    const ref = cmd.customer;
    if (ref?.candidates && ref.candidates.length > 1) return { candidates: ref.candidates, unknownName: ref.name };
    if (ref?.customerId) {
      const c = this.customer(ref.customerId);
      if (c) return { customer: c };
    }
    if (ref?.name && ref.suggestedId) {
      const c = this.customer(ref.suggestedId);
      if (c) return { unknownName: ref.name, suggested: c };
    }
    if (ref?.name) return { unknownName: ref.name };
    if (this.ctx.lastCustomerId) {
      const c = this.customer(this.ctx.lastCustomerId);
      if (c) return { customer: c };
    }
    return {};
  }

  // ------------------------------------------------------ new products by voice

  /** Ask for what is missing (name, selling price, unit), then show the preview to confirm. Never guesses. */
  productStep(draft: ProductDraft): ExecOutput {
    const intent: Intent = 'CREATE_PRODUCT';
    if (!draft.name) {
      this.setPending({ kind: 'create_product', draft, awaiting: 'name' });
      return this.out(intent, 'question', this.m.askProductName);
    }
    const lowered = draft.name.toLowerCase();
    const existing = activeProducts(this.data.products).find((p) => ownNames(p).includes(lowered));
    if (existing) {
      this.setPending(null);
      return this.out(intent, 'info', this.m.productExists(productName(existing, this.lang)), { navigate: 'products' });
    }
    if (draft.sellPaise === null) {
      this.setPending({ kind: 'create_product', draft, awaiting: 'price' });
      return this.out(intent, 'question', this.m.askSellPrice(draft.name));
    }
    if (draft.unit === null) {
      this.setPending({ kind: 'create_product', draft, awaiting: 'unit' });
      return this.out(intent, 'question', this.m.askUnit(draft.name));
    }
    this.setPending({ kind: 'create_product', draft, awaiting: 'confirm' });
    const u = this.unitName(draft.unit);
    return this.out(
      intent,
      'question',
      this.m.productPreview(
        draft.name,
        spokenAmount(draft.sellPaise),
        u,
        draft.costPaise !== null ? spokenAmount(draft.costPaise) : '',
        draft.stockMilli ? formatQty(draft.stockMilli) : '',
      ),
    );
  }

  createProductConfirmed(draft: ProductDraft): ExecOutput {
    this.setPending(null);
    try {
      const r = addDraftProduct(this.data, draft, this.now);
      this.data = r.data;
      return this.out('CREATE_PRODUCT', 'success', this.m.productCreated(r.product.name), { mutated: true });
    } catch (e) {
      if (e instanceof CatalogError && e.code === 'DUPLICATE_PRODUCT') return this.out('CREATE_PRODUCT', 'info', this.m.productExists(e.detail ?? draft.name));
      if (e instanceof CatalogError) return this.out('CREATE_PRODUCT', 'error', this.m.invalid);
      throw e;
    }
  }

  /** "Do you mean Ramesh?" — heard a name close to a customer, but not close enough to assume. */
  askWhichCustomer(cmd: VoiceCommand, heard: string, suggested: Customer): ExecOutput {
    this.setPending({ kind: 'confirm_customer', heard, customerId: suggested.id, command: { ...cmd, remember: undefined }, learnable: !isLowConfidence(cmd) });
    return this.out(cmd.intent, 'question', this.m.confirmCustomer(suggested.name));
  }

  /** Save what the shopkeeper confirmed; returns what to say about it. */
  applyLearning(reqs: LearnRequest[] | undefined): string[] {
    const said: string[] = [];
    for (const req of reqs ?? []) {
      try {
        const r = learn(this.data, req, this.now);
        this.data = r.data;
        if (r.known) continue;
        if (req.kind === 'preferred_unit') said.push(this.m.learnedUnit(this.itemName({ productId: req.targetId, name: req.phrase }), this.unitName(req.unit)));
        else {
          const name = req.kind === 'product_name' ? this.itemName({ productId: req.targetId, name: '' }) : (this.customer(req.targetId)?.name ?? '');
          said.push(this.m.learned(r.item!.phrase, name));
        }
      } catch (e) {
        if (e instanceof LearningError && e.code === 'TAKEN') said.push(this.m.learnTaken(req.phrase.toLowerCase(), e.detail ?? ''));
        else if (!(e instanceof LearningError)) throw e;
      }
    }
    return said;
  }

  remember(c: Customer) {
    this.ctx = { ...this.ctx, lastCustomerId: c.id };
  }

  askCreate(intent: Intent, name: string, then: 'credit' | 'none', phone: string | null = null): ExecOutput {
    this.setPending({ kind: 'create_customer', name, phone, then });
    return this.out(intent, 'question', this.m.customerNotFound(name));
  }

  saveCredit(cmd: VoiceCommand): ExecOutput {
    // "do surf aur ek vim, sab Ramesh ke khate mein": put the items on the bill first.
    let said = '';
    if (cmd.items?.length) {
      const added = this.addItems({ ...cmd, intent: 'ADD_ITEM' }, cmd.items);
      if (this.ctx.pending || added.result.tone === 'error') return added;
      said = added.result.message;
    }
    const credit = this.creditFor(cmd);
    return said ? { ...credit, result: { ...credit.result, message: `${said} ${credit.result.message}`, mutated: true } } : credit;
  }

  creditFor(cmd: VoiceCommand): ExecOutput {
    if (!this.data.draft.items.length) return this.out('SAVE_CREDIT_BILL', 'warning', this.m.billEmpty);
    const gate = this.uncertainGate('SAVE_CREDIT_BILL');
    if (gate) return gate;
    // Credit needs a named customer. A pronoun ("unke khate mein") may mean the customer just
    // talked about; the confirmation question says their name before anything is saved.
    const ref = cmd.customer;
    // With a pronoun, words that are no customer's name ("రాయండి", "likh lo") are not a new customer.
    const noName = !ref || (!ref.customerId && !ref.suggestedId);
    if (noName && cmd.byPronoun && this.ctx.lastCustomerId) {
      const last = this.customer(this.ctx.lastCustomerId);
      if (last) return this.askCreditConfirm(last);
    }
    if (!ref) return this.out('SAVE_CREDIT_BILL', 'question', this.m.whichCustomer);
    if (ref.candidates && ref.candidates.length > 1) return this.askChooseCustomer(cmd, ref.name, ref.candidates);
    const customer = ref.customerId ? this.customer(ref.customerId) : undefined;
    const suggested = !customer && ref.suggestedId ? this.customer(ref.suggestedId) : undefined;
    if (suggested) return this.askWhichCustomer(cmd, ref.name, suggested);
    if (!customer) return this.askCreate('SAVE_CREDIT_BILL', ref.name, 'credit');
    return this.askCreditConfirm(customer);
  }

  askCreditConfirm(customer: Customer): ExecOutput {
    const prev = balanceOf(this.data.ledger, customer.id);
    const bill = totalsOf(this.data.draft).totalPaise;
    this.remember(customer);
    this.setPending({ kind: 'confirm_credit', draftId: this.data.draft.id, customerId: customer.id, totalPaise: bill, fingerprint: draftFingerprint(this.data.draft) });
    return this.out(
      'SAVE_CREDIT_BILL',
      'question',
      this.m.confirmCredit(customer.name, spokenAmount(prev), spokenAmount(bill), spokenAmount(prev + bill)),
    );
  }

  /** "Ramesh" matches more than one customer: ask which, showing what tells them apart. Never guesses. */
  askChooseCustomer(cmd: VoiceCommand, heard: string, ids: string[]): ExecOutput {
    const options = ids.filter((id) => this.customer(id)).slice(0, MAX_CHOICES);
    this.setPending({ kind: 'choose_customer', options, command: { ...cmd, remember: undefined } });
    return this.out(cmd.intent, 'question', this.chooseCustomerQuestion(heard, options));
  }

  chooseCustomerQuestion(heard: string, options: string[]): string {
    const list = options.map((id) => {
      const c = this.customer(id)!;
      const tail = c.phone ? `…${c.phone.slice(-4)}` : '';
      const note = [c.note ?? '', tail].filter(Boolean).join(', ');
      return this.f.customerOption(c.name, note, spokenAmount(Math.max(0, balanceOf(this.data.ledger, c.id))));
    });
    return this.f.chooseCustomer(heard || (this.customer(options[0])?.name.split(' ')[0] ?? ''), list.join('; '));
  }

  /** "305 ka bill, 100 cash mila, baaki Ramesh ke khate mein" / "100 cash, baaki UPI". */
  splitBill(cmd: VoiceCommand): ExecOutput {
    const intent: Intent = 'SAVE_SPLIT_BILL';
    // "Ramesh ka bill 305 …" with nothing on the bill: one line for the amount said.
    if (!this.data.draft.items.length && cmd.statedTotalPaise && cmd.statedTotalPaise > 0) {
      try {
        const r = addDraftItem(this.data.draft, { productId: null, name: this.f.quickItem, qtyMilli: 1000, unit: 'piece', ratePaise: cmd.statedTotalPaise });
        this.data = withDraft(this.data, r.draft);
      } catch {
        return this.out(intent, 'error', this.m.invalid);
      }
    }
    if (!this.data.draft.items.length) return this.out(intent, 'warning', this.m.billEmpty);
    const gate = this.uncertainGate(intent);
    if (gate) return gate;
    const total = totalsOf(this.data.draft).totalPaise;
    if (cmd.statedTotalPaise && cmd.statedTotalPaise !== total)
      return this.out(intent, 'warning', this.f.statedTotalMismatch(spokenAmount(cmd.statedTotalPaise), spokenAmount(total)), { navigate: 'billing' });
    const paid = cmd.amountPaise;
    if (paid === undefined) return this.out(intent, 'question', this.m.needAmount);
    if (!Number.isInteger(paid) || paid <= 0) return this.out(intent, 'error', this.m.invalid);
    if (paid > total) return this.out(intent, 'error', this.f.paidTooMuch(spokenAmount(total)), { navigate: 'billing' });
    const paidMethod: PaidMethod = cmd.paidMethod ?? 'cash';
    // Everything paid now: an ordinary paid bill.
    if (paid === total) return this.saveCash(paidMethod);
    const restMethod = cmd.restMethod ?? 'credit';
    if (restMethod !== 'credit') {
      try {
        const r = commitSplitBill(this.data, { paidPaise: paid, paidMethod, restMethod, customerId: null }, this.now);
        this.data = r.data;
        this.setPending(null);
        const parts = r.bill.split ?? { cashPaise: 0, upiPaise: 0, creditPaise: 0 };
        return this.out(intent, 'success', this.f.splitPaidSaved(spokenAmount(parts.cashPaise), spokenAmount(parts.upiPaise), spokenAmount(r.bill.totalPaise)), {
          mutated: true,
          receiptBillId: r.bill.id,
        });
      } catch (e) {
        if (e instanceof LedgerError && e.code === 'DUPLICATE_BILL') return this.out(intent, 'warning', this.m.alreadySaved);
        return this.out(intent, 'error', this.m.invalid);
      }
    }
    // The rest goes on a customer's account: the customer must be certain before anything is saved.
    const ref = cmd.customer;
    const noName = !ref || (!ref.customerId && !ref.suggestedId && !ref.candidates);
    if (noName && cmd.byPronoun && this.ctx.lastCustomerId) {
      const last = this.customer(this.ctx.lastCustomerId);
      if (last) return this.askSplitConfirm(last, paid, paidMethod);
    }
    if (!ref) return this.out(intent, 'question', this.m.whichCustomer);
    if (ref.candidates && ref.candidates.length > 1) return this.askChooseCustomer(cmd, ref.name, ref.candidates);
    const customer = ref.customerId ? this.customer(ref.customerId) : undefined;
    const suggested = !customer && ref.suggestedId ? this.customer(ref.suggestedId) : undefined;
    if (suggested) return this.askWhichCustomer(cmd, ref.name, suggested);
    if (!customer) {
      this.setPending({ kind: 'create_customer', name: ref.name, phone: null, then: 'credit', split: { paidPaise: paid, paidMethod } });
      return this.out(intent, 'question', this.m.customerNotFound(ref.name));
    }
    return this.askSplitConfirm(customer, paid, paidMethod);
  }

  /** "₹305 = ₹100 cash + ₹205 Ramesh ke khate mein. Save karein?" */
  askSplitConfirm(customer: Customer, paidPaise: number, paidMethod: PaidMethod): ExecOutput {
    const total = totalsOf(this.data.draft).totalPaise;
    const due = total - paidPaise;
    const prev = balanceOf(this.data.ledger, customer.id);
    this.remember(customer);
    this.setPending({
      kind: 'confirm_split',
      draftId: this.data.draft.id,
      fingerprint: draftFingerprint(this.data.draft),
      customerId: customer.id,
      paidPaise,
      paidMethod,
      restMethod: 'credit',
      totalPaise: total,
    });
    return this.out(
      'SAVE_SPLIT_BILL',
      'question',
      this.f.confirmSplit(spokenAmount(total), spokenAmount(paidPaise), this.f.paidLabel(paidMethod), spokenAmount(due), customer.name, spokenAmount(prev), spokenAmount(prev + due)),
      { navigate: 'billing' },
    );
  }

  /** "aaj UPI mein kitna aaya", "is hafte ki bikri", "total outstanding": computed from saved records only. */
  report(cmd: VoiceCommand): ExecOutput {
    const metric = cmd.metric ?? 'sales';
    const period = cmd.period ?? 'today';
    const s = periodSummary(this.data, period, this.now);
    const figures: Record<string, [number, number]> = {
      sales: [s.salesPaise, s.billCount],
      bills: [s.salesPaise, s.billCount],
      cash: [s.cashReceivedPaise, s.billCount + s.repaymentCount],
      upi: [s.upiSalesPaise, s.upiBillCount],
      credit: [s.creditSalesPaise, s.creditBillCount],
      repayments: [s.repaymentsPaise, s.repaymentCount],
      outstanding: [s.outstandingPaise, 1],
    };
    const [amount, count] = figures[metric];
    // No record: say so; never make up a number.
    const msg = amount === 0 && (count === 0 || metric === 'outstanding') ? this.f.reportEmpty(metric, period) : this.f.report(metric, period, spokenAmount(amount), count);
    return this.out('REPORT_QUERY', 'info', msg, { navigate: metric === 'outstanding' ? 'customers' : 'transactions' });
  }

  /** "pichla bill cancel karo": ask before reversing the last saved bill. */
  cancelLastBill(): ExecOutput {
    const b = lastBill(this.data);
    if (!b) return this.out('CANCEL_LAST_BILL', 'info', this.f.noBillToCancel);
    this.setPending({ kind: 'confirm_reverse', target: { type: 'bill', id: b.id }, reason: 'cancelled by voice' });
    return this.out('CANCEL_LAST_BILL', 'question', this.m.confirmReverse(this.describeTarget('bill', b.id)));
  }

  checkBalance(cmd: VoiceCommand): ExecOutput {
    const { customer, unknownName, suggested, candidates } = this.resolveCustomer(cmd);
    if (candidates) return this.askChooseCustomer(cmd, unknownName ?? '', candidates);
    if (!customer) {
      if (suggested) return this.askWhichCustomer(cmd, unknownName!, suggested);
      if (unknownName) return this.askCreate('CHECK_BALANCE', unknownName, 'none');
      return this.out('CHECK_BALANCE', 'question', this.m.whichCustomer);
    }
    this.remember(customer);
    const bal = balanceOf(this.data.ledger, customer.id);
    const msg = bal > 0 ? this.m.balance(customer.name, spokenAmount(bal)) : this.m.noBalance(customer.name);
    return this.out('CHECK_BALANCE', 'info', msg, { navigate: `customers/${customer.id}` });
  }

  payment(cmd: VoiceCommand): ExecOutput {
    const { customer, unknownName, suggested, candidates } = this.resolveCustomer(cmd);
    if (candidates) return this.askChooseCustomer(cmd, unknownName ?? '', candidates);
    if (!customer) {
      if (suggested) return this.askWhichCustomer(cmd, unknownName!, suggested);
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
    const msg = s.billCount === 0 && s.repaymentsPaise === 0
      ? this.f.reportEmpty('sales', 'today')
      : this.f.fullSummary(spokenAmount(s.salesPaise), s.billCount, spokenAmount(s.cashSalesPaise), spokenAmount(s.upiSalesPaise), spokenAmount(s.creditSalesPaise), spokenAmount(s.repaymentsPaise));
    return this.out('DAILY_SUMMARY', 'info', msg, {
      navigate: 'transactions',
    });
  }

  reminder(cmd: VoiceCommand): ExecOutput {
    const { customer, unknownName, suggested, candidates } = this.resolveCustomer(cmd);
    if (candidates) return this.askChooseCustomer(cmd, unknownName ?? '', candidates);
    if (!customer) {
      if (suggested) return this.askWhichCustomer(cmd, unknownName!, suggested);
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

  confirm(cmd: VoiceCommand): ExecOutput {
    const p = this.ctx.pending;
    if (!p) return this.out('CONFIRM', 'info', this.m.nothingToConfirm);
    const withLearning = (o: ExecOutput, said: string[]): ExecOutput =>
      said.length ? { ...o, data: this.data, result: { ...o.result, message: `${o.result.message} ${said.join(' ')}`, mutated: true } } : o;
    switch (p.kind) {
      case 'confirm_credit': {
        this.setPending(null);
        if (p.draftId !== this.data.draft.id) return this.out('CONFIRM', 'warning', this.m.alreadySaved);
        if (p.fingerprint !== draftFingerprint(this.data.draft)) {
          // The bill was edited after the question: the yes was for a different bill. Ask again with the new numbers.
          const c = this.customer(p.customerId);
          if (!c || !this.data.draft.items.length) return this.out('CONFIRM', 'warning', this.m.billChanged);
          const again = this.askCreditConfirm(c);
          if (p.learn && again.ctx.pending?.kind === 'confirm_credit') {
            this.setPending({ ...again.ctx.pending, learn: p.learn });
            return { ...again, ctx: this.ctx, result: { ...again.result, message: `${this.m.billChanged} ${again.result.message}` } };
          }
          return { ...again, result: { ...again.result, message: `${this.m.billChanged} ${again.result.message}` } };
        }
        try {
          const r = commitCreditBill(this.data, p.customerId, this.now, p.draftId);
          this.data = r.data;
          const c = this.customer(p.customerId)!;
          // A nickname confirmed on the way here is saved only now that the money action is confirmed.
          const said = this.applyLearning(p.learn);
          return withLearning(this.out('SAVE_CREDIT_BILL', 'success', this.m.creditSaved(c.name, spokenAmount(r.bill.totalPaise), spokenAmount(r.balancePaise)), {
            mutated: true,
            receiptBillId: r.bill.id,
          }), said);
        } catch (e) {
          if (e instanceof LedgerError && e.code === 'DUPLICATE_BILL') return this.out('CONFIRM', 'warning', this.m.alreadySaved);
          return this.out('CONFIRM', 'error', this.m.billEmpty);
        }
      }
      case 'confirm_split': {
        this.setPending(null);
        if (p.draftId !== this.data.draft.id) return this.out('CONFIRM', 'warning', this.m.alreadySaved);
        const c = p.customerId ? this.customer(p.customerId) : undefined;
        if (p.fingerprint !== draftFingerprint(this.data.draft)) {
          // The bill changed after the question: ask again with the new numbers.
          if (!c || !this.data.draft.items.length || p.paidPaise >= totalsOf(this.data.draft).totalPaise) return this.out('CONFIRM', 'warning', this.m.billChanged);
          const again = this.askSplitConfirm(c, p.paidPaise, p.paidMethod);
          return { ...again, result: { ...again.result, message: `${this.m.billChanged} ${again.result.message}` } };
        }
        try {
          const r = commitSplitBill(this.data, { paidPaise: p.paidPaise, paidMethod: p.paidMethod, restMethod: p.restMethod, customerId: p.customerId }, this.now, p.draftId);
          this.data = r.data;
          const said = this.applyLearning(p.learn);
          const due = r.bill.totalPaise - p.paidPaise;
          return withLearning(this.out('SAVE_SPLIT_BILL', 'success', this.f.splitCreditSaved(spokenAmount(p.paidPaise), this.f.paidLabel(p.paidMethod), spokenAmount(due), c?.name ?? '', spokenAmount(r.balancePaise ?? 0)), {
            mutated: true,
            receiptBillId: r.bill.id,
          }), said);
        } catch (e) {
          if (e instanceof LedgerError && e.code === 'DUPLICATE_BILL') return this.out('CONFIRM', 'warning', this.m.alreadySaved);
          return this.out('CONFIRM', 'error', this.m.invalid);
        }
      }
      case 'create_customer': {
        this.setPending(null);
        try {
          const r = createCustomer(this.data, p.name, p.phone, this.now);
          this.data = r.data;
          this.remember(r.customer);
          const created = this.m.customerCreated(r.customer.name);
          if (p.then === 'credit' && p.split && this.data.draft.items.length) {
            const next = this.askSplitConfirm(r.customer, p.split.paidPaise, p.split.paidMethod);
            return { ...next, result: { ...next.result, message: `${created} ${next.result.message}`, mutated: true } };
          }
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
          const said = this.applyLearning(p.learn);
          return withLearning(this.out('RECORD_PAYMENT', 'success', this.m.paymentSaved(c.name, spokenAmount(p.amountPaise), spokenAmount(r.balancePaise)), {
            mutated: true,
          }), said);
        } catch {
          return this.out('RECORD_PAYMENT', 'error', this.m.invalid);
        }
      }
      case 'confirm_uncertain': {
        this.setPending(null);
        this.data = withDraft(this.data, markItemsCertain(this.data.draft, p.itemIds));
        const out = this.out('CONFIRM', 'success', `${this.m.uncertainConfirmed} ${this.m.totalIs(this.total())}`, { mutated: true });
        if (!cmd.remember) return out;
        // "haan, yaad rakho": remember the words only if they were heard clearly, both times.
        if (isLowConfidence(cmd) || !p.learn?.length) return withLearning(out, [this.m.notLearnedUnsure]);
        return withLearning(out, this.applyLearning(p.learn));
      }
      case 'confirm_customer': {
        this.setPending(null);
        const c = this.customer(p.customerId);
        if (!c) return this.out('CONFIRM', 'warning', this.m.whichCustomer);
        const next = this.run({ ...p.command, customer: { name: c.name, customerId: c.id, score: 1 } });
        this.data = next.data;
        this.ctx = next.ctx;
        if (!cmd.remember) return next;
        if (!p.learnable || isLowConfidence(cmd)) return withLearning(next, [this.m.notLearnedUnsure]);
        const req: LearnRequest = { kind: 'customer_nickname', phrase: p.heard, targetId: c.id };
        const pending = this.ctx.pending;
        if (pending && (pending.kind === 'confirm_payment' || pending.kind === 'confirm_credit' || pending.kind === 'confirm_split')) {
          // Money is not confirmed yet: remember the nickname only when it is.
          this.ctx = { ...this.ctx, pending: { ...pending, learn: [...(pending.learn ?? []), req] } };
          return { ...next, ctx: this.ctx };
        }
        return withLearning({ ...next, ctx: this.ctx }, this.applyLearning([req]));
      }
      case 'create_product':
        if (p.awaiting === 'confirm') return this.createProductConfirmed(p.draft);
        return this.out('CONFIRM', 'question', this.repeatQuestion(p));
      case 'confirm_learn': {
        this.setPending(null);
        if (isLowConfidence(cmd)) return this.out('CONFIRM', 'info', this.m.notLearnedUnsure);
        const said = this.applyLearning(p.learn);
        return this.out('CONFIRM', 'success', said.join(' ') || this.m.uncertainConfirmed, { mutated: said.length > 0 });
      }
      case 'confirm_reverse': {
        this.setPending(null);
        try {
          this.data = p.target.type === 'bill' ? reverseBill(this.data, p.target.id, this.now, p.reason) : reversePayment(this.data, p.target.id, this.now);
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
    if (labels.length === 1) return this.m.checkProduct(labels[0]);
    return this.m.chooseProduct(labels.slice(0, -1).join(', '), labels[labels.length - 1]);
  }

  repeatQuestion(p: PendingAction): string {
    if (p.kind === 'need_rate') return this.m.needRate(this.itemName(p.item));
    if (p.kind === 'choose_product') return this.chooseQuestion(p.options);
    if (p.kind === 'create_product') {
      if (p.awaiting === 'name') return this.m.askProductName;
      if (p.awaiting === 'price') return this.m.askSellPrice(p.draft.name);
      if (p.awaiting === 'unit') return this.m.askUnit(p.draft.name);
    }
    if (p.kind === 'choose_customer') return this.chooseCustomerQuestion('', p.options);
    if (p.kind === 'price_kind') return this.m.priceKind(spokenAmount(p.parsed.pricePaise!), this.unitName(this.product(p.parsed.match.productId)?.unit ?? 'kg'));
    return this.m.nothingToConfirm;
  }

  cancel(): ExecOutput {
    const p = this.ctx.pending;
    this.setPending(null);
    if (p?.kind === 'confirm_customer') {
      // Not that customer: offer to add the name as heard, as before.
      if (p.command.intent === 'SAVE_SPLIT_BILL' && p.command.amountPaise) {
        this.setPending({ kind: 'create_customer', name: p.heard, phone: null, then: 'credit', split: { paidPaise: p.command.amountPaise, paidMethod: p.command.paidMethod ?? 'cash' } });
        return this.out('SAVE_SPLIT_BILL', 'question', this.m.customerNotFound(p.heard));
      }
      return this.askCreate(p.command.intent, p.heard, p.command.intent === 'SAVE_CREDIT_BILL' ? 'credit' : 'none');
    }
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
      // "ek vicks" while asked "Combiflam ya Crocin?": a different product is a new request, not option "ek".
      if (cmd.items?.some((i) => i.match.productId && i.match.score >= MATCH_CONFIDENT && !p.options.includes(i.match.productId))) return null;
      let index = cmd.intent === 'CHOOSE' ? (cmd.index ?? null) : parseChoiceIndex(cmd.normalized);
      // "Did you mean Tomato?" "haan": the one option offered.
      if (index === null && p.options.length === 1 && cmd.intent === 'CONFIRM') index = 0;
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
      const out = this.addItems({ ...cmd, intent: 'ADD_ITEM', remember: undefined }, [chosen, ...p.queue]);
      if (!cmd.remember) return out;
      // "doosra, hamesha": the words used for the shared name now mean this product in this shop.
      const said = p.learnable !== false && !isLowConfidence(cmd) && p.parsed.name
        ? this.applyLearning([{ kind: 'product_name', phrase: p.parsed.name, targetId: p.options[index] }])
        : [this.m.notLearnedUnsure];
      return { ...out, data: this.data, result: { ...out.result, message: `${out.result.message} ${said.join(' ')}`.trim() } };
    }
    if (p.kind === 'choose_customer') {
      let index = cmd.intent === 'CHOOSE' ? (cmd.index ?? null) : parseChoiceIndex(cmd.normalized);
      if (index === null) {
        // "Ramesh Kumar", "Kumar wala", "next street wala", "last 4 digits 4321": what tells them apart.
        const said = ` ${cmd.normalized.toLowerCase()} `;
        const options = p.options.map((id) => this.customer(id)!);
        const shared = new Set(options.map((c) => c.name.toLowerCase().split(' ')).reduce((a, b) => a.filter((w) => b.includes(w))));
        const hits = options.filter((c) => {
          const own = c.name.toLowerCase().split(' ').filter((w) => !shared.has(w) && w.length > 1);
          const note = (c.note ?? '').toLowerCase().split(' ').filter((w) => w.length > 2);
          const tail = c.phone ? c.phone.slice(-4) : '';
          return own.some((w) => said.includes(` ${w} `)) || note.some((w) => said.includes(` ${w} `)) || (tail !== '' && said.replace(/\s/g, '').includes(tail));
        });
        if (hits.length === 1) index = p.options.indexOf(hits[0].id);
      }
      if (index === null || index < 0 || index >= p.options.length) return null;
      const c = this.customer(p.options[index])!;
      this.setPending(null);
      return this.run({ ...p.command, customer: { name: c.name, customerId: c.id, score: 1 } });
    }
    if (p.kind === 'create_product' && p.awaiting !== 'confirm') {
      if (cmd.intent === 'CANCEL' || cmd.intent === 'CREATE_PRODUCT') return null;
      const lex = getLexicon(this.lang);
      const next = fillFromReply(p.draft, p.awaiting, foldNumbers(tokenize(cmd.normalized), lex), lex);
      return next ? this.productStep(next) : null;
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
    if (cmd.intent === 'CONFIRM') return this.confirm(cmd);
    if (cmd.intent === 'CANCEL') return this.cancel();
    if (cmd.intent === 'CHOOSE') return this.out('CHOOSE', 'info', this.m.nothingToConfirm);
    // Asking for the total does not cancel a question the app is waiting on.
    if (cmd.intent !== 'UNKNOWN' && cmd.intent !== 'BILL_TOTAL') this.setPending(null);
    switch (cmd.intent) {
      case 'ADD_ITEM':
      case 'ADD_MULTIPLE_ITEMS':
        return this.addItems(cmd, cmd.items ?? [], true);
      case 'REMOVE_ITEM':
        return this.removeItem(cmd);
      case 'UPDATE_QUANTITY':
        return this.updateQuantity(cmd);
      case 'REPLACE_ITEM':
        return this.replaceItem(cmd);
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
      case 'SAVE_UPI_BILL':
        return this.saveCash('upi');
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
      case 'REPORT_QUERY':
        return this.report(cmd);
      case 'SAVE_SPLIT_BILL':
        return this.splitBill(cmd);
      case 'CANCEL_LAST_BILL':
        return this.cancelLastBill();
      case 'GENERATE_REMINDER':
        return this.reminder(cmd);
      case 'UNDO':
        return this.undo();
      case 'CREATE_PRODUCT':
        return this.productStep(cmd.newProduct ?? { name: '', unit: null, sellPaise: null, costPaise: null, stockMilli: null });
      case 'HELP':
        return this.out('HELP', 'info', this.m.help);
      case 'BILL_TOTAL':
        return this.out('BILL_TOTAL', 'info', this.m.totalIs(this.total()), { navigate: 'billing' });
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
  heard: string,
  opts: { source?: CommandSource; confidence?: number; now?: number } = {},
): ExecOutput & { command: VoiceCommand } {
  const { data } = state;
  const products = activeProducts(data.products);
  const ctx = {
    lang: data.settings.lang,
    products,
    customers: data.customers,
    source: opts.source ?? 'text',
    confidence: opts.confidence,
    learned: data.learned,
    sales: salesCounts(data.bills),
  };
  let text = heard;
  let command = parseCommand(heard, ctx);
  // Not understood as heard: put right near-miss words from speech recognition ("कितन" → kitna) and try once more.
  // While a question is open, only same-sound fixes, so a new product's name is never changed.
  if (command.intent === 'UNKNOWN') {
    const fixed = repairTranscript(heard, { lang: data.settings.lang, products, customers: data.customers, learned: data.learned, strict: !!state.ctx?.pending });
    const again = fixed !== heard ? parseCommand(fixed, ctx) : null;
    if (again && again.intent !== 'UNKNOWN') {
      text = fixed;
      command = again;
    }
  } else if (!state.ctx?.pending) {
    // Understood, but a word was spelled oddly ("खते" for khate, read as a quantity change): when a
    // same-sound fix alone gives a different command, that is what was said.
    const fixed = repairTranscript(heard, { lang: data.settings.lang, products, customers: data.customers, learned: data.learned, strict: true, phraseWords: true });
    const again = fixed !== heard ? parseCommand(fixed, ctx) : null;
    if (again && again.intent !== 'UNKNOWN' && again.intent !== command.intent) {
      text = fixed;
      command = again;
    }
  }
  // "Sunita ka hisaab dikhao phir unke liye ek parle g jodo": two requests, run in order.
  // Only when no question is open and every part is understood; a part that asks stops the rest.
  let parts = state.ctx?.pending ? [] : splitRequests(normalize(text));
  // "Ayesha ka hisaab batao aur ek dettol unke liye jodo": a balance question, then "and" another request.
  if (parts.length <= 1 && !state.ctx?.pending && command.intent === 'CHECK_BALANCE') {
    const two = splitAtJoiner(normalize(text));
    if (two && parseCommand(two[0], ctx).intent === 'CHECK_BALANCE' && !['UNKNOWN', 'CHECK_BALANCE'].includes(parseCommand(two[1], ctx).intent)) parts = two;
  }
  if (parts.length > 1) {
    let cur: ExecState = { data, ctx: state.ctx ?? emptyContext() };
    const cmds: VoiceCommand[] = [];
    for (const p of parts) {
      const c = parseCommand(p, { ...ctx, products: activeProducts(cur.data.products), customers: cur.data.customers });
      if (c.intent === 'UNKNOWN') break;
      cmds.push(c);
    }
    if (cmds.length === parts.length) {
      let out: ExecOutput | null = null;
      const said: string[] = [];
      let mutated = false;
      for (const c of cmds) {
        out = executeCommand(cur, c, opts.now);
        cur = { data: out.data, ctx: out.ctx };
        said.push(out.result.message);
        mutated ||= out.result.mutated;
        if (out.ctx.pending || out.result.tone === 'question' || out.result.tone === 'error' || out.result.tone === 'warning') break;
      }
      return { ...out!, result: { ...out!.result, message: said.join(' '), mutated: mutated || out!.result.mutated }, command: cmds[cmds.length - 1] };
    }
  }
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
