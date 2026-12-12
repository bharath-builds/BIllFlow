/** How a benchmark case is scored: shared by the live benchmark and the unit regression corpus. */
import type { ExecState } from '../../../src/state/executor';
import type { AppData, Lang } from '../../../src/types';

export type Step =
  | { add: string; qty?: number }
  | { set: string; qty: number }
  | { remove: string }
  | { balance: string }
  | { credit: string }
  | { payment: string; amount: number }
  | { none: true };
export interface Case { id: string; lang: Lang; cat: string; setup?: string[]; text: string; expect: Step[] | { any: Step[][] } }
export type Outcome = 'correct' | 'partial' | 'clarify' | 'declined' | 'wrong';

const lines = (d: AppData) => {
  const m = new Map<string, number>();
  for (const i of d.draft.items) if (i.productId) m.set(i.productId, (m.get(i.productId) ?? 0) + i.qtyMilli);
  return m;
};

export function scoreCase(before: ExecState, after: ExecState, intent: string, steps: Step[]): Outcome {
  const b = lines(before.data);
  const a = lines(after.data);
  const touched = new Set([...b.keys(), ...a.keys()].filter((p) => (a.get(p) ?? 0) !== (b.get(p) ?? 0)));
  const pending = after.ctx.pending;
  const money = pending?.kind === 'confirm_credit' || pending?.kind === 'confirm_payment';
  const asked = pending && ['choose_product', 'confirm_customer', 'price_kind', 'need_rate', 'create_customer', 'create_product'].includes(pending.kind);
  const customerMoved = after.ctx.lastCustomerId !== before.ctx.lastCustomerId;
  const nothing = touched.size === 0 && !money && !asked && !(intent === 'CHECK_BALANCE' && customerMoved);

  if (steps.length === 1 && 'none' in steps[0]) return touched.size === 0 && !money ? 'correct' : 'wrong';

  const expectedProducts = new Set(steps.flatMap((s) => ('add' in s ? [s.add] : 'set' in s ? [s.set] : 'remove' in s ? [s.remove] : [])));
  const alone = steps.length === 1;
  const ok = steps.map((s) => {
    if ('add' in s) { const d = (a.get(s.add) ?? 0) - (b.get(s.add) ?? 0); return d > 0 && (s.qty === undefined || Math.abs(d - s.qty * 1000) < 1); }
    if ('set' in s) return Math.abs((a.get(s.set) ?? 0) - s.qty * 1000) < 1;
    if ('remove' in s) return (b.get(s.remove) ?? 0) > 0 && !a.get(s.remove);
    if ('balance' in s) return after.ctx.lastCustomerId === s.balance && (!alone || intent === 'CHECK_BALANCE');
    if ('credit' in s) return pending?.kind === 'confirm_credit' && pending.customerId === s.credit;
    if ('payment' in s) return pending?.kind === 'confirm_payment' && pending.customerId === s.payment && (pending.requestedPaise ?? pending.amountPaise) === s.amount * 100;
    return false;
  });
  const wantsMoney = steps.some((s) => 'credit' in s || 'payment' in s);
  const unexpected = [...touched].some((p) => !expectedProducts.has(p)) || (money && !ok.some((x, i) => x && ('credit' in steps[i] || 'payment' in steps[i]))) || (money && !wantsMoney);
  // A product line changed in the wrong amount, or a customer other than the one meant is in focus.
  const wrongAmount = steps.some((s, i) => !ok[i] && ('add' in s || 'set' in s || 'remove' in s) && touched.has('add' in s ? s.add : 'set' in s ? s.set : s.remove));
  const wantCustomers = new Set(steps.flatMap((s) => ('balance' in s ? [s.balance] : 'credit' in s ? [s.credit] : 'payment' in s ? [s.payment] : [])));
  const wrongCustomer = customerMoved && after.ctx.lastCustomerId !== null && wantCustomers.size > 0 && !wantCustomers.has(after.ctx.lastCustomerId);
  if (unexpected || wrongAmount || wrongCustomer) return 'wrong';
  if (ok.every(Boolean)) return 'correct';
  if (asked) return 'clarify';
  if (ok.some(Boolean)) return 'partial';
  return nothing ? 'declined' : 'wrong';
}

export const RANK: Outcome[] = ['correct', 'partial', 'clarify', 'declined', 'wrong'];

/**
 * The two harms that matter most, counted apart from accuracy:
 *   wrongProduct — a bill line changed that no acceptable reading asked for, or in the wrong amount
 *   wrongMoney   — a credit or payment confirmation opened that no acceptable reading asked for
 *                  (wrong customer, wrong amount, or none was asked for at all)
 * A harm counts only when every acceptable reading of the sentence would call it one.
 */
export function harms(before: ExecState, after: ExecState, alts: Step[][]): { wrongProduct: boolean; wrongMoney: boolean } {
  const b = lines(before.data);
  const a = lines(after.data);
  const touched = [...new Set([...b.keys(), ...a.keys()])].filter((p) => (a.get(p) ?? 0) !== (b.get(p) ?? 0));
  const pending = after.ctx.pending;
  const one = (steps: Step[]) => {
    const okLine = (p: string) =>
      steps.some((s) => {
        const d = (a.get(p) ?? 0) - (b.get(p) ?? 0);
        if ('add' in s && s.add === p) return d > 0 && (s.qty === undefined || Math.abs(d - s.qty * 1000) < 1);
        if ('set' in s && s.set === p) return Math.abs((a.get(p) ?? 0) - s.qty * 1000) < 1;
        if ('remove' in s && s.remove === p) return !a.get(p);
        return false;
      });
    const wrongProduct = touched.some((p) => !okLine(p));
    let wrongMoney = false;
    if (pending?.kind === 'confirm_credit') wrongMoney = !steps.some((s) => 'credit' in s && s.credit === pending.customerId);
    if (pending?.kind === 'confirm_payment') wrongMoney = !steps.some((s) => 'payment' in s && s.payment === pending.customerId && (pending.requestedPaise ?? pending.amountPaise) === s.amount * 100);
    return { wrongProduct, wrongMoney };
  };
  const all = alts.map(one);
  return { wrongProduct: all.every((h) => h.wrongProduct), wrongMoney: all.every((h) => h.wrongMoney) };
}

