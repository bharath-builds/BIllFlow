import type { AppData, Bill } from '../types';
import { digitalMethodLabel, formatMoney, formatQty, getCurrencyMeta, UNIT_LABEL } from '../utils/money';

/** A plain-text receipt for a saved bill, for printing or sending on WhatsApp. */
export function receiptText(data: Pick<AppData, 'bills' | 'customers' | 'products' | 'settings'>, billId: string): string | null {
  const b: Bill | undefined = data.bills.find((x) => x.id === billId);
  if (!b) return null;
  const { settings } = data;
  const currency = settings.currency ?? 'INR';
  const meta = getCurrencyMeta(currency);
  const digital = digitalMethodLabel(currency);
  const fmt = (paise: number) => formatMoney(paise, currency);
  const when = new Date(b.createdAt).toLocaleString(meta.locale, { dateStyle: 'medium', timeStyle: 'short' });
  const lines = b.items.map((i) => `${i.name}${i.variant ? ` (${i.variant})` : ''} ${formatQty(i.qtyMilli)} ${UNIT_LABEL[i.unit]} × ${fmt(i.ratePaise)} = ${fmt(i.totalPaise)}`);
  const who = data.customers.find((c) => c.id === b.customerId)?.name ?? '';
  const paid = b.split
    ? [
        ...(b.split.cashPaise ? [`Paid in cash ${fmt(b.split.cashPaise)}`] : []),
        ...(b.split.upiPaise ? [`Paid by ${digital} ${fmt(b.split.upiPaise)}`] : []),
        ...(b.split.creditPaise ? [`On account (udhaar) ${fmt(b.split.creditPaise)}: ${who}`] : []),
      ].join('\n')
    : b.method === 'upi' ? `Paid by ${digital}` : b.method === 'cash' ? 'Paid in cash' : `On account (udhaar): ${who}`;
  return [
    settings.shopName,
    ...(settings.address ? [settings.address] : []),
    ...(settings.contactPhone ? [`Ph: ${settings.contactPhone}`] : []),
    `Bill #${b.number} · ${when}`,
    '',
    ...lines,
    ...(b.discountPaise ? [`Discount −${fmt(b.discountPaise)}`] : []),
    ...(b.taxPaise ? [`Tax +${fmt(b.taxPaise)}`] : []),
    `Total ${fmt(b.totalPaise)}`,
    paid,
    ...(b.voidedAt ? ['REVERSED — this bill was cancelled.'] : []),
    '',
    'Thank you!',
  ].join('\n');
}
