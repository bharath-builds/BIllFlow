import { useMemo, useState, type FormEvent } from 'react';
import { Search, X } from 'lucide-react';
import { productName, searchProducts } from '../domain/catalog';
import { addProductManual, useStore } from '../state/store';
import type { Lang, Product } from '../types';
import { currencySymbol, formatMoney, parseRupeeInput, UNIT_LABEL } from '../utils/money';

/**
 * Add a product to the current bill by hand: search, pick, set quantity and
 * rate, Add. Used on the Billing screen and on Home's current-bill card.
 */
/** "daal, atta" for a kirana, "dolo 650, crocin" for a chemist: the first two products this shop has. */
export function searchHint(products: Product[], lang: Lang): string {
  const names = products.filter((p) => !p.archivedAt).slice(0, 2).map((p) => productName(p, lang).toLowerCase());
  return names.length ? `${names.join(', ')}…` : 'type a name…';
}

export function ProductAdder({ products, lang, inputId = 'product-search', placeholder }: { products: Product[]; lang: Lang; inputId?: string; placeholder?: string }) {
  const currency = useStore((s) => s.data.settings.currency ?? 'INR');
  const symbol = currencySymbol(currency);
  placeholder ??= `Add a product — ${searchHint(products, lang)}`;
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Product | null>(null);
  const [qty, setQty] = useState('1');
  const [rate, setRate] = useState('');
  const results = useMemo(() => (query.trim() ? searchProducts(products, query).slice(0, 6) : []), [products, query]);

  const pick = (p: Product) => {
    setPicked(p);
    setQty('1');
    setRate(p.ratePaise !== null ? String(p.ratePaise / 100) : '');
    setQuery('');
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!picked) return;
    const q = Number(qty.replace(',', '.'));
    const r = parseRupeeInput(rate);
    if (!Number.isFinite(q) || q <= 0 || r === null) return;
    if (addProductManual(picked.id, Math.round(q * 1000), r)) setPicked(null);
  };

  return (
    <div className="relative">
      <label htmlFor={inputId} className="sr-only">
        Search products to add
      </label>
      <div className="relative">
        <Search size={19} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          id={inputId}
          data-testid={inputId}
          className="field pl-11"
          placeholder={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
        />
      </div>
      {results.length > 0 && (
        <ul className="card absolute inset-x-0 top-full z-20 mt-2 divide-y divide-line overflow-hidden shadow-soft" role="listbox" aria-label="Matching products">
          {results.map((p) => (
            <li key={p.id} role="option" aria-selected={false}>
              <button type="button" className="flex min-h-12 w-full cursor-pointer items-center justify-between px-4 text-left hover:bg-sand" onClick={() => pick(p)}>
                <span>
                  {productName(p, lang)} <span className="text-sm text-ink-3">{p.name !== productName(p, lang) ? `· ${p.name}` : ''}</span>
                </span>
                <span className="num text-sm text-ink-3">{p.ratePaise !== null ? `${formatMoney(p.ratePaise, currency)}/${UNIT_LABEL[p.unit]}` : 'no rate'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked && (
        <form onSubmit={add} className="anim-rise mt-3 rounded-2xl border border-emerald/30 bg-emerald-wash p-4" aria-label={`Add ${picked.name}`}>
          <div className="flex items-center justify-between">
            <p className="font-medium text-ink">{productName(picked, lang)}</p>
            <button type="button" className="icon-btn h-11 w-11" onClick={() => setPicked(null)} aria-label="Cancel adding">
              <X size={18} />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <label className="text-sm text-ink-2">
              Qty ({UNIT_LABEL[picked.unit]})
              <input className="field num mt-1" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} data-testid="add-qty" />
            </label>
            <label className="text-sm text-ink-2">
              Rate ({symbol}/{UNIT_LABEL[picked.unit]})
              <input className="field num mt-1" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} data-testid="add-rate" required />
            </label>
            <button type="submit" className="btn btn-primary" data-testid="add-item">
              Add
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
