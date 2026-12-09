import { useSyncExternalStore } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'billflow:theme';
const LIGHT_BG = '#f6f2e9';
const DARK_BG = '#111311';

const listeners = new Set<() => void>();

function readPreference(): ThemePreference {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    /* ignore storage failures */
  }
  return 'light';
}

function systemPrefersDark(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'system') return systemPrefersDark() ? 'dark' : 'light';
  return pref;
}

let currentPref: ThemePreference = readPreference();
let currentResolved: ResolvedTheme = resolveTheme(currentPref);

function applyDom(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? DARK_BG : LIGHT_BG);
}

export function initTheme(): void {
  currentPref = readPreference();
  currentResolved = resolveTheme(currentPref);
  applyDom(currentResolved);
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (currentPref !== 'system') return;
      currentResolved = resolveTheme('system');
      applyDom(currentResolved);
      listeners.forEach((l) => l());
    };
    mq.addEventListener?.('change', onChange);
  }
}

export function setThemePreference(pref: ThemePreference): void {
  currentPref = pref;
  currentResolved = resolveTheme(pref);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, pref);
  } catch {
    /* ignore storage failures */
  }
  applyDom(currentResolved);
  listeners.forEach((l) => l());
}

export function toggleTheme(): void {
  setThemePreference(currentResolved === 'dark' ? 'light' : 'dark');
}

export function getThemeState(): { preference: ThemePreference; resolved: ResolvedTheme } {
  return { preference: currentPref, resolved: currentResolved };
}

let cachedSnapshot = { preference: currentPref, resolved: currentResolved };
function snapshot() {
  if (cachedSnapshot.preference !== currentPref || cachedSnapshot.resolved !== currentResolved) {
    cachedSnapshot = { preference: currentPref, resolved: currentResolved };
  }
  return cachedSnapshot;
}

export function useTheme(): { preference: ThemePreference; resolved: ResolvedTheme } {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    snapshot,
    snapshot,
  );
}
