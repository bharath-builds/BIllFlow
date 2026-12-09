import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronRight, FileSpreadsheet, Package, Plus, Search, Trash2 } from 'lucide-react';
import { Amount, EmptyState, PageHeader, Sheet, Toggle } from '../components/ui';
import { activeProducts, productName, searchProducts, UNITS, type ProductInput } from '../domain/catalog';
import { stockLevels } from '../domain/inventory';
import { navigate } from '../state/router';
import { removeProduct, saveNewProduct, saveProduct, useStore } from '../state/store';
import type { Lang, Product, Unit } from '../types';
import { currencySymbol, formatQty, parseRupeeInput, UNIT_LABEL } from '../utils/money';

const UNIT_NAMES: Record<Unit, string> = {
  kg: 'Kilogram (kg)',
  g: 'Gram (g)',
  l: 'Litre (L)',
  ml: 'Millilitre (ml)',
  piece: 'Piece',
  packet: 'Packet',
  dozen: 'Dozen',
  metre: 'Metre (m)',
  strip: 'Strip (medicine)',
  pair: 'Pair',
};

/** Long catalogues get A–Z sections; short ones stay one calm list. */
const GROUP_AFTER = 30;

function ProductList({ list, grouped, lang, children }: { list: Product[]; grouped: boolean; lang: Lang; children: (p: Product) => ReactNode }) {
  if (!list.length)
    return (
      <div className="card mt-5" data-testid="product-list">
        <EmptyState icon={<Search size={24} />} title="No products match" />
      </div>
    );
  if (!grouped)
    return (
      <ul className="card mt-5 divide-y divide-line px-5" data-testid="product-list">
        {list.map((p) => children(p))}
      </ul>
    );
  const groups = new Map<string, Product[]>();
  for (const p of list) {
    const first = productName(p, lang).trim().charAt(0).toLocaleUpperCase();
    const key = /[A-Z]/.test(first) ? first : first || '#';
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return (
    <div data-testid="product-list">
      <nav aria-label="Jump to letter" className="no-scrollbar mt-4 flex gap-1 overflow-x-auto">
        {[...groups.keys()].map((k) => (
          <button
            key={k}
            type="button"
            className="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-full text-sm font-medium text-ink-2 hover:bg-sand"
            onClick={() => document.getElementById(`letter-${k}`)?.scrollIntoView({ block: 'start' })}
          >
            {k}
          </button>
        ))}
      </nav>
      {[...groups.entries()].map(([k, items]) => (
        <section key={k} aria-labelledby={`letter-${k}`} className="mt-4">
          <h2 id={`letter-${k}`} className="sticky top-0 z-[1] bg-ivory/95 px-1 py-1.5 font-sans text-sm font-semibold text-ink-3 backdrop-blur">
            {k}
          </h2>
          <ul className="card divide-y divide-line px-5">{items.map((p) => children(p))}</ul>
        </section>
      ))}
    </div>
  );
}

type Editing = { mode: 'new' } | { mode: 'edit'; product: Product } | null;

/** The shop's product list: what the assistant can bill by name, and at what price. */
export function Products() {
  const products = useStore((s) => s.data.products);
  const movements = useStore((s) => s.data.movements);
  const stock = useMemo(() => stockLevels(movements), [movements]);
  const lang = useStore((s) => s.data.settings.lang);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<Product | null>(null);

  const live = useMemo(() => activeProducts(products), [products]);
  const list = useMemo(() => searchProducts(products, query).sort((a, b) => productName(a, lang).localeCompare(productName(b, lang))), [products, query, lang]);
  const unpriced = live.filter((p) => p.ratePaise === null).length;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32 md:px-10">
      <PageHeader eyebrow={`${live.length} ${live.length === 1 ? 'product' : 'products'}`} title="Products">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-outline" onClick={() => navigate('products/import')} data-testid="import-products">
            <FileSpreadsheet size={18} aria-hidden /> Import
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ mode: 'new' })} data-testid="add-product">
            <Plus size={18} aria-hidden /> Add product
          </button>
        </div>
      </PageHeader>

      {live.length > 0 && (
        <div className="relative">
          <Search size={19} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <input className="field pl-11" placeholder="Search by name or other name" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search products" />
        </div>
      )}
      {unpriced > 0 && (
        <p className="mt-3 text-sm text-amber">
          {unpriced} {unpriced === 1 ? 'product has' : 'products have'} no price yet — the assistant will ask the price the first time it is sold.
        </p>
      )}

      {live.length === 0 ? (
        <div className="card mt-2 p-6">
          <EmptyState icon={<Package size={24} />} title="No products yet">
            <p className="mt-1 max-w-sm text-center text-sm text-ink-3">
              Add the things you sell with their price. Then just say “chawal 2 kilo” and the bill uses your price. You can also bill an item that is not listed — the assistant asks its price.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button type="button" className="btn btn-outline" onClick={() => navigate('products/import')}>
                <FileSpreadsheet size={18} aria-hidden /> Import from Excel
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setEditing({ mode: 'new' })}>
                <Plus size={18} aria-hidden /> Add your first product
              </button>
            </div>
          </EmptyState>
        </div>
      ) : (
        <ProductList list={list} grouped={!query.trim() && list.length > GROUP_AFTER} lang={lang}>
          {(p) => (
            <li key={p.id} data-testid={`product-${p.name}`}>
              {/* The whole row edits; remove lives inside the editor so the list stays calm. */}
              <button
                type="button"
                className="row-link -mx-2 flex min-h-16 w-[calc(100%+1rem)] items-center justify-between gap-3 px-2 py-3 text-left"
                onClick={() => setEditing({ mode: 'edit', product: p })}
                aria-label={`Edit ${p.name}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-[1.1rem] text-ink">{productName(p, lang)}</span>
                  <span className="block truncate text-sm text-ink-3">
                    {[p.code, p.aliases.length ? `Also: ${p.aliases.slice(0, 4).join(', ')}` : `Sold per ${UNIT_LABEL[p.unit]}`].filter(Boolean).join(' · ')}
                  </span>
                  {p.trackStock && <StockLine qtyMilli={stock.get(p.id) ?? 0} unit={p.unit} min={p.minStockMilli ?? null} />}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-right">
                    {p.ratePaise === null ? (
                      <span className="block rounded-full bg-amber-tint px-2.5 py-0.5 text-sm text-amber">No price</span>
                    ) : (
                      <>
                        <Amount paise={p.ratePaise} className="block text-[1.05rem] text-ink" />
                        <span className="block text-xs text-ink-3">per {UNIT_LABEL[p.unit]}</span>
                      </>
                    )}
                  </span>
                  <ChevronRight size={18} className="text-ink-3" aria-hidden />
                </span>
              </button>
            </li>
          )}
        </ProductList>
      )}

      {editing && (
        <ProductSheet
          key={editing.mode === 'edit' ? editing.product.id : 'new'}
          editing={editing}
          onClose={() => setEditing(null)}
          onRemove={(p) => {
            setEditing(null);
            setRemoving(p);
          }}
        />
      )}

      <Sheet
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        eyebrow="Products"
        title={`Remove ${removing?.name ?? ''}?`}
        footer={
          <div className="flex gap-3">
            <button type="button" className="btn btn-outline flex-1" onClick={() => setRemoving(null)}>
              Keep
            </button>
            <button
              type="button"
              className="btn btn-danger flex-1"
              data-testid="confirm-remove-product"
              onClick={() => {
                if (removing) removeProduct(removing.id);
                setRemoving(null);
              }}
            >
              Remove
            </button>
          </div>
        }
      >
        <p className="text-ink-2">It will no longer be suggested or matched by voice. Bills already made with it are not changed.</p>
      </Sheet>
    </div>
  );
}

function StockLine({ qtyMilli, unit, min }: { qtyMilli: number; unit: Unit; min: number | null }) {
  const low = qtyMilli <= 0 || (min !== null && qtyMilli <= min);
  return (
    <span className={`block text-xs ${low ? 'text-amber' : 'text-ink-3'}`}>
      {qtyMilli <= 0 ? 'Out of stock' : `In stock: ${formatQty(qtyMilli)} ${UNIT_LABEL[unit]}`}
      {low && qtyMilli > 0 ? ' · running low' : ''}
    </span>
  );
}

function ProductSheet({ editing, onClose, onRemove }: { editing: Exclude<Editing, null>; onClose: () => void; onRemove: (p: Product) => void }) {
  const currency = useStore((s) => s.data.settings.currency ?? 'INR');
  const symbol = currencySymbol(currency);
  const current = editing.mode === 'edit' ? editing.product : null;
  const [name, setName] = useState(current?.name ?? '');
  const [unit, setUnit] = useState<Unit>(current?.unit ?? 'kg');
  const [price, setPrice] = useState(current?.ratePaise != null ? String(current.ratePaise / 100) : '');
  const [aliases, setAliases] = useState(current?.aliases.join(', ') ?? '');
  const [cost, setCost] = useState(current?.costPaise != null ? String(current.costPaise / 100) : '');
  const [taxPct, setTaxPct] = useState(current?.taxRateBp != null ? String(current.taxRateBp / 100) : '');
  const [trackStock, setTrackStock] = useState(Boolean(current?.trackStock));
  const [minStock, setMinStock] = useState(current?.minStockMilli != null ? String(current.minStockMilli / 1000) : '');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    let ratePaise: number | null = null;
    if (price.trim()) {
      ratePaise = parseRupeeInput(price);
      if (ratePaise === null) return setError('Enter the price as a number, like 60 or 42.50.');
    }
    let costPaise: number | null = null;
    if (cost.trim()) {
      costPaise = parseRupeeInput(cost);
      if (costPaise === null) return setError('Enter the purchase price as a number, like 52 or 41.50.');
    }
    let taxRateBp: number | null = null;
    if (taxPct.trim()) {
      const pct = Number(taxPct.replace(',', '.'));
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) return setError('Enter a valid tax percentage (0–100).');
      taxRateBp = Math.round(pct * 100);
    }
    let minStockMilli: number | null = null;
    if (trackStock && minStock.trim()) {
      const m = Number(minStock.replace(',', '.'));
      if (!Number.isFinite(m) || m < 0) return setError('Enter a valid low-stock alert quantity.');
      minStockMilli = Math.round(m * 1000);
    }
    const input: ProductInput = { name, unit, ratePaise, costPaise, taxRateBp, trackStock, minStockMilli, aliases: aliases.split(/[,،\n]/) };
    const err = current ? saveProduct(current.id, input) : saveNewProduct(input);
    if (err) setError(err);
    else onClose();
  };

  return (
    <Sheet open onClose={onClose} eyebrow="Products" title={current ? `Edit ${current.name}` : 'New product'} testId="product-sheet">
      <form onSubmit={submit} className="space-y-4 pb-2" noValidate>
        <label className="block text-sm font-medium text-ink-2">
          Product name
          <input className="field mt-1.5" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Sona Masoori Rice" />
        </label>
        <label className="block text-sm font-medium text-ink-2">
          Sold per
          <select className="field mt-1.5" value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
            {UNITS.map((u) => (
              <option key={u} value={u}>
                {UNIT_NAMES[u]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-ink-2">
          Selling price per {UNIT_LABEL[unit]} ({symbol})
          <input className="field num mt-1.5" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Leave empty if it changes daily" />
        </label>
        <label className="block text-sm font-medium text-ink-2">
          Purchase price per {UNIT_LABEL[unit]} ({symbol}, optional)
          <input className="field num mt-1.5" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="What you pay for it" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-ink-2">
            GST / Tax rate (%, optional)
            <select className="field num mt-1.5" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} data-testid="product-tax">
              <option value="">None (0%)</option>
              <option value="5">5%</option>
              <option value="12">12%</option>
              <option value="18">18%</option>
              <option value="28">28%</option>
              {taxPct && !['5', '12', '18', '28'].includes(taxPct) && <option value={taxPct}>{taxPct}%</option>}
            </select>
          </label>
          {trackStock && (
            <label className="block text-sm font-medium text-ink-2">
              Low-stock alert ({UNIT_LABEL[unit]})
              <input className="field num mt-1.5" inputMode="decimal" value={minStock} onChange={(e) => setMinStock(e.target.value)} placeholder="e.g. 5" />
            </label>
          )}
        </div>
        <Toggle
          id="product-track-stock"
          checked={trackStock}
          onChange={setTrackStock}
          label="Track stock on hand"
          description="Deduct automatically on saved bills and warn when running low."
        />
        <label className="block text-sm font-medium text-ink-2">
          Other names (optional)
          <input className="field mt-1.5" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="chawal, चावल, rice" />
          <span className="mt-1 block text-xs font-normal text-ink-3">Words you or customers say for it, separated by commas. Helps the assistant understand you.</span>
        </label>
        {current?.autoAliases?.length ? (
          <p className="text-xs text-ink-3" data-testid="auto-names">
            Also understood as: {current.autoAliases.slice(0, 12).join(', ')}
            {current.autoAliases.length > 12 ? '…' : ''}
          </p>
        ) : null}
        {current && <p className="text-xs text-ink-3">Changing the price affects new bills only. Past bills keep the price they were sold at.</p>}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary w-full" type="submit" data-testid="save-product">
          {current ? 'Save changes' : 'Add product'}
        </button>
        {current && (
          <button type="button" className="btn btn-quiet w-full text-danger hover:bg-danger-tint" onClick={() => onRemove(current)} aria-label={`Remove ${current.name}`}>
            <Trash2 size={17} aria-hidden /> Remove product
          </button>
        )}
      </form>
    </Sheet>
  );
}
