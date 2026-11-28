import type { Lang } from '../types';
import { getPack } from '../voice/languages';
import { formatINR } from '../utils/money';

/**
 * Normalise an Indian mobile number to 10 digits. Accepts +91, 91 and 0
 * prefixes, spaces and dashes. Returns null when it is not a valid mobile.
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export function buildReminder(lang: Lang, name: string, amountPaise: number, shopName: string): string {
  return getPack(lang).reminder(name, formatINR(amountPaise, false), shopName || 'BillFlow');
}

/** wa.me deep link. Opening it does not send anything; the shopkeeper taps send. */
export function whatsappLink(phone: string, message: string): string {
  return `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`;
}

export function smsLink(phone: string, message: string): string {
  return `sms:+91${phone}?body=${encodeURIComponent(message)}`;
}
