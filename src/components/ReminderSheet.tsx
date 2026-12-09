import { useEffect, useState } from 'react';
import { Copy, MessageCircle, MessageSquareText } from 'lucide-react';
import { balanceOf } from '../domain/ledger';
import { normalizePhone, smsLink, whatsappLink } from '../domain/reminders';
import { closeReminder, savePhone, toast, useStore } from '../state/store';
import { formatMoney, getCurrencyMeta } from '../utils/money';
import { Sheet } from './ui';

/**
 * Review-and-send reminder. BillFlow never sends anything itself: it opens
 * WhatsApp or the SMS app with the text filled in, and the shopkeeper decides.
 */
export function ReminderSheet() {
  const reminder = useStore((s) => s.reminder);
  const customers = useStore((s) => s.data.customers);
  const ledger = useStore((s) => s.data.ledger);
  const settings = useStore((s) => s.data.settings);
  const currency = settings.currency ?? 'INR';
  const meta = getCurrencyMeta(currency);
  const region = settings.diasporaRegion ?? meta.region;
  const customer = reminder ? customers.find((c) => c.id === reminder.customerId) : undefined;
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    setMessage(reminder?.message ?? '');
    setPhone(customer?.phone ?? '');
  }, [reminder, customer?.phone]);

  if (!reminder || !customer) return null;
  const valid = normalizePhone(phone, region);
  const balance = balanceOf(ledger, customer.id);

  const ensurePhone = () => {
    if (valid && valid !== customer.phone) savePhone(customer.id, valid);
    return valid;
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast('Message copied.', 'success');
    } catch {
      toast('Could not copy — select the text and copy it manually.', 'error');
    }
  };

  return (
    <Sheet
      open
      onClose={closeReminder}
      eyebrow="Payment reminder"
      title={customer.name}
      testId="reminder"
      footer={
        <div className="grid grid-cols-3 gap-2">
          <a
            className={`btn btn-primary px-2 ${valid ? '' : 'pointer-events-none opacity-45'}`}
            href={valid ? whatsappLink(valid, message) : undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!valid}
            onClick={ensurePhone}
            data-testid="open-whatsapp"
          >
            <MessageCircle size={18} aria-hidden /> WhatsApp
          </a>
          <a
            className={`btn btn-outline px-2 ${valid ? '' : 'pointer-events-none opacity-45'}`}
            href={valid ? smsLink(valid, message) : undefined}
            aria-disabled={!valid}
            onClick={ensurePhone}
          >
            <MessageSquareText size={18} aria-hidden /> SMS
          </a>
          <button type="button" className="btn btn-outline px-2" onClick={copy}>
            <Copy size={18} aria-hidden /> Copy
          </button>
        </div>
      }
    >
      <p className="text-ink-2">
        Pending balance <span className="num font-medium text-ink">{formatMoney(balance, currency)}</span>
      </p>
      <label htmlFor="reminder-text" className="mt-4 block text-sm font-medium text-ink-2">
        Message — edit before sending
      </label>
      <textarea
        id="reminder-text"
        data-testid="reminder-text"
        className="field mt-1.5 min-h-40 leading-relaxed"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <label htmlFor="reminder-phone" className="mt-4 block text-sm font-medium text-ink-2">
        Mobile number
      </label>
      <input
        id="reminder-phone"
        className="field num mt-1.5"
        inputMode="tel"
        placeholder={meta.phonePlaceholder}
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        aria-invalid={phone.length > 0 && !valid}
      />
      {!valid && (
        <p className="mt-1.5 text-sm text-amber">
          {phone
            ? region === 'IN'
              ? 'Enter a valid 10-digit Indian mobile number.'
              : 'Enter a valid phone number with country code.'
            : 'No number saved. Add one to open WhatsApp or SMS, or copy the message.'}
        </p>
      )}
      <p className="mt-4 text-sm text-ink-3">Opening WhatsApp or SMS only prepares the message. Nothing is sent until you press send there, and BillFlow cannot confirm delivery.</p>
    </Sheet>
  );
}
