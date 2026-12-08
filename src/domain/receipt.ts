import type { AppData, Bill } from '../types';
import { formatINR, formatQty, UNIT_LABEL } from '../utils/money';

/** A plain-text receipt for a saved bill, for printing or sending on WhatsApp. */
export function receiptText(data: Pick<AppData, 'bills' | 'customers' | 'products' | 'settings'>, billId: string): string | null {
  const b: Bill | undefined = data.bills.find((x) => x.id === billId);
  if (!b) return null;
  const { settings } = data;
  const when = new Date(b.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const lines = b.items.map((i) => `${i.name}${i.variant ? ` (${i.variant})` : ''} ${formatQty(i.qtyMilli)} ${UNIT_LABEL[i.unit]} × ${formatINR(i.ratePaise)} = ${formatINR(i.totalPaise)}`);
  const who = data.customers.find((c) => c.id === b.customerId)?.name ?? '';
  const paid = b.split
    ? [
        ...(b.split.cashPaise ? [`Paid in cash ${formatINR(b.split.cashPaise)}`] : []),
        ...(b.split.upiPaise ? [`Paid by UPI ${formatINR(b.split.upiPaise)}`] : []),
        ...(b.split.creditPaise ? [`On account (udhaar) ${formatINR(b.split.creditPaise)}: ${who}`] : []),
      ].join('\n')
    : b.method === 'upi' ? 'Paid by UPI' : b.method === 'cash' ? 'Paid in cash' : `On account (udhaar): ${who}`;
  return [
    settings.shopName,
    ...(settings.address ? [settings.address] : []),
    ...(settings.contactPhone ? [`Ph: ${settings.contactPhone}`] : []),
    `Bill #${b.number} · ${when}`,
    '',
    ...lines,
    ...(b.discountPaise ? [`Discount −${formatINR(b.discountPaise)}`] : []),
    `Total ${formatINR(b.totalPaise)}`,
    paid,
    ...(b.voidedAt ? ['REVERSED — this bill was cancelled.'] : []),
    '',
    'Thank you!',
  ].join('\n');
}
