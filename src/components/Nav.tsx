import { Gauge, Home, Package, ReceiptText, Settings, Users, WalletCards } from 'lucide-react';
import type { Route } from '../state/router';
import { useStore } from '../state/store';
import { SyncBadge } from './SyncBadge';
import { MicButton } from './MicButton';
import { ThemeToggle } from './ThemeToggle';
import { Wordmark } from './Wordmark';

const ITEMS = [
  { name: 'home', href: '#/', label: 'Home', short: 'Home', icon: Home },
  { name: 'billing', href: '#/billing', label: 'Billing', short: 'Bill', icon: ReceiptText },
  { name: 'products', href: '#/products', label: 'Products', short: 'Products', icon: Package },
  { name: 'customers', href: '#/customers', label: 'Udhaar & customers', short: 'Udhaar', icon: Users },
  { name: 'transactions', href: '#/transactions', label: 'Sales & payments', short: 'Sales', icon: WalletCards },
  { name: 'settings', href: '#/settings', label: 'Settings', short: 'Settings', icon: Settings },
] as const;

/** Five on the phone bar (more crowds the labels); Settings is the gear on Home. */
const PHONE_ITEMS = ITEMS.filter((i) => i.name !== 'settings');

function isActive(route: Route, name: string) {
  return route.name === name || (name === 'customers' && route.name === 'customer') || (name === 'products' && route.name === 'import');
}

/** Phone navigation: five sections with short labels, always one thumb away. */
export function BottomNav({ route }: { route: Route }) {
  const count = useStore((s) => s.data.draft.items.length);
  return (
    <nav aria-label="Primary" className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 backdrop-blur md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {PHONE_ITEMS.map(({ name, href, label, short, icon: Icon }) => {
          const active = isActive(route, name);
          return (
            <li key={name}>
              <a
                href={href}
                aria-current={active ? 'page' : undefined}
                aria-label={label}
                className={`relative flex min-h-[3.75rem] flex-col items-center justify-center gap-1 text-[0.75rem] font-medium transition-colors ${active ? 'text-emerald-deep' : 'text-ink-3 hover:text-ink-2'}`}
              >
                <span className={`flex h-7 w-14 max-w-[calc(100%-0.5rem)] items-center justify-center rounded-full transition-colors ${active ? 'bg-emerald-tint' : ''}`} aria-hidden>
                  <Icon size={21} strokeWidth={active ? 2.1 : 1.7} />
                </span>
                {short}
                {name === 'billing' && count > 0 && (
                  <span className="num absolute top-1.5 right-[calc(50%-1.6rem)] min-w-5 rounded-full bg-amber px-1 text-center text-[0.68rem] leading-5 text-white" aria-label={`${count} items on bill`}>
                    {count}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Tablet/desktop navigation with the microphone always present. */
export function Sidebar({ route }: { route: Route }) {
  const shop = useStore((s) => s.data.settings.shopName);
  const draftCount = useStore((s) => s.data.draft.items.length);
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-y-auto border-r border-line bg-paper/75 px-5 py-6 md:flex">
      <div className="flex items-center justify-between gap-2">
        <a
          href="#/welcome"
          aria-label="BillFlow — Welcome page"
          title="Welcome page"
          data-testid="sidebar-welcome"
          className="inline-flex w-fit rounded-lg transition-opacity hover:opacity-80"
        >
          <Wordmark />
        </a>
        <ThemeToggle className="-mr-2 h-10 w-10" />
      </div>
      <div className="mt-2 rounded-2xl border border-line bg-ivory/70 px-3.5 py-2.5">
        <p className="truncate text-sm font-medium text-ink">{shop}</p>
        <SyncBadge className="mt-0.5" />
      </div>
      <nav aria-label="Primary" className="mt-6">
        <ul className="space-y-1">
          {ITEMS.map(({ name, href, label, icon: Icon }) => {
            const active = isActive(route, name);
            return (
              <li key={name}>
                <a
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 items-center justify-between gap-3 rounded-full px-4 text-[0.95rem] font-medium transition-colors ${
                    active ? 'bg-emerald-tint text-emerald-deep' : 'text-ink-2 hover:bg-sand'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon size={19} strokeWidth={active ? 2 : 1.75} aria-hidden />
                    <span className="truncate">{label}</span>
                  </span>
                  {name === 'billing' && draftCount > 0 && (
                    <span className="num rounded-full bg-amber px-2 py-0.5 text-xs leading-none text-white">{draftCount}</span>
                  )}
                </a>
              </li>
            );
          })}
          <li>
            <a
              href="#/metrics"
              aria-current={route.name === 'metrics' ? 'page' : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-full px-4 text-[0.95rem] font-medium transition-colors ${
                route.name === 'metrics' ? 'bg-emerald-tint text-emerald-deep' : 'text-ink-2 hover:bg-sand'
              }`}
            >
              <Gauge size={19} strokeWidth={route.name === 'metrics' ? 2 : 1.75} aria-hidden />
              <span>Voice metrics</span>
            </a>
          </li>
        </ul>
      </nav>
      <div className="mt-auto flex flex-col items-center gap-2.5 rounded-[1.5rem] border border-line bg-ivory/70 p-4 text-center">
        <MicButton size="inline" />
        <p className="text-xs font-medium text-ink-3">Tap and speak</p>
      </div>
    </aside>
  );
}
