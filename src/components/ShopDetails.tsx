import { useState, type FormEvent } from 'react';
import { isValidUpiId, normalizePhone } from '../domain/reminders';
import { toast, updateSettings, useStore } from '../state/store';
import type { CurrencyCode } from '../types';
import { CURRENCY_ORDER, CURRENCIES, getCurrencyMeta } from '../utils/money';
import { Toggle } from './ui';

/** Shop name, region/currency, owner, address, contact and digital payment handle. */
export function ShopDetails() {
  const s = useStore((st) => st.data.settings);
  const [form, setForm] = useState({
    shopName: s.shopName,
    ownerName: s.ownerName ?? '',
    currency: (s.currency ?? 'INR') as CurrencyCode,
    address: s.address ?? '',
    contactPhone: s.contactPhone ?? '',
    contactEmail: s.contactEmail ?? '',
    upiId: s.upiId ?? '',
    taxEnabled: Boolean(s.taxEnabled),
  });
  const [error, setError] = useState<string | null>(null);
  const meta = getCurrencyMeta(form.currency);
  const field = (key: 'shopName' | 'ownerName' | 'address' | 'contactPhone' | 'contactEmail' | 'upiId') => ({
    value: form[key],
    onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });

  const save = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const shopName = form.shopName.trim();
    if (!shopName) return setError('Enter the shop name.');
    const phone = form.contactPhone.trim() ? normalizePhone(form.contactPhone, meta.region) : null;
    if (form.contactPhone.trim() && !phone) {
      return setError(meta.region === 'IN' ? 'Enter a valid 10-digit Indian mobile number.' : 'Enter a valid phone number with country code.');
    }
    const email = form.contactEmail.trim().toLowerCase() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Enter a valid email address.');
    const upi = form.upiId.trim() || null;
    if (meta.region === 'IN' && upi && !isValidUpiId(upi)) return setError('Enter a UPI ID like shopname@okicici.');
    updateSettings({
      shopName,
      ownerName: form.ownerName.trim() || undefined,
      currency: form.currency,
      diasporaRegion: meta.region,
      address: form.address.trim() || null,
      contactPhone: phone,
      contactEmail: email,
      upiId: upi,
      taxEnabled: form.taxEnabled,
    });
    toast('Shop details saved.', 'success');
  };

  const row = 'block text-sm font-medium text-ink-2';
  return (
    <form onSubmit={save} className="mt-4 grid gap-4 md:grid-cols-2" data-testid="shop-details">
      <label className={row}>
        Shop name
        <input id="settings-shop" className="field mt-1.5" maxLength={40} required {...field('shopName')} />
      </label>
      <label className={row}>
        Owner name
        <input className="field mt-1.5" maxLength={60} autoComplete="name" {...field('ownerName')} />
      </label>
      <label className={`${row} md:col-span-2`}>
        Region & currency
        <select
          id="settings-currency"
          className="field mt-1.5"
          value={form.currency}
          onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
          data-testid="settings-currency"
        >
          {CURRENCY_ORDER.map((code) => {
            const c = CURRENCIES[code];
            return (
              <option key={code} value={code}>
                {c.regionLabel} — {c.symbol.trim()} {c.label}
              </option>
            );
          })}
        </select>
        <span className="mt-1 block text-xs font-normal text-ink-3">Formats prices, bills and receipts for India or Indian diaspora stores abroad.</span>
      </label>
      <label className={`${row} md:col-span-2`}>
        Address
        <input className="field mt-1.5" maxLength={160} autoComplete="street-address" {...field('address')} />
      </label>
      <label className={row}>
        Shop phone
        <input className="field num mt-1.5" inputMode="tel" autoComplete="tel" placeholder={meta.phonePlaceholder} {...field('contactPhone')} />
      </label>
      <label className={row}>
        Email
        <input className="field mt-1.5" type="email" inputMode="email" autoComplete="email" {...field('contactEmail')} />
      </label>
      <label className={`${row} md:col-span-2`}>
        {meta.region === 'IN' ? 'UPI ID for payment reminders' : `${meta.digitalPayLabel} handle for reminders (optional)`}
        <input className="field mt-1.5" placeholder={meta.digitalPayHint} autoCapitalize="none" spellCheck={false} {...field('upiId')} data-testid="settings-upi" />
        <span className="mt-1 block text-xs font-normal text-ink-3">Added to WhatsApp and SMS reminders so customers can pay you directly. Stays on this phone.</span>
      </label>
      <div className="md:col-span-2">
        <Toggle
          id="settings-tax-enabled"
          checked={form.taxEnabled}
          onChange={(v) => setForm({ ...form, taxEnabled: v })}
          label="Apply item-level GST / tax on bills"
          description="Adds each product's configured tax rate to bill totals and printable invoices."
        />
      </div>
      {error && (
        <p className="text-sm text-danger md:col-span-2" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary min-h-12 md:col-span-2" type="submit">
        Save shop details
      </button>
    </form>
  );
}
