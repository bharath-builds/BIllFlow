import { useState } from 'react';
import { ChevronRight, Clock, FileSpreadsheet, PencilLine } from 'lucide-react';
import { navigate } from '../state/router';
import { useStore } from '../state/store';
import { ImportProducts } from './ImportProducts';

/**
 * The last setup step for a new shop: bring in the product list. Importing is
 * the fast path for shops that keep a list in Excel; adding by hand and
 * skipping are always available.
 */
export function CatalogueSetup() {
  const shopName = useStore((s) => s.data.settings.shopName);
  const [importing, setImporting] = useState(false);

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
