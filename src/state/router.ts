import { useSyncExternalStore } from 'react';

/**
 * Hash routing keeps the app a static bundle: any server (nginx, `vite
 * preview`, a file share) can serve it, and refresh keeps the current screen.
 */
export type Route =
  | { name: 'welcome' }
  | { name: 'home' }
  | { name: 'billing' }
  | { name: 'products' }
  | { name: 'import' }
  | { name: 'setup' }
  | { name: 'customers' }
  | { name: 'customer'; id: string }
  | { name: 'transactions' }
  | { name: 'settings' }
  | { name: 'metrics' }
  | { name: 'dev-voices' };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').split('?')[0];
  const [head, id] = path.split('/');
  switch (head) {
    case 'welcome':
      return { name: 'welcome' };
    case 'billing':
      return { name: 'billing' };
    case 'products':
      return id === 'import' ? { name: 'import' } : { name: 'products' };
    case 'setup':
      return { name: 'setup' };
    case 'customers':
      return id ? { name: 'customer', id: decodeURIComponent(id) } : { name: 'customers' };
    case 'transactions':
      return { name: 'transactions' };
    case 'settings':
      return { name: 'settings' };
    case 'metrics':
      return { name: 'metrics' };
    case 'dev':
      // Developer tools: only in a dev build, or after localStorage 'billflow:dev' = '1'.
      return id === 'voices' && devToolsOn() ? { name: 'dev-voices' } : { name: 'home' };
    default:
      return { name: 'home' };
  }
}

export function devToolsOn(): boolean {
  if (import.meta.env.DEV) return true;
  try {
    return globalThis.localStorage?.getItem('billflow:dev') === '1';
  } catch {
    return false;
  }
}

export function navigate(path: string) {
  const target = `#/${path.replace(/^\/+/, '')}`;
  if (typeof window === 'undefined') return;
  if (window.location.hash !== target) window.location.hash = target;
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => '');
  return parseRoute(hash);
}
