import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Clock, FileSpreadsheet, PencilLine, Users } from 'lucide-react';
import { createSeedData } from '../data/seed';
import { navigate } from '../state/router';
import { fillDemoShop, useStore } from '../state/store';
import { formatINR, UNIT_LABEL } from '../utils/money';
import { ImportProducts } from './ImportProducts';
import { DemoNote } from './Onboarding';

/**
 * The last setup step for a new shop: bring in the product list. Importing is
 * the fast path for shops that keep a list in Excel; adding by hand and
 * skipping are always available.
 */
export function CatalogueSetup() {
  const shopName = useStore((s) => s.data.settings.shopName);
  const demo = useStore((s) => s.scope === 'demo' && s.data.settings.demoMode);
  const [importing, setImporting] = useState(false);

  if (demo) return <DemoCatalogue shopName={shopName} />;

  if (importing) {
    return (
      <main className="min-h-dvh pt-6">
        <div className="mx-auto max-w-3xl px-4 md:px-10">
          <button type="button" className="btn btn-quiet -ml-3" onClick={() => setImporting(false)}>
            ← Other ways to add products
          </button>
        </div>
        <ImportProducts onboarding />
      </main>
    );
  }

  const options = [
    {
      icon: <FileSpreadsheet size={22} />,
      title: 'Import from Excel or CSV',
      text: 'Your price list, any column order. You check every row before anything is saved.',
      onClick: () => setImporting(true),
      testId: 'setup-import',
    },
    {
      icon: <PencilLine size={22} />,
      title: 'Add products one by one',
      text: 'Type a name and price. Good for a short list.',
      onClick: () => navigate('products'),
      testId: 'setup-manual',
    },
    {
      icon: <Clock size={22} />,
      title: 'I’ll do this later',
      text: 'Start billing now. The assistant asks the price of anything it does not know and remembers it.',
      onClick: () => navigate(''),
      testId: 'setup-later',
    },
  ];

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 pt-10 pb-10" data-testid="catalogue-setup">
      <p className="text-sm text-ink-3">Last step</p>
      <h1 className="mt-1 font-serif text-[2.4rem] leading-tight text-ink">Add what {shopName || 'you'} sell{shopName ? 's' : ''}</h1>
      <p className="mt-2 text-ink-2">With your products and prices saved, “chawal 2 kilo” bills at your price straight away.</p>
      <ul className="mt-8 space-y-3">
        {options.map((o) => (
          <li key={o.title}>
            <button type="button" onClick={o.onClick} className="card flex w-full items-center gap-4 p-5 text-left transition-colors hover:border-line-strong" data-testid={o.testId}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-tint text-emerald" aria-hidden>
                {o.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink">{o.title}</span>
                <span className="block text-sm text-ink-3">{o.text}</span>
              </span>
              <ChevronRight size={20} className="shrink-0 text-ink-3" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-ink-3">You can also add a product by voice later: say “new product Tata Salt, 28 rupees a packet”. Reading a photo of a price list is not available yet.</p>
    </main>
  );
}

/**
 * Try Demo, step 3 of 3: the sample shop's product list and regular customers, ready to add.
 * Shown from the same seed the demo uses, so what is listed is exactly what gets added.
 */
function DemoCatalogue({ shopName }: { shopName: string }) {
  const lang = useStore((s) => s.data.settings.lang);
  const seed = useMemo(() => createSeedData(Date.now()), []);
  const opening = (id: string) => seed.ledger.filter((l) => l.customerId === id).reduce((n, l) => n + l.amountPaise, 0);

  const finish = () => {
    fillDemoShop();
    // Replace the setup entry so browser Back from the shop returns to the welcome page.
    window.location.replace('#/');
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 pt-10 pb-10" data-testid="catalogue-setup">
      <DemoNote />
      <p className="text-sm text-ink-3">Step 3 of 3</p>
      <div className="mt-3 flex gap-1.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className="h-1 flex-1 rounded-full bg-emerald" />
        ))}
      </div>
      <h1 className="mt-6 font-serif text-[2.1rem] leading-[1.1] text-ink">Add what {shopName || 'you'} sell{shopName ? 's' : ''}</h1>
      <p className="mt-2 text-ink-2">A sample price list and three regular customers. In a real shop you import your Excel list or add products one by one.</p>

      <section className="card mt-6 overflow-hidden" aria-label="Products">
        <p className="flex items-center justify-between border-b border-line px-5 py-3 text-sm">
          <span className="font-medium text-ink">Products</span>
          <span className="text-ink-3">{seed.products.length} items</span>
        </p>
        <ul className="num max-h-[19rem] divide-y divide-line overflow-y-auto" data-testid="demo-products">
          {seed.products.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[0.95rem]">
              <span className="min-w-0 truncate text-ink">
                {p.names?.[lang] ?? p.name}
                {p.names?.[lang] && p.names[lang] !== p.name && <span className="text-ink-3"> · {p.name}</span>}
              </span>
              <span className="shrink-0 text-ink-2">
                {formatINR(p.ratePaise ?? 0)} <span className="text-ink-3">/ {UNIT_LABEL[p.unit]}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card mt-4 overflow-hidden" aria-label="Regular customers">
        <p className="flex items-center gap-2 border-b border-line px-5 py-3 text-sm font-medium text-ink">
          <Users size={16} className="text-emerald" aria-hidden /> Regular customers
        </p>
        <ul className="num divide-y divide-line">
          {seed.customers.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[0.95rem]">
              <span className="text-ink">
                {c.name}
                {c.phone && <span className="text-ink-3"> · {c.phone}</span>}
              </span>
              <span className={opening(c.id) ? 'text-amber' : 'text-ink-3'}>{opening(c.id) ? `Old udhaar ${formatINR(opening(c.id))}` : 'No udhaar'}</span>
            </li>
          ))}
        </ul>
      </section>

      <button type="button" className="btn btn-primary mt-8 min-h-14 w-full text-[1.05rem]" onClick={finish} data-testid="demo-setup-finish">
        Add these and open the shop <ArrowRight size={18} aria-hidden />
      </button>
      <p className="mt-3 text-center text-sm text-ink-3">The demo starts with no bills. Settings → Reset demo empties it again.</p>
    </main>
  );
}
