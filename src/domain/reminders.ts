import type { CurrencyCode, DiasporaRegion, Lang } from '../types';
import { getPack } from '../voice/languages';
import { formatMoney } from '../utils/money';

/**
 * Normalise a shop or customer phone number.
 * For India (`IN`), requires a valid 10-digit Indian mobile (accepts +91/91/0).
 * For diaspora regions, accepts international numbers (7–15 digits, optional leading `+`).
 */
export function normalizePhone(input: string | null | undefined, region: DiasporaRegion = 'IN'): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (region === 'IN') {
    let d = digits;
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : null;
  }
  if (digits.length < 7 || digits.length > 15) return null;
  return trimmed.startsWith('+') ? `+${digits}` : digits;
}

export function buildReminder(lang: Lang, name: string, amountPaise: number, shopName: string, upiId?: string | null, currency: CurrencyCode = 'INR'): string {
  const text = getPack(lang).reminder(name, formatMoney(amountPaise, currency, false), shopName || 'BillFlow');
  if (!upiId) return text;
  const label = currency === 'INR' ? 'UPI' : 'Pay';
  return `${text}\n${label}: ${upiId}`;
}

/** "shopname@okicici", "98xxxxxx10@ybl": a UPI ID (VPA). */
export function isValidUpiId(v: string): boolean {
  return /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(v.trim());
}

/** wa.me deep link. Opening it does not send anything; the shopkeeper taps send. */
export function whatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const target = !phone.startsWith('+') && digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${target}?text=${encodeURIComponent(message)}`;
}

export function smsLink(phone: string, message: string): string {
  const target = !phone.startsWith('+') && /^\d{10}$/.test(phone) ? `+91${phone}` : phone;
  return `sms:${target}?body=${encodeURIComponent(message)}`;
}
