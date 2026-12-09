import { ArrowRight, Banknote, Lightbulb, Smartphone, Trash2 } from 'lucide-react';
import { totalsOf } from '../domain/billing';
import { productName } from '../domain/catalog';
import { removeDraftItem, saveCashBill, saveUpiBill, useStore } from '../state/store';
import { respond } from '../state/voiceController';
import type { Lang } from '../types';
import { digitalMethodLabel, formatMoney, formatQty, UNIT_LABEL } from '../utils/money';
import { getBilingualUi } from '../voice/bilingualUi';
import { ProductAdder } from './ProductAdder';

/** What to say, in the shop's language: add more, take one out, save. */
const TIPS: Record<Lang, { add: string; remove: string; save: string[] }> = {
  hi: { add: 'Cheeni 1 kilo 45', remove: 'Cheeni hata do', save: ['save karo', 'UPI se', 'Ramesh ke khate mein'] },
  en: { add: 'Sugar 1 kilo 45', remove: 'Remove sugar', save: ['save the bill', 'paid by UPI', "put it on Ramesh's account"] },
  te: { add: 'పప్పు 2 కిలో 180', remove: 'పప్పు తీసేయండి', save: ['సేవ్ చేయి', 'UPI ద్వారా', 'రమేష్ ఖాతాలో'] },
  mr: { add: 'साखर 1 किलो 45', remove: 'साखर काढा', save: ['बिल सेव्ह करा', 'UPI ने', 'रमेशच्या खात्यात'] },
  ta: { add: 'சர்க்கரை 1 கிலோ 45', remove: 'சர்க்கரை நீக்கு', save: ['சேமி', 'UPI மூலம்', 'ரமேஷ் கணக்கில்'] },
  bn: { add: 'চিনি ১ কেজি ৪৫', remove: 'চিনি বাদ দাও', save: ['সেভ করো', 'UPI তে', 'রমেশের খাতায়'] },
};

/** Spoken examples for adding, removing and saving, so the shopkeeper knows what the assistant understands. */
export function VoiceTips({ lang }: { lang: Lang }) {
  const t = TIPS[lang] ?? TIPS.en;
  return (
    <div className="rounded-2xl bg-ivory p-4 text-sm text-ink-2" data-testid="voice-tips" lang={lang}>
      <p className="flex items-center gap-1.5 font-medium text-ink">
        <Lightbulb size={16} className="text-amber" aria-hidden /> Say it
      </p>
      <ul className="mt-2 space-y-1">
        <li>
          Add: <span className="italic text-ink">“{t.add}”</span>
        </li>
        <li>
          Remove: <span className="italic text-ink">“{t.remove}”</span>
        </li>
        <li>
          Save: {t.save.map((s, i) => (
            <span key={s}>
              {i > 0 && ' · '}
              <span className="italic text-ink">“{s}”</span>
            </span>
          ))}
        </li>
      </ul>
    </div>
  );
}

/**
 * The bill being made, on Home: its items, a search to add products by hand,
 * what to say, and the two quick saves. Udhaar, split and discount are on the
 * full bill screen.
 */
export function CurrentBillCard() {
  const data = useStore((s) => s.data);
  const { draft, products, settings } = data;
  const currency = settings.currency ?? 'INR';
  const digitalLabel = digitalMethodLabel(currency);
  const bi = getBilingualUi(settings.lang);
  const totals = totalsOf(draft);
  const empty = draft.items.length === 0;
  const nameOf = (productId: string | null, fallback: string) => {
    const p = productId ? products.find((x) => x.id === productId) : undefined;
    return p ? productName(p, settings.lang) : fallback;
  };

  return (
    <section aria-labelledby="current-bill-title" className="card mb-6 p-5 md:p-7" data-testid="home-current-bill">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 id="current-bill-title" className="h-section">
            Current bill
          </h2>
          {settings.lang !== 'en' && (
            <span className="text-sm text-ink-3" lang={settings.lang}>
              {bi.currentBill}
            </span>
          )}
          {!empty && (
            <span className="num rounded-full bg-emerald-tint px-2.5 py-0.5 text-xs font-medium text-emerald-deep">
              {totals.itemCount} item{totals.itemCount === 1 ? '' : 's'}
            </span>
          )}
        </div>
        <a href="#/billing" className="-my-2 -mr-2 inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-emerald">
          Open full bill <ArrowRight size={16} aria-hidden />
        </a>
      </div>

      {empty ? (
        <p className="mt-2 text-sm text-ink-3">No items yet. Speak, or add a product below.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line" aria-label="Items on the current bill">
          {draft.items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 py-2.5" data-testid="home-bill-item">
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{nameOf(i.productId, i.name)}</p>
                <p className="num text-sm text-ink-3">
                  {formatQty(i.qtyMilli)} {UNIT_LABEL[i.unit]} × {formatMoney(i.ratePaise, currency)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="num text-ink">{formatMoney(i.totalPaise, currency)}</span>
                <button type="button" className="icon-btn h-11 w-11 text-danger" aria-label={`Remove ${nameOf(i.productId, i.name)}`} onClick={() => removeDraftItem(i.id)}>
                  <Trash2 size={17} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4">
        <ProductAdder products={products} lang={settings.lang} inputId="home-product-search" placeholder="Add a product by hand — search daal, atta…" />
      </div>

      {!empty && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-ink-2">
            Total <span className="num ml-1 text-[1.4rem] text-ink" data-testid="home-bill-total">{formatMoney(totals.totalPaise, currency)}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void respond(saveCashBill())} data-testid="home-save-cash">
              <Banknote size={18} aria-hidden /> Cash
            </button>
            <button type="button" className="btn btn-outline" onClick={() => void respond(saveUpiBill())} data-testid="home-save-upi">
              <Smartphone size={18} aria-hidden /> {digitalLabel}
            </button>
          </div>
        </div>
      )}

      <div className="mt-4">
        <VoiceTips lang={settings.lang} />
      </div>
    </section>
  );
}
