import { useState, type FormEvent } from 'react';
import { isValidUpiId, normalizePhone } from '../domain/reminders';
import { toast, updateSettings, useStore } from '../state/store';

/** Shop name, owner, address, contact and UPI ID: editable any time after onboarding. */
export function ShopDetails() {
  const s = useStore((st) => st.data.settings);
  const [form, setForm] = useState({
    shopName: s.shopName,
    ownerName: s.ownerName ?? '',
    address: s.address ?? '',
    contactPhone: s.contactPhone ?? '',
    contactEmail: s.contactEmail ?? '',
    upiId: s.upiId ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }) });

  const save = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const shopName = form.shopName.trim();
    if (!shopName) return setError('Enter the shop name.');
    const phone = form.contactPhone.trim() ? normalizePhone(form.contactPhone) : null;
    if (form.contactPhone.trim() && !phone) return setError('Enter a valid 10-digit Indian mobile number.');
    const email = form.contactEmail.trim().toLowerCase() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Enter a valid email address.');
    const upi = form.upiId.trim() || null;
    if (upi && !isValidUpiId(upi)) return setError('Enter a UPI ID like shopname@okicici.');
    updateSettings({ shopName, ownerName: form.ownerName.trim() || undefined, address: form.address.trim() || null, contactPhone: phone, contactEmail: email, upiId: upi });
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
        Address
        <input className="field mt-1.5" maxLength={160} autoComplete="street-address" {...field('address')} />
      </label>
      <label className={row}>
        Shop phone
        <input className="field num mt-1.5" inputMode="tel" autoComplete="tel" placeholder="10-digit mobile" {...field('contactPhone')} />
      </label>
      <label className={row}>
        Email
        <input className="field mt-1.5" type="email" inputMode="email" autoComplete="email" {...field('contactEmail')} />
      </label>
      <label className={`${row} md:col-span-2`}>
        UPI ID for payment reminders
        <input className="field mt-1.5" placeholder="shopname@okicici" autoCapitalize="none" spellCheck={false} {...field('upiId')} data-testid="settings-upi" />
        <span className="mt-1 block text-xs font-normal text-ink-3">Added to WhatsApp and SMS reminders so customers can pay you directly. Stays on this phone.</span>
      </label>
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
