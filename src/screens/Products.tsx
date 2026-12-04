import { useMemo, useState, type FormEvent } from 'react';
import { FileSpreadsheet, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Amount, EmptyState, PageHeader, Sheet } from '../components/ui';
import { activeProducts, productName, searchProducts, UNITS, type ProductInput } from '../domain/catalog';
import { stockLevels } from '../domain/inventory';
import { navigate } from '../state/router';
import { removeProduct, saveNewProduct, saveProduct, useStore } from '../state/store';
import type { Product, Unit } from '../types';
import { formatQty, parseRupeeInput, UNIT_LABEL } from '../utils/money';

const UNIT_NAMES: Record<Unit, string> = {
  kg: 'Kilogram (kg)',
  g: 'Gram (g)',
  l: 'Litre (L)',
  ml: 'Millilitre (ml)',
  piece: 'Piece',
  packet: 'Packet',
  dozen: 'Dozen',
};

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
        <div className="flex gap-2">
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
        <ul className="card mt-5 divide-y divide-line px-5" data-testid="product-list">
          {list.map((p) => (
            <li key={p.id} className="flex min-h-16 items-center justify-between gap-3 py-3" data-testid={`product-${p.name}`}>
              <span className="min-w-0">
                <span className="block truncate text-[1.1rem] text-ink">{productName(p, lang)}</span>
                <span className="block truncate text-sm text-ink-3">
                  {[p.code, p.aliases.length ? `Also: ${p.aliases.slice(0, 4).join(', ')}` : `Sold per ${UNIT_LABEL[p.unit]}`].filter(Boolean).join(' · ')}
                </span>
                {p.trackStock && <StockLine qtyMilli={stock.get(p.id) ?? 0} unit={p.unit} min={p.minStockMilli ?? null} />}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <span className="mr-2 text-right">
                  {p.ratePaise === null ? (
                    <span className="block text-sm text-amber">No price</span>
                  ) : (
                    <>
                      <Amount paise={p.ratePaise} className="block text-[1.05rem] text-ink" />
                      <span className="block text-xs text-ink-3">per {UNIT_LABEL[p.unit]}</span>
                    </>
                  )}
                </span>
                <button type="button" className="icon-btn" onClick={() => setEditing({ mode: 'edit', product: p })} aria-label={`Edit ${p.name}`}>
                  <Pencil size={18} aria-hidden />
                </button>
                <button type="button" className="icon-btn text-danger" onClick={() => setRemoving(p)} aria-label={`Remove ${p.name}`}>
                  <Trash2 size={18} aria-hidden />
                </button>
              </span>
            </li>
          ))}
          {!list.length && (
            <li>
              <EmptyState icon={<Search size={24} />} title="No products match" />
            </li>
          )}
        </ul>
      )}

      {editing && <ProductSheet key={editing.mode === 'edit' ? editing.product.id : 'new'} editing={editing} onClose={() => setEditing(null)} />}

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

function ProductSheet({ editing, onClose }: { editing: Exclude<Editing, null>; onClose: () => void }) {
  const current = editing.mode === 'edit' ? editing.product : null;
  const [name, setName] = useState(current?.name ?? '');
  const [unit, setUnit] = useState<Unit>(current?.unit ?? 'kg');
  const [price, setPrice] = useState(current?.ratePaise != null ? String(current.ratePaise / 100) : '');
  const [aliases, setAliases] = useState(current?.aliases.join(', ') ?? '');
  const [cost, setCost] = useState(current?.costPaise != null ? String(current.costPaise / 100) : '');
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
    const input: ProductInput = { name, unit, ratePaise, costPaise, aliases: aliases.split(/[,،\n]/) };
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
          Selling price per {UNIT_LABEL[unit]} (₹)
          <input className="field num mt-1.5" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Leave empty if it changes daily" />
        </label>
        <label className="block text-sm font-medium text-ink-2">
          Purchase price per {UNIT_LABEL[unit]} (₹, optional)
          <input className="field num mt-1.5" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="What you pay for it" />
        </label>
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
      </form>
    </Sheet>
  );
}
