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
  LIMITS,
} from '../domain/billing';
import { activeProducts, CatalogError, ownNames, productName } from '../domain/catalog';
import {
  allBalances,
  balanceOf,
  commitCashBill,
  commitCreditBill,
  commitSplitBill,
  createCustomer,
  lastBill,
  isLikelyDuplicatePayment,
  lastCommitted,
  LedgerError,
  advanceOf,
  recordPayment,
  refundAdvance,
  reverseBill,
  reversePayment,
} from '../domain/ledger';
import { addDraftProduct, fillFromReply } from '../assistant/productCreation';
import { foldNumbers } from '../voice/numbers';
import { diffPrices, stockLevels, stockOf } from '../domain/inventory';
import { lastRateInUnit, learn, LearningError, preferredUnit, salesCounts } from '../domain/learning';
import { buildReminder } from '../domain/reminders';
import { periodSummary, todaySummary } from '../domain/reports';
import { finaleMessages, type FinaleMessages } from '../voice/languages/finale';
import { turnMessages, type TurnMessages } from '../voice/languages/turns';
import { LANGUAGE_SWITCHED, NO_RECEIPT, openedScreen, RECEIPT_OPENED, STOPPED_LISTENING } from '../voice/languages/navigation';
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
import { businessOf, usesVariants, type Business } from '../domain/business';
import { convertQty, currencySymbol, formatMoney, formatQty, rateFromTotal, spokenAmount } from '../utils/money';
import { getLexicon, getPack, type Messages } from '../voice/languages';
import { findPhrase, normalize, tokenize } from '../voice/normalizer';
import { extractPhone, MATCH_CONFIDENT, matchProduct, parseChoiceIndex, parseCommand } from '../voice/parser';
import { displayName, nameFromReply } from '../voice/languages/newCustomer';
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

/**
 * A line this large is read back and needs a "haan" before it counts ("150 litre tel" is more
 * often a mis-hearing than a sale at a kirana counter). It is never refused, only checked.
 */
export const LARGE_LINE = {
  /** In milli-units of the line's own unit. */
  qtyMilli: { kg: 50_000, g: 50_000_000, l: 50_000, ml: 50_000_000, packet: 100_000, piece: 100_000, dozen: 20_000, metre: 200_000, strip: 50_000, pair: 50_000 } as Record<Unit, number>,
  totalPaise: 2_000_000, // ₹20,000 on one line
};
const COUNTED: ReadonlySet<Unit> = new Set(['packet', 'piece', 'dozen', 'strip', 'pair']);

/**
 * Clothing, medical and other shops: "neeli saree 1100" is one saree for ₹1,100, not 1,100 sarees.
 * A lone number with no unit, on a counted product, is read as the price of one when as a count it
 * would make an absurd line (over the large-line total) yet it is close to the product's own price
 * (half to three times). Kirana shops keep reading it as a quantity ("daal 2").
 */
export function priceNotCount(it: ParsedItem, product: Product | undefined, business: Business): ParsedItem {
  if (business === 'grocery' || !product?.ratePaise || it.unit !== null || it.pricePaise !== null || it.qtyMilli === null) return it;
  if (!COUNTED.has(product.unit)) return it;
  const asPrice = Math.round(it.qtyMilli / 10); // the number said, in paise
  const asCountTotal = Math.round((it.qtyMilli * product.ratePaise) / 1000);
  if (asCountTotal <= LARGE_LINE.totalPaise) return it;
  if (asPrice < product.ratePaise / 2 || asPrice > product.ratePaise * 3) return it;
  return { ...it, qtyMilli: 1000, pricePaise: asPrice, priceKind: 'total' };
}

export function isLargeLine(line: Pick<BillItem, 'qtyMilli' | 'unit' | 'totalPaise'>): boolean {
  return line.qtyMilli > LARGE_LINE.qtyMilli[line.unit] || line.totalPaise > LARGE_LINE.totalPaise;
}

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
  readonly t: TurnMessages;
  readonly now: number;
  /** How a line's numbers were worked out, for "kaise?" / "explain". */
  explainNote: string | null = null;

  constructor(state: ExecState, now: number) {
    this.data = state.data;
    this.ctx = state.ctx;
    this.m = getPack(state.data.settings.lang).messages;
    this.f = finaleMessages(state.data.settings.lang);
    this.t = turnMessages(state.data.settings.lang);
    this.now = now;
  }

  get lang() {
    return this.data.settings.lang;
  }

  get taxEnabled() {
    return Boolean(this.data.settings.taxEnabled);
  }

  get currency() {
    return this.data.settings.currency ?? 'INR';
  }

  out(intent: Intent, tone: ResultTone, message: string, extra: Partial<CommandResult> = {}): ExecOutput {
    const touched = extra.touchedItemIds?.at(-1);
    if (touched) this.ctx = { ...this.ctx, lastItemId: touched };
    return { data: this.data, ctx: this.ctx, result: { intent, tone, message, mutated: false, ...extra } };
  }

  setPending(p: PendingAction | null) {
    this.ctx = { ...this.ctx, pending: p };
  }

  total(): string {
    return spokenAmount(totalsOf(this.data.draft, this.taxEnabled).totalPaise);
  }

  product(id: string | null): Product | undefined {
    return id ? this.data.products.find((p) => p.id === id) : undefined;
  }

  itemName(item: Pick<BillItem, 'productId' | 'name'> & { variant?: string }): string {
    const p = this.product(item.productId);
    const v = item.variant ? ` (${item.variant})` : '';
    if (p) return productName(p, this.lang) + v;
    return item.name ? item.name.charAt(0).toUpperCase() + item.name.slice(1) + v : '—';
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
    | { kind: 'need_rate'; partial: Omit<BillItem, 'ratePaise' | 'totalPaise' | 'id'>; amountPaise?: number }
    | { kind: 'need_qty'; partial: Omit<BillItem, 'totalPaise' | 'id' | 'qtyMilli'>; amountPaise: number }
    | { kind: 'price_kind' } {
    if (it.preset) return { kind: 'ok', item: { ...it.preset, ...(uncertain ? { uncertain: true } : {}) } };
    const product = this.product(it.match.productId);
    it = priceNotCount(it, product, businessOf(this.data.settings.category));
    // No unit said: the unit this shop taught for the product ("doodh" = packet), if any.
    const said: Unit | null = it.unit ?? (product ? preferredUnit(this.data.learned, product.id) : null);
    // "six bananas" where bananas are sold by the dozen: six pieces, never six dozen.
    if (product?.unit === 'dozen' && it.qtyMilli !== null && (said === 'piece' || (said === null && it.qtyMilli % 1000 === 0))) {
      const pieces = { productId: product.id, name: product.name, qtyMilli: it.qtyMilli, unit: 'piece' as const, ...(uncertain ? { uncertain: true } : {}), ...(product.taxRateBp ? { taxRateBp: product.taxRateBp } : {}), ...(it.variant ? { variant: it.variant } : {}) };
      if (it.pricePaise !== null) {
        const total = it.priceKind === 'rate' ? Math.round((it.qtyMilli * it.pricePaise) / 1000) : it.pricePaise;
        return { kind: 'ok', item: { ...pieces, ratePaise: it.priceKind === 'rate' ? it.pricePaise : rateFromTotal(total, it.qtyMilli), totalPaise: total, ...(it.priceKind === 'rate' ? {} : { rateFrom: 'derived' as const }) } };
      }
      if (product.ratePaise === null) return { kind: 'need_rate', partial: pieces };
      return { kind: 'ok', item: { ...pieces, ratePaise: Math.round(product.ratePaise / 12), totalPaise: Math.round((it.qtyMilli * product.ratePaise) / 12_000) } };
    }
    const baseUnit: Unit = product?.unit ?? said ?? 'piece';
    let qtyMilli = it.qtyMilli ?? 1000;
    let unit = baseUnit;
    if (said && said !== baseUnit) {
      const converted = convertQty(qtyMilli, said, baseUnit);
      if (converted !== null) qtyMilli = converted;
      else unit = said;
    }
    const common = { productId: product?.id ?? null, name: product?.name ?? it.name, qtyMilli, unit, ...(uncertain ? { uncertain: true } : {}), ...(product?.taxRateBp ? { taxRateBp: product.taxRateBp } : {}), ...(it.variant ? { variant: it.variant } : {}) };
    // "50 ka chawal", "₹20 ka dhaniya", "fifty rupees of sugar": an amount with no quantity. The
    // amount is what the customer pays; the quantity is worked out from the shop's rate. The
    // catalogue rate is kept as it is.
    if (it.qtyMilli === null && it.pricePaise !== null && it.priceKind !== 'rate') {
      const amount = it.pricePaise;
      const rate = !product ? null : product.unit === unit ? product.ratePaise : lastRateInUnit(this.data.bills, product.id, unit);
      if (!product) {
        // Not in the catalogue: one of it for that amount, as before (no rate is learned from it).
        return { kind: 'ok', item: { ...common, qtyMilli: 1000, ratePaise: amount, totalPaise: amount, rateFrom: 'amount' } };
      }
      if (rate === null || rate === undefined || rate <= 0) return { kind: 'need_rate', partial: common, amountPaise: amount };
      return this.amountLine(common, amount, rate);
    }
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
    return { kind: 'ok', item: { ...common, ratePaise: rateFromTotal(it.pricePaise, qtyMilli), totalPaise: it.pricePaise, rateFrom: 'derived' } };
  }

  /**
   * An amount's worth at a known rate. Loose goods (kilo, litre) get the exact quantity to the gram
   * or millilitre; counted goods (packets, pieces) only when the amount buys a whole number,
   * otherwise the shopkeeper is asked how many.
   */
  amountLine(
    common: Omit<BillItem, 'id' | 'ratePaise' | 'totalPaise'>,
    amountPaise: number,
    ratePaise: number,
    rateFrom: BillItem['rateFrom'] = 'amount',
  ): { kind: 'ok'; item: Omit<BillItem, 'id'> } | { kind: 'need_qty'; partial: Omit<BillItem, 'totalPaise' | 'id' | 'qtyMilli'>; amountPaise: number } {
    const { qtyMilli: _q, ...rest } = common; // eslint-disable-line @typescript-eslint/no-unused-vars
    if (COUNTED.has(common.unit) && (amountPaise * 1000) % (ratePaise * 1000) !== 0) {
      return { kind: 'need_qty', partial: { ...rest, ratePaise }, amountPaise };
    }
    const qtyMilli = Math.max(1, Math.round((amountPaise * 1000) / ratePaise));
    this.explainNote = this.t.explainAmount(spokenAmount(amountPaise), spokenAmount(ratePaise), this.unitName(common.unit), formatQty(qtyMilli));
    return { kind: 'ok', item: { ...rest, qtyMilli, ratePaise, totalPaise: amountPaise, ...(rateFrom ? { rateFrom } : {}) } };
  }

  /** Put a resolved line on the draft. Mentioning a product already on the bill corrects that line. */
  placeItem(draft: DraftBill, line: Omit<BillItem, 'id'>): { draft: DraftBill; item: BillItem; replaced: boolean } {
    // The same product in another size or colour ("shirt XL" after "shirt M") is another line.
    const found = line.productId ? findItemByProduct(draft, line.productId) : undefined;
    const sameKind = (i: BillItem) => i.productId === line.productId && (i.variant ?? '') === (line.variant ?? '');
    const existing = found && (found.variant || line.variant) ? draft.items.find(sameKind) : found;
    if (existing) {
      const fresh = makeItem({ ...line, totalPaise: line.totalPaise });
      const item = { ...fresh, id: existing.id };
      return { draft: { ...draft, items: draft.items.map((i) => (i.id === existing.id ? item : i)) }, item, replaced: true };
    }
    const r = addDraftItem(draft, { ...line, totalPaise: line.totalPaise });
    return { ...r, replaced: false };
  }

  /** The bill's last line: what "wahi", "same" and "last wala" point to. */
  /**
   * The line "that", "nahi, 3 kilo", "ek aur" refer to: the one last added or changed (after
   * "chawal 4 kilo kar do" that is rice, even with Maggi below it). With a unit said, a line it
   * cannot apply to (kilo for a packet) is skipped for the latest one it fits.
   */
  lastLine(unit?: Unit | null): BillItem | undefined {
    const items = this.data.draft.items;
    const touched = this.ctx.lastItemId ? items.find((i) => i.id === this.ctx.lastItemId) : undefined;
    const fits = (i: BillItem) => !unit || convertQty(1000, unit, i.unit) !== null;
    if (touched && fits(touched)) return touched;
    for (let k = items.length - 1; k >= 0; k--) if (fits(items[k])) return items[k];
    return touched ?? items[items.length - 1];
  }

  /** "ek aur" / "one more": the quantity said (one if none) on top of the line already on the bill. */
  withAddedQty(it: ParsedItem, line: BillItem): ParsedItem {
    let add = it.qtyMilli ?? 1000;
    if (it.unit && it.unit !== line.unit) add = convertQty(add, it.unit, line.unit) ?? add;
    return { ...it, qtyMilli: line.qtyMilli + add, unit: line.unit };
  }

  addItems(cmd: VoiceCommand, items: ParsedItem[], offerUnitLearning = false): ExecOutput {
    if (cmd.ref === 'last') {
      // "ek aur maggi" names a line (one added by name, not in the catalogue): that line, not simply the last one.
      const line = this.lineNamedIn(cmd.normalized) ?? this.lastLine();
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
    const large: Omit<BillItem, 'id'>[] = [];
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
        if (it.match.productId && (it.match.extra?.length || it.match.confirmName)) {
          this.setPending({ kind: 'choose_product', options: [it.match.productId], parsed: it, queue, learnable: !lowConfidence, doubt: !!it.match.extra?.length });
          question = this.chooseQuestion([it.match.productId]);
          break;
        }
        const veryLow = cmd.confidence !== undefined && cmd.confidence < VERY_LOW_CONFIDENCE;
        const strongMatch = it.match.productId !== null && it.match.score >= STRONG_MATCH;
        const uncertain = veryLow || (lowConfidence && !strongMatch) || (it.match.productId !== null && it.match.score < MATCH_CONFIDENT);
        const r = this.resolveItem(it, uncertain);
        if (r.kind === 'need_rate') {
          this.setPending({ kind: 'need_rate', item: r.partial, queue, ...(r.amountPaise !== undefined ? { amountPaise: r.amountPaise } : {}) });
          question = r.amountPaise !== undefined ? this.t.needRateForAmount(this.itemName(r.partial), spokenAmount(r.amountPaise)) : this.m.needRate(this.itemName(r.partial));
          break;
        }
        if (r.kind === 'need_qty') {
          this.setPending({ kind: 'need_qty', item: r.partial, amountPaise: r.amountPaise, queue });
          question = this.t.needQty(this.itemName(r.partial), spokenAmount(r.amountPaise));
          break;
        }
        if (r.kind === 'price_kind') {
          this.setPending({ kind: 'price_kind', parsed: it, queue });
          question = this.m.priceKind(spokenAmount(it.pricePaise!), this.unitName(this.product(it.match.productId)!.unit));
          break;
        }
        // A derived rate: say how it was worked out if asked "kaise?".
        if (r.item.rateFrom === 'derived') this.explainNote = this.t.explainDerived(spokenAmount(r.item.totalPaise), formatQty(r.item.qtyMilli), this.unitName(r.item.unit), spokenAmount(r.item.ratePaise));
        // "150 litre tel": unusually large for one line, so it is checked before it counts.
        if (!r.item.uncertain && isLargeLine(r.item)) {
          r.item = { ...r.item, uncertain: true };
          large.push(r.item);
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
    const big = added.filter((a) => a.uncertain && isLargeLine(a) && large.some((l) => l.productId === a.productId && l.name === a.name && l.qtyMilli === a.qtyMilli));
    if (question) parts.push(question);
    else if (big.length && big.length === unsure.length) {
      // Only the size is in doubt: read the line back with its numbers.
      const b = big[0];
      this.setPending({ kind: 'confirm_uncertain', itemIds: unsure.map((u) => u.id), large: true });
      parts.splice(0, parts.length, this.t.largeLine(this.itemName(b), formatQty(b.qtyMilli), this.unitName(b.unit), spokenAmount(b.totalPaise)));
    } else if (unsure.length) {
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
    if (!line && !cmd.target) return this.out('REMOVE_ITEM', 'warning', this.data.draft.items.length ? this.m.whichItemRemove : this.m.billEmpty);
    if (!line) return this.out('REMOVE_ITEM', 'warning', this.m.itemNotInBill(this.itemName({ productId: cmd.target!.match.productId, name: cmd.target!.name })));
    this.data = withDraft(this.data, removeItem(this.data.draft, line.id));
    return this.out('REMOVE_ITEM', 'success', this.m.itemRemoved(this.itemName(line), this.total()), { mutated: true, navigate: 'billing' });
  }

  updateQuantity(cmd: VoiceCommand): ExecOutput {
    const target = cmd.target!;
    const line = cmd.ref === 'last' ? this.lastLine(target.unit) : this.findLine(target);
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
      if (onBill.length && cmd.correctionFirst) {
        // "nahi, chawal teen kilo": that line's quantity. "nahi, maggi" with Maggi already on the bill: nothing to change, so ask.
        if (items[0].qtyMilli !== null) return this.updateQuantity({ ...cmd, intent: 'UPDATE_QUANTITY', target: items[0], ref: undefined });
        return this.out('REPLACE_ITEM', 'question', this.m.unknown);
      }
      if (onBill.length) return this.removeItem({ ...cmd, intent: 'REMOVE_ITEM', target: items[0] }); // "lux nahi chahiye"
      // "cheeni nahi chahiye", "చక్కెర వద్దు" with no sugar on the bill: nothing to take off, and never sugar added.
      // "no milk" said without a pause is a refusal too; "no, milk" is a correction.
      if ((!cmd.correctionFirst && !/(^| )instead( |$)/.test(cmd.normalized)) || /^no [^,]+$/.test(cmd.normalized)) return this.out('REPLACE_ITEM', 'warning', this.m.itemNotInBill(this.itemName({ productId: items[0].match.productId, name: items[0].name })));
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
    const product = this.product(cmd.target?.match.productId ?? null);
    // Not on the bill, but a product in the catalogue: change its saved rate, after a yes.
    if (!line && product && !product.archivedAt && cmd.amountPaise && cmd.amountPaise > 0 && cmd.amountPaise <= LIMITS.maxRatePaise) {
      const name = productName(product, this.lang);
      if (product.ratePaise === cmd.amountPaise) return this.out('UPDATE_PRICE', 'info', this.t.priceIs(name, spokenAmount(product.ratePaise), this.unitName(product.unit)));
      this.setPending({ kind: 'confirm_rate', productId: product.id, ratePaise: cmd.amountPaise });
      return this.out('UPDATE_PRICE', 'question', this.repeatQuestion(this.ctx.pending!));
    }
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
      const before = this.data.products;
      const r = commitCashBill(this.data, this.now, method);
      this.data = r.data;
      this.setPending(null);
      const total = spokenAmount(r.bill.totalPaise);
      const msg = method === 'upi' ? this.m.upiSaved(total) : this.m.cashSaved(total);
      return this.out(intent, 'success', this.withRateNews(msg, before), { mutated: true, receiptBillId: r.bill.id });
    } catch (e) {
      if (e instanceof LedgerError && e.code === 'DUPLICATE_BILL') return this.out(intent, 'warning', this.m.alreadySaved);
      return this.out(intent, 'error', this.m.billEmpty);
    }
  }

  /** A catalogue rate a saved bill changed (a rate said on purpose) is said out loud, never silent. */
  withRateNews(msg: string, before: Product[]): string {
    const changed = this.data.products.filter((p) => {
      const old = before.find((b) => b.id === p.id);
      return old && old.ratePaise !== null && p.ratePaise !== null && old.ratePaise !== p.ratePaise;
    });
    if (!changed.length) return msg;
    const sym = currencySymbol(this.currency);
    const list = changed.map((p) => `${productName(p, this.lang)} ${sym}${spokenAmount(p.ratePaise!)}/${this.unitName(p.unit)}`).join(', ');
    return `${msg} ${this.t.rateRemembered(list)}`;
  }

  /**
   * "bas", "ho gaya", "that's all": the items are done. The total is read back and nothing is saved
   * until the shopkeeper says how it was paid ("haan" = cash, "UPI", "Ramesh ke khate mein").
   */
  finishBill(): ExecOutput {
    const draft = this.data.draft;
    if (!draft.items.length) return this.out('FINISH_BILL', 'warning', this.m.billEmpty);
    const gate = this.uncertainGate('FINISH_BILL');
    if (gate) return gate;
    const totalPaise = totalsOf(draft, this.taxEnabled).totalPaise;
    this.setPending({ kind: 'confirm_save', draftId: draft.id, fingerprint: draftFingerprint(draft), totalPaise });
    return this.out('FINISH_BILL', 'question', this.t.finishBill(spokenAmount(totalPaise), draft.items.length), { navigate: 'billing' });
  }

  /** "Ramesh ko 80 wapas diye": the shop hands back part or all of a customer's advance. Asks first. */
  refund(cmd: VoiceCommand): ExecOutput {
    const { customer, unknownName, suggested, candidates } = this.resolveCustomer(cmd);
    if (candidates) return this.askChooseCustomer(cmd, unknownName ?? '', candidates);
    if (!customer) {
      if (suggested) return this.askWhichCustomer(cmd, unknownName!, suggested);
      return this.out('RECORD_REFUND', 'question', this.m.whichCustomer);
    }
    this.remember(customer);
    const advance = advanceOf(this.data.ledger, customer.id);
    if (advance <= 0) return this.out('RECORD_REFUND', 'info', this.t.noAdvance(customer.name));
    const amount = cmd.amountPaise;
    if (amount === undefined) return this.out('RECORD_REFUND', 'question', this.m.needAmount);
    if (!Number.isInteger(amount) || amount <= 0) return this.out('RECORD_REFUND', 'error', this.m.invalid);
    if (amount > advance) return this.out('RECORD_REFUND', 'warning', this.t.refundTooMuch(customer.name, spokenAmount(advance)));
    const method = cmd.paidMethod === 'upi' ? 'upi' : 'cash';
    this.setPending({ kind: 'confirm_refund', customerId: customer.id, amountPaise: amount, method });
    return this.out('RECORD_REFUND', 'question', this.t.confirmRefund(customer.name, spokenAmount(amount), this.t.methodLabel(method), spokenAmount(advance)));
  }

  /** "pichla bill dikhao": reads the last saved bill. Changes nothing. */
  showLastBill(): ExecOutput {
    const b = lastBill(this.data);
    if (!b) return this.out('SHOW_LAST_BILL', 'info', this.t.noLastBill);
    const method = b.method === 'credit' ? (this.customer(b.customerId ?? '')?.name ?? 'udhaar') : this.t.methodLabel(b.method === 'upi' ? 'upi' : 'cash');
    const items = b.items.slice(0, 5).map((i) => `${this.itemName(i)} ${formatQty(i.qtyMilli)} ${this.unitName(i.unit)}`).join(', ') + (b.items.length > 5 ? ' …' : '');
    return this.out('SHOW_LAST_BILL', 'info', this.t.lastBill(b.number, spokenAmount(b.totalPaise), method, items), { receiptBillId: b.id });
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
    const bill = totalsOf(this.data.draft, this.taxEnabled).totalPaise;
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
    const total = totalsOf(this.data.draft, this.taxEnabled).totalPaise;
    if (cmd.statedTotalPaise && cmd.statedTotalPaise !== total)
      return this.out(intent, 'warning', this.f.statedTotalMismatch(spokenAmount(cmd.statedTotalPaise), spokenAmount(total)), { navigate: 'billing' });
    // "aadha cash, aadha udhaar": half the bill now (the confirmation says both amounts).
    const paid = cmd.paidHalf ? Math.floor(total / 2) : cmd.amountPaise;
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
    const total = totalsOf(this.data.draft, this.taxEnabled).totalPaise;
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
      upi: [s.upiReceivedPaise, s.upiBillCount + (s.upiRepaymentsPaise ? 1 : 0)],
      credit: [s.creditSalesPaise, s.creditBillCount],
      repayments: [s.repaymentsPaise, s.repaymentCount],
      outstanding: [s.outstandingPaise, 1],
    };
    const [amount, count] = figures[metric];
    // No record: say so; never make up a number.
    const msg = amount === 0 && (count === 0 || metric === 'outstanding') ? this.f.reportEmpty(metric, period) : this.f.report(metric, period, spokenAmount(amount), count);
    return this.out('REPORT_QUERY', 'info', msg, { navigate: metric === 'outstanding' ? 'customers' : 'transactions' });
  }

  /** "doodh ka rate kya hai", "price of rice", "do kilo cheeni kitne ki": read the rate out; the bill is not touched. */
  priceQuery(cmd: VoiceCommand): ExecOutput {
    const p = this.product(cmd.target?.match.productId ?? null);
    if (!p) return this.out('PRICE_QUERY', 'error', this.m.unknown);
    const name = productName(p, this.lang);
    const line = this.findLine(cmd.target);
    if (line) {
      return this.out('PRICE_QUERY', 'info', this.t.priceOnBill(name, formatQty(line.qtyMilli), this.unitName(line.unit), spokenAmount(line.totalPaise), spokenAmount(line.ratePaise)), {
        touchedItemIds: [line.id],
      });
    }
    if (!p.ratePaise) return this.out('PRICE_QUERY', 'info', this.t.noRate(name));
    const qty = cmd.target?.qtyMilli ?? null;
    const unit = cmd.target?.unit ?? (p.unit === 'dozen' && qty !== null && qty % 1000 === 0 ? 'piece' : p.unit);
    const inProductUnit = qty === null ? null : convertQty(qty, unit, p.unit);
    if (qty !== null && inProductUnit !== null && inProductUnit !== 1000) {
      const total = unit === 'piece' && p.unit === 'dozen' ? Math.round((p.ratePaise * qty) / 12_000) : Math.round((p.ratePaise * inProductUnit) / 1000);
      return this.out('PRICE_QUERY', 'info', this.t.priceFor(name, formatQty(qty), this.unitName(unit), spokenAmount(total)));
    }
    return this.out('PRICE_QUERY', 'info', this.t.priceIs(name, spokenAmount(p.ratePaise), this.unitName(p.unit)));
  }

  /** "who owes me the most", "best sellers", "stock of rice", "low stock": read from the books, nothing changes. */
  insight(cmd: VoiceCommand): ExecOutput {
    const kind = cmd.insight ?? 'top_debtors';
    if (kind === 'top_debtors') {
      const owing = [...allBalances(this.data)].filter(([, bal]) => bal > 0).sort((a, b) => b[1] - a[1]);
      if (!owing.length) return this.out('INSIGHT', 'info', this.t.noDebtors, { navigate: 'customers' });
      const list = owing
        .slice(0, 3)
        .map(([id, bal]) => `${this.customer(id)?.name ?? '—'} ${spokenAmount(bal)}`)
        .join(', ');
      const total = owing.reduce((sum, [, bal]) => sum + bal, 0);
      return this.out('INSIGHT', 'info', this.t.topDebtors(list, spokenAmount(total)), { navigate: 'customers' });
    }
    if (kind === 'top_products') {
      const since = this.now - 30 * 86_400_000;
      const counts = salesCounts(this.data.bills.filter((b) => b.createdAt >= since));
      const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3);
      if (!top.length) return this.out('INSIGHT', 'info', this.t.noSales);
      const list = top.map(([id, n]) => `${this.itemName({ productId: id, name: '' })} (${n})`).join(', ');
      return this.out('INSIGHT', 'info', this.t.topProducts(list), { navigate: 'products' });
    }
    const tracked = activeProducts(this.data.products).filter((x) => x.trackStock);
    if (kind === 'stock') {
      const p = this.product(cmd.target?.match.productId ?? null);
      if (!p) return this.out('INSIGHT', 'error', this.m.unknown);
      const name = productName(p, this.lang);
      if (!p.trackStock) return this.out('INSIGHT', 'info', this.t.stockNotTracked(name));
      return this.out('INSIGHT', 'info', this.t.stockLeft(name, formatQty(Math.max(0, stockOf(this.data.movements, p.id))), this.unitName(p.unit)), { navigate: 'products' });
    }
    if (!tracked.length) return this.out('INSIGHT', 'info', this.t.noStockTracked);
    const levels = stockLevels(this.data.movements);
    const low = tracked.filter((x) => (levels.get(x.id) ?? 0) <= (x.minStockMilli ?? 0));
    if (!low.length) return this.out('INSIGHT', 'info', this.t.noLowStock, { navigate: 'products' });
    const list = low
      .slice(0, 5)
      .map((x) => `${productName(x, this.lang)} ${formatQty(Math.max(0, levels.get(x.id) ?? 0))} ${this.unitName(x.unit)}`)
      .join(', ');
    return this.out('INSIGHT', 'info', this.t.lowStock(list), { navigate: 'products' });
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
    // "usne 500 diye", "he gave me 100": the customer just talked about (the question says the name before
    // anything is saved). With no one talked about yet, a pronoun is never a new customer's name.
    if (cmd.byPronoun) {
      const last = this.ctx.lastCustomerId ? this.customer(this.ctx.lastCustomerId) : undefined;
      const { customer: named } = cmd.customer?.customerId ? this.resolveCustomer(cmd) : { customer: undefined };
      const who = named ?? last;
      return this.payment({ ...cmd, byPronoun: false, customer: who ? { name: who.name, customerId: who.id, score: 1 } : undefined });
    }
    const { customer, unknownName, suggested, candidates } = this.resolveCustomer(cmd);
    if (candidates) return this.askChooseCustomer(cmd, unknownName ?? '', candidates);
    if (!customer) {
      if (suggested) return this.askWhichCustomer(cmd, unknownName!, suggested);
      if (unknownName) return this.askCreate('RECORD_PAYMENT', unknownName, 'none');
      // "500 ka note diya" at the counter: the customer paid this bill; say the change, then ask as at checkout.
      const draft = this.data.draft;
      const totalPaise = draft.items.length ? totalsOf(draft, this.taxEnabled).totalPaise : 0;
      if (totalPaise > 0 && cmd.amountPaise !== undefined && cmd.amountPaise >= totalPaise && cmd.paidMethod !== 'upi') {
        const gate = this.uncertainGate('FINISH_BILL');
        if (gate) return gate;
        this.setPending({ kind: 'confirm_save', draftId: draft.id, fingerprint: draftFingerprint(draft), totalPaise });
        return this.out('FINISH_BILL', 'question', this.t.changeDue(spokenAmount(cmd.amountPaise), spokenAmount(totalPaise), spokenAmount(cmd.amountPaise - totalPaise)), { navigate: 'billing' });
      }
      return this.out('RECORD_PAYMENT', 'question', this.m.whichCustomer);
    }
    this.remember(customer);
    const amount = cmd.amountPaise;
    if (amount === undefined) return this.out('RECORD_PAYMENT', 'question', this.m.needAmount);
    if (!Number.isInteger(amount) || amount <= 0) return this.out('RECORD_PAYMENT', 'error', this.m.invalid);
    const bal = balanceOf(this.data.ledger, customer.id);
    if (bal <= 0) return this.out('RECORD_PAYMENT', 'warning', this.m.noBalance(customer.name));
    // Far above what is owed ("50 crore", a misheard number): refused outright, never turned into another amount.
    if (amount > Math.max(2 * bal, bal + 100_000)) return this.out('RECORD_PAYMENT', 'error', this.m.paymentTooLarge(customer.name, spokenAmount(amount), spokenAmount(bal)));
    if (amount > bal) {
      this.setPending({ kind: 'confirm_payment', customerId: customer.id, amountPaise: bal, requestedPaise: amount, duplicate: false, method: cmd.paidMethod === 'upi' ? 'upi' : 'cash' });
      return this.out('RECORD_PAYMENT', 'warning', this.m.overpayment(customer.name, spokenAmount(bal)));
    }
    const duplicate = isLikelyDuplicatePayment(this.data, customer.id, amount, this.now);
    const method = cmd.paidMethod === 'upi' ? 'upi' : 'cash';
    this.setPending({ kind: 'confirm_payment', customerId: customer.id, amountPaise: amount, requestedPaise: amount, duplicate, method });
    const msg = duplicate
      ? this.m.duplicatePayment(customer.name, spokenAmount(amount))
      : this.m.confirmPayment(customer.name, spokenAmount(amount), spokenAmount(bal - amount));
    // The way it came in is said back, so the day's cash and UPI add up.
    return this.out('RECORD_PAYMENT', duplicate ? 'warning' : 'question', `${msg} ${this.t.paymentBy(this.t.methodLabel(method))}`);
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
      reminder: { customerId: customer.id, message: buildReminder(this.lang, customer.name, bal, this.data.settings.shopName, this.data.settings.upiId, this.data.settings.currency) },
    });
  }

  createCustomerCmd(cmd: VoiceCommand): ExecOutput {
    const name = cmd.customer?.name;
    if (!name) {
      // "Naya customer banao": ask the name, and take the next answer as it.
      this.setPending({ kind: 'need_customer_name', phone: cmd.phone ?? null });
      return this.out('CREATE_CUSTOMER', 'question', this.t.askCustomerName);
    }
    return this.openKhata(name, cmd.phone ?? null);
  }

  /**
   * Add the customer and open their khata. With a bill on the counter, it then asks (with the
   * usual previous / this bill / new balance) whether to put that bill on the new khata.
   */
  openKhata(name: string, phone: string | null): ExecOutput {
    try {
      const r = createCustomer(this.data, name, phone, this.now);
      this.data = r.data;
      this.remember(r.customer);
      const opened = this.t.khataOpened(r.customer.name);
      if (this.data.draft.items.length) {
        const next = this.askCreditConfirm(r.customer);
        return { ...next, result: { ...next.result, intent: 'CREATE_CUSTOMER', message: `${this.m.customerCreated(r.customer.name)} ${next.result.message}`, mutated: true } };
      }
      return this.out('CREATE_CUSTOMER', 'success', opened, { mutated: true });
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
      return `Bill #${b.number} (${formatMoney(b.totalPaise, this.currency)})`;
    }
    const p = this.data.payments.find((x) => x.id === id)!;
    return `${this.customer(p.customerId)?.name ?? ''} payment (${formatMoney(p.amountPaise, this.currency)})`;
  }

  requestReverse(type: 'bill' | 'payment', id: string): ExecOutput {
    this.setPending({ kind: 'confirm_reverse', target: { type, id } });
    return this.out('UNDO', 'question', this.m.confirmReverse(this.describeTarget(type, id)));
  }

  confirm(cmd: VoiceCommand): ExecOutput {
    const p = this.ctx.pending;
    // "done", "ok", "haan" with items on the bill and nothing asked: read the total and ask how it
    // was paid. A yes on its own never saves a bill.
    if (!p && this.data.draft.items.length) {
      const o = this.finishBill();
      return { ...o, result: { ...o.result, intent: 'CONFIRM' } };
    }
    if (!p) return this.out('CONFIRM', 'info', this.m.nothingToConfirm);
    const withLearning = (o: ExecOutput, said: string[]): ExecOutput =>
      said.length ? { ...o, data: this.data, result: { ...o.result, message: `${o.result.message} ${said.join(' ')}`, mutated: true } } : o;
    switch (p.kind) {
      case 'confirm_rate': {
        this.setPending(null);
        const before = this.data.products;
        const products = before.map((x) => (x.id === p.productId ? { ...x, ratePaise: p.ratePaise, updatedAt: this.now } : x));
        const changed = products.find((x) => x.id === p.productId);
        if (!changed) return this.out('UPDATE_PRICE', 'error', this.m.invalid);
        this.data = { ...this.data, products, priceHistory: [...this.data.priceHistory, ...diffPrices(before, products, 'manual', this.now)] };
        return this.out('UPDATE_PRICE', 'success', this.t.rateChanged(productName(changed, this.lang), spokenAmount(p.ratePaise), this.unitName(changed.unit)), { mutated: true, navigate: 'products' });
      }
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
          const before = this.data.products;
          const r = commitCreditBill(this.data, p.customerId, this.now, p.draftId);
          this.data = r.data;
          const c = this.customer(p.customerId)!;
          // A nickname confirmed on the way here is saved only now that the money action is confirmed.
          const said = this.applyLearning(p.learn);
          return withLearning(this.out('SAVE_CREDIT_BILL', 'success', this.withRateNews(this.m.creditSaved(c.name, spokenAmount(r.bill.totalPaise), spokenAmount(r.balancePaise)), before), {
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
          if (!c || !this.data.draft.items.length || p.paidPaise >= totalsOf(this.data.draft, this.taxEnabled).totalPaise) return this.out('CONFIRM', 'warning', this.m.billChanged);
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
          const r = recordPayment(this.data, p.customerId, p.amountPaise, this.now, p.method ?? 'cash');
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
          // A reversed udhaar bill that was already (partly) repaid leaves the customer with an advance: say so.
          const bill = p.target.type === 'bill' ? this.data.bills.find((b) => b.id === p.target.id) : undefined;
          const c = bill?.customerId ? this.customer(bill.customerId) : undefined;
          const adv = c ? advanceOf(this.data.ledger, c.id) : 0;
          const note = c && adv > 0 ? ` ${this.t.advanceNote(c.name, spokenAmount(adv))}` : '';
          return this.out('UNDO', 'success', `${this.m.reversed}${note}`, { mutated: true });
        } catch {
          return this.out('UNDO', 'warning', this.m.nothingToUndo);
        }
      }
      case 'confirm_save': {
        this.setPending(null);
        if (p.draftId !== this.data.draft.id) return this.out('CONFIRM', 'warning', this.m.alreadySaved);
        if (p.fingerprint !== draftFingerprint(this.data.draft)) {
          // The bill changed after the total was read: read the new total and ask again.
          if (!this.data.draft.items.length) return this.out('CONFIRM', 'warning', this.m.billEmpty);
          const again = this.finishBill();
          return { ...again, result: { ...again.result, message: `${this.m.billChanged} ${again.result.message}` } };
        }
        return this.saveCash('cash');
      }
      case 'confirm_refund': {
        this.setPending(null);
        try {
          const r = refundAdvance(this.data, p.customerId, p.amountPaise, this.now, p.method);
          this.data = r.data;
          const c = this.customer(p.customerId)!;
          return this.out('RECORD_REFUND', 'success', this.t.refundSaved(c.name, spokenAmount(p.amountPaise), this.t.methodLabel(p.method), spokenAmount(Math.max(0, -r.balancePaise))), { mutated: true, navigate: `customers/${c.id}` });
        } catch (e) {
          if (e instanceof LedgerError && e.code === 'REFUND_TOO_MUCH') {
            const c = this.customer(p.customerId);
            return this.out('RECORD_REFUND', 'warning', this.t.refundTooMuch(c?.name ?? '', spokenAmount(advanceOf(this.data.ledger, p.customerId))));
          }
          return this.out('RECORD_REFUND', 'error', this.m.invalid);
        }
      }
      default:
        // Questions that need an answer, not a yes.
        return this.out('CONFIRM', 'question', this.repeatQuestion(p));
    }
  }

  /** "Sona Masoori ₹60 ya Basmati ₹120? Kaun sa?" — names with the shop's price, so similar products can be told apart. */
  chooseQuestion(options: string[]): string {
    const sym = currencySymbol(this.currency);
    const labels = options.map((id) => {
      const p = this.product(id);
      const name = this.itemName({ productId: id, name: p?.name ?? '' });
      return p?.ratePaise != null ? `${name} ${sym}${spokenAmount(p.ratePaise)}` : name;
    });
    if (labels.length === 1) return this.m.checkProduct(labels[0]);
    return this.m.chooseProduct(labels.slice(0, -1).join(', '), labels[labels.length - 1]);
  }

  repeatQuestion(p: PendingAction): string {
    if (p.kind === 'confirm_rate') {
      const x = this.product(p.productId);
      return this.t.confirmRate(x ? productName(x, this.lang) : '—', x?.ratePaise ? spokenAmount(x.ratePaise) : '0', spokenAmount(p.ratePaise), this.unitName(x?.unit ?? 'piece'));
    }
    if (p.kind === 'need_rate') return p.amountPaise !== undefined ? this.t.needRateForAmount(this.itemName(p.item), spokenAmount(p.amountPaise)) : this.m.needRate(this.itemName(p.item));
    if (p.kind === 'need_qty') return this.t.needQty(this.itemName(p.item), spokenAmount(p.amountPaise));
    if (p.kind === 'confirm_save') return this.t.finishBill(spokenAmount(p.totalPaise), this.data.draft.items.length);
    if (p.kind === 'choose_product') return this.chooseQuestion(p.options);
    if (p.kind === 'create_product') {
      if (p.awaiting === 'name') return this.m.askProductName;
      if (p.awaiting === 'price') return this.m.askSellPrice(p.draft.name);
      if (p.awaiting === 'unit') return this.m.askUnit(p.draft.name);
    }
    if (p.kind === 'choose_customer') return this.chooseCustomerQuestion('', p.options);
    if (p.kind === 'need_customer_name') return this.t.askCustomerName;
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
      // "add one more maggi" while asked Maggi's rate: the rate is still needed. Asked again, instead of
      // reading "one more" as more of the bill's last line (it used to add a kilo of rice).
      const asked = p.item.name.trim().toLowerCase();
      if (asked && cmd.amountPaise === undefined && cmd.ref === 'last' && ` ${cmd.normalized} `.includes(` ${asked} `)) {
        return this.out('ADD_ITEM', 'question', this.repeatQuestion(p));
      }
      if (cmd.intent === 'CHOOSE' || (cmd.intent === 'UNKNOWN' && cmd.amountPaise !== undefined)) {
        const kind = cmd.priceKind ?? 'rate';
        const amount = cmd.amountPaise!;
        if (!amount || amount <= 0) return this.out('UPDATE_PRICE', 'error', this.m.invalid);
        if (p.amountPaise !== undefined) {
          // "50 ka dhaniya" → "rate?" → "200 kilo": the rate said now, the quantity is 50 rupees' worth.
          // The rate was said on purpose, so the catalogue learns it when the bill is saved.
          const r = this.amountLine({ ...p.item }, p.amountPaise, amount, undefined);
          this.setPending(null);
          if (r.kind === 'need_qty') {
            this.setPending({ kind: 'need_qty', item: r.partial, amountPaise: r.amountPaise, queue: p.queue });
            return this.out('ADD_ITEM', 'question', this.t.needQty(this.itemName(r.partial), spokenAmount(r.amountPaise)));
          }
          return this.addItems({ ...cmd, intent: 'ADD_ITEM' }, [this.presetItem(cmd, r.item), ...p.queue]);
        }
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
    if (p.kind === 'need_qty') {
      // "₹25 mein kitne?" → "do" / "2" / "2 packet": that many, for the amount said.
      const said = cmd.items?.find((i) => i.qtyMilli !== null && (!i.match.productId || i.match.productId === p.item.productId));
      let qty = said?.qtyMilli ?? (cmd.ref === 'last' ? (cmd.target?.qtyMilli ?? null) : null);
      if (qty === null && cmd.intent === 'UNKNOWN' && cmd.amountPaise !== undefined && cmd.amountPaise % 100 === 0) qty = (cmd.amountPaise / 100) * 1000;
      if (qty === null) {
        // A number word on its own ("do", "teen", "రెండు"): "do" is "give" elsewhere, but here it can only be two.
        const lex = getLexicon(this.lang);
        const w = tokenize(cmd.normalized);
        if (w.length === 1 && lex.numbers.has(w[0])) qty = lex.numbers.get(w[0])! * 1000;
      }
      if (qty === null || cmd.negativeAmount) return null;
      if (qty <= 0 || qty > LIMITS.maxQtyMilli) return this.out('ADD_ITEM', 'error', this.m.invalid);
      this.setPending(null);
      const line: Omit<BillItem, 'id'> = { ...p.item, qtyMilli: qty, ratePaise: rateFromTotal(p.amountPaise, qty), totalPaise: p.amountPaise, rateFrom: 'amount' };
      return this.addItems({ ...cmd, intent: 'ADD_ITEM' }, [this.presetItem(cmd, line), ...p.queue]);
    }
    if (p.kind === 'choose_product') {
      // "ek vicks" while asked "Combiflam ya Crocin?": a different product is a new request, not option "ek".
      if (cmd.items?.some((i) => i.match.productId && i.match.score >= MATCH_CONFIDENT && !p.options.includes(i.match.productId))) return null;
      // "change dal to 1 kg" while asked "Did you mean Milk?": a command about another product is that
      // command, not option "1". (It used to add 2 litre milk.)
      if (cmd.target?.match.productId && cmd.target.match.score >= MATCH_CONFIDENT && !p.options.includes(cmd.target.match.productId)) return null;
      const mayPick = cmd.intent === 'CHOOSE' || cmd.intent === 'CONFIRM' || cmd.intent === 'UNKNOWN' || cmd.intent === 'ADD_ITEM' || cmd.intent === 'ADD_MULTIPLE_ITEMS';
      if (!mayPick) return null;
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
    if (p.kind === 'need_customer_name') {
      // A new request, a cancel, or a question about the conversation is handled as itself.
      if (cmd.intent === 'CANCEL' || cmd.intent === 'CREATE_CUSTOMER' || (KEEPS_QUESTION.has(cmd.intent) && cmd.intent !== 'UNKNOWN')) return null;
      const phone = cmd.phone ?? extractPhone(cmd.normalized) ?? extractPhone(cmd.normalized.replace(/(\d)\s+(?=\d)/g, "$1"));
      const withoutPhone = phone ? cmd.normalized.replace(/(\d)\s+(?=\d)/g, '$1').replace(phone, ' ') : cmd.normalized;
      // A name is a few words with no amount in it. "Daal 2 kilo", "Ramesh ne 200 diye" are commands, not names.
      const hasAmount = /\d/.test(withoutPhone.replace(/\+?91/, ''));
      const nameLike = cmd.intent === 'UNKNOWN' || cmd.intent === 'CONFIRM' || ((cmd.intent === 'ADD_ITEM' || cmd.intent === 'CHECK_BALANCE') && !hasAmount);
      if (!nameLike || hasAmount) return null;
      const said = nameFromReply(withoutPhone);
      if (!said) return this.out('CREATE_CUSTOMER', 'question', this.t.askCustomerName);
      this.setPending(null);
      return this.openKhata(displayName(said), phone ?? p.phone);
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

  /** A follow-up answer turned into a finished line, placed by addItems like any other. */
  presetItem(cmd: VoiceCommand, line: Omit<BillItem, 'id'>): ParsedItem {
    return { raw: cmd.raw, name: line.name, match: { productId: line.productId, score: 1, alternatives: [] }, qtyMilli: line.qtyMilli, unit: line.unit, pricePaise: line.totalPaise, priceKind: 'total', preset: line };
  }

  run(cmd: VoiceCommand): ExecOutput {
    // "-50", "minus 50": refused before anything else reads the number.
    if (cmd.negativeAmount) return this.out('UNKNOWN', 'error', this.t.negative);
    // "wo nahi chahiye" while a question is open: the thing being asked about, not the last line.
    if (cmd.refusal && this.ctx.pending) return this.cancel();
    const answered = this.followUp(cmd);
    if (answered) return answered;
    if (cmd.intent === 'CONFIRM') return this.confirm(cmd);
    if (cmd.intent === 'CANCEL') return this.cancel();
    if (cmd.intent === 'CHOOSE') return this.out('CHOOSE', 'info', this.m.nothingToConfirm);
    // Asking for the total, a repeat, a greeting or the last bill does not cancel a question the app is waiting on.
    if (!KEEPS_QUESTION.has(cmd.intent)) this.setPending(null);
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
      case 'FINISH_BILL':
        return this.finishBill();
      case 'RECORD_REFUND':
        return this.refund(cmd);
      case 'SHOW_LAST_BILL':
        return this.showLastBill();
      case 'REPEAT':
        return this.out('REPEAT', 'info', this.ctx.lastReply ?? this.t.nothingToRepeat, { keepReply: true });
      case 'EXPLAIN':
        return this.out('EXPLAIN', 'info', this.ctx.lastExplain ? this.t.explain(this.ctx.lastExplain) : this.ctx.lastReply ? this.t.explain(this.ctx.lastReply) : this.t.nothingToExplain, { keepReply: true });
      case 'GREETING':
        return this.out('GREETING', 'info', this.t.greeting);
      case 'THANKS':
        return this.out('THANKS', 'info', this.t.thanks);
      case 'PAUSE':
        return this.out('PAUSE', 'info', this.t.paused);
      case 'STOP_LISTENING':
        return this.out('STOP_LISTENING', 'info', STOPPED_LISTENING[this.data.settings.lang], { stopListening: true });
      case 'NAVIGATE':
        return this.out('NAVIGATE', 'info', openedScreen(this.data.settings.lang, cmd.screen ?? 'home'), { navigate: cmd.screen ?? 'home' });
      case 'SET_LANGUAGE': {
        const lang = cmd.switchLang ?? this.data.settings.lang;
        this.data = { ...this.data, settings: { ...this.data.settings, lang } };
        return this.out('SET_LANGUAGE', 'success', LANGUAGE_SWITCHED[lang]);
      }
      case 'SHOW_RECEIPT': {
        const b = lastBill(this.data);
        if (!b) return this.out('SHOW_RECEIPT', 'info', NO_RECEIPT[this.data.settings.lang]);
        return this.out('SHOW_RECEIPT', 'info', RECEIPT_OPENED[this.data.settings.lang](b.number), { openReceipt: b.id });
      }
      case 'CONTINUE': {
        const d = this.data.draft;
        if (this.ctx.pending) return this.out('CONTINUE', 'question', this.repeatQuestion(this.ctx.pending));
        return this.out('CONTINUE', 'info', this.t.continued(d.items.length ? this.total() : null, d.items.length));
      }
      case 'UNSUPPORTED':
        return this.out('UNSUPPORTED', 'info', this.t.unsupported(cmd.unsupported ?? 'other'));
      case 'PRICE_QUERY':
        return this.priceQuery(cmd);
      case 'INSIGHT':
        return this.insight(cmd);
      case 'BILL_TOTAL': {
        const lines = this.data.draft.items;
        if (!cmd.listItems || !lines.length) return this.out('BILL_TOTAL', 'info', lines.length || !cmd.listItems ? this.m.totalIs(this.total()) : this.m.billEmpty, { navigate: 'billing' });
        const said = lines.map((l) => `${this.itemName(l)} ${formatQty(l.qtyMilli)} ${this.unitName(l.unit)}`).join(', ');
        return this.out('BILL_TOTAL', 'info', `${said}. ${this.m.totalIs(this.total())}`, { navigate: 'billing' });
      }
      default:
        // Unknown input never touches financial records.
        return this.out('UNKNOWN', 'error', this.m.unknown);
    }
  }
}

/** Execute an already-structured command (voice, text, demo chip or manual button). */
export function executeCommand(state: ExecState, cmd: VoiceCommand, now = Date.now()): ExecOutput {
  const exec = new Exec(state, now);
  return remembered(exec.run(cmd), exec.explainNote);
}

/** Intents that leave an open question open. */
const KEEPS_QUESTION: ReadonlySet<Intent> = new Set(['UNKNOWN', 'BILL_TOTAL', 'REPEAT', 'EXPLAIN', 'GREETING', 'THANKS', 'PAUSE', 'CONTINUE', 'SHOW_LAST_BILL', 'HELP', 'UNSUPPORTED', 'PRICE_QUERY', 'INSIGHT', 'NAVIGATE', 'SHOW_RECEIPT', 'STOP_LISTENING']);

/** Keep the reply (for "dobara bolo") and how the numbers were worked out (for "kaise?"). */
function remembered(out: ExecOutput, explain: string | null): ExecOutput {
  const { keepReply, ...result } = out.result;
  if (keepReply) return { ...out, result };
  return { ...out, result, ctx: { ...out.ctx, lastReply: result.message, ...(explain ? { lastExplain: explain } : result.mutated ? { lastExplain: undefined } : {}) } };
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
    variants: usesVariants(businessOf(data.settings.category)),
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
  } else if (!state.ctx?.pending && command.intent !== 'UNSUPPORTED' && !command.refusal) {
    // (A request BillFlow does not do stays that: its words are never re-spelled into a product.)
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
      const message = said.join(' ');
      return { ...out!, ctx: { ...out!.ctx, lastReply: message }, result: { ...out!.result, message, mutated: mutated || out!.result.mutated }, command: cmds[cmds.length - 1] };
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
