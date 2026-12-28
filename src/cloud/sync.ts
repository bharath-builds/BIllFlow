import { useSyncExternalStore } from 'react';
import { createEmptyData } from '../data/seed';
import { getState, subscribe as subscribeStore, switchScope } from '../state/store';
import { hasSavedData } from '../storage/persistence';
import type { AppData, CurrencyCode, DiasporaRegion, Lang, ShopCategory, ShopSettings } from '../types';
import { newId } from '../utils/id';
import { setHostedAiSignedIn } from './ai';
import { supabase } from './client';
import { CONFLICT_KEYS, fromRows, rowKey, TABLE_ORDER, toRows, type CloudRows } from './mapping';

/**
 * Accounts and cloud backup.
 *
 * The phone keeps each shop's books locally and works offline; when signed in,
 * saved changes of the open real shop are pushed to Supabase (debounced,
 * idempotent upserts). Row Level Security on the server limits every row to
 * members of that shop. The demo shop is never uploaded.
 */

export type CloudStatus = 'unconfigured' | 'signed_out' | 'no_shop' | 'idle' | 'syncing' | 'error';

export interface CloudState {
  status: CloudStatus;
  email: string | null;
  fullName: string | null;
  /** The signed-in account's shop, once known. */
  shopId: string | null;
  lastSyncAt: number | null;
  message: string | null;
  /** Opened from a password-reset email: the app asks for a new password. */
  recovering?: boolean;
}

const DEBOUNCE_MS = 2000;

let state: CloudState = { status: supabase ? 'signed_out' : 'unconfigured', email: null, fullName: null, shopId: null, lastSyncAt: null, message: null };
const listeners = new Set<() => void>();
let pushed = new Map<string, string>();
let pushedProfile = '';
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let dirty = false;
/** Open the account's shop on this device after the next link (app start or explicit sign-in). */
let openShopOnLink = true;

function set(patch: Partial<CloudState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useCloud(): CloudState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
}

function errorText(e: unknown): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'Offline. Your books are safe on this phone and will back up when you are online.';
  const name = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
  if (name === 'TimeoutError' || name === 'AbortError') return 'Backup is taking too long (slow connection). Your books are safe on this phone; it will try again shortly.';
  const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  return `Backup failed: ${msg}. Your books are safe on this phone; it will try again shortly.`;
}

// ------------------------------------------------------------- shop profile

export interface ShopProfile {
  shopName: string;
  category: ShopCategory;
  ownerName: string;
  address: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  lang: Lang;
  speak: boolean;
  currency?: ShopSettings['currency'];
  diasporaRegion?: ShopSettings['diasporaRegion'];
}

function shopColumns(s: ShopSettings) {
  return {
    name: s.shopName,
    lang: s.lang,
    category: s.category ?? 'general',
    owner_name: s.ownerName ?? '',
    currency: s.currency ?? 'INR',
    diaspora_region: s.diasporaRegion ?? 'IN',
    tax_enabled: Boolean(s.taxEnabled),
    address: s.address ?? null,
    contact_phone: s.contactPhone ?? null,
    contact_email: s.contactEmail ?? null,
  };
}

function prefColumns(shopId: string, s: ShopSettings) {
  return { shop_id: shopId, lang: s.lang, speak: s.speak, voice_uri: s.voiceURI ?? null, speech_rate: s.speechRate ?? null };
}

function settingsOf(p: ShopProfile): ShopSettings {
  return {
    shopName: p.shopName,
    lang: p.lang,
    speak: p.speak,
    onboarded: true,
    demoMode: false,
    category: p.category,
    ownerName: p.ownerName,
    currency: p.currency ?? 'INR',
    diasporaRegion: p.diasporaRegion ?? 'IN',
    address: p.address,
    contactPhone: p.contactPhone,
    contactEmail: p.contactEmail,
  };
}

/**
 * Create the shopkeeper's real shop and open it with empty books. Signed in:
 * the shop is created in the cloud first (so its id is the server id).
 * Without cloud settings, it is a local shop on this phone.
 */
export async function createShop(profile: ShopProfile): Promise<string | null> {
  const settings = settingsOf(profile);
  if (supabase && state.email) {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return 'Your session ended. Please sign in again.';
    const { data, error } = await supabase
      .from('shops')
      .insert({ ...shopColumns(settings), owner_id: auth.user.id, is_demo: false })
      .select('id')
      .single();
    if (error) return error.code === '23505' ? 'This account already has a shop. Sign in again to open it.' : errorText(error);
    const id = data.id as string;
    const pref = await supabase.from('shop_preferences').upsert(prefColumns(id, settings), { onConflict: 'shop_id' });
    if (pref.error) return errorText(pref.error);
    switchScope(id, createEmptyData(Date.now(), settings));
    attach(id);
    return null;
  }
  if (supabase) return 'Please create an account or sign in first.';
  switchScope(newId('shop'), createEmptyData(Date.now(), settings));
  return null;
}

// --------------------------------------------------------------------- push

async function pushNow(): Promise<void> {
  const id = state.shopId;
  if (!supabase || !id) return;
  const { scope, data } = getState();
  if (scope !== id) return; // never upload another shop's (or the demo's) books
  const profile = JSON.stringify([shopColumns(data.settings), prefColumns(id, data.settings)]);
  if (profile !== pushedProfile) {
    const a = await supabase.from('shops').update({ ...shopColumns(data.settings), updated_at: new Date().toISOString() }).eq('id', id);
    if (a.error) throw a.error;
    const b = await supabase.from('shop_preferences').upsert(prefColumns(id, data.settings), { onConflict: 'shop_id' });
    if (b.error) throw b.error;
    pushedProfile = profile;
  }
  const rows = toRows(data, id);
  for (const table of TABLE_ORDER) {
    const changed = (rows[table] as CloudRows[typeof table][number][]).filter((r) => pushed.get(rowKey(table, r)) !== JSON.stringify(r));
    for (let i = 0; i < changed.length; i += 500) {
      const batch = changed.slice(i, i + 500);
      const { error } = await supabase.from(table).upsert(batch, { onConflict: CONFLICT_KEYS[table] });
      if (error) throw error;
      for (const r of batch) pushed.set(rowKey(table, r), JSON.stringify(r));
    }
  }
}

/** Push pending changes now; concurrent calls are coalesced. */
export async function syncNow(): Promise<void> {
  if (!state.shopId || getState().scope !== state.shopId) return;
  if (running) {
    dirty = true;
    return running;
  }
  set({ status: 'syncing', message: null });
  running = (async () => {
    try {
      do {
        dirty = false;
        await pushNow();
      } while (dirty);
      set({ status: 'idle', lastSyncAt: Date.now(), message: null });
      retryAttempt = 0;
    } catch (e) {
      set({ status: 'error', message: errorText(e) });
      retryLater();
    } finally {
      running = null;
    }
  })();
  return running;
}

/** After a failed backup, retry with exponential backoff + jitter (online event retries immediately). */
const RETRY_BASE_MS = 30_000;
const RETRY_MAX_MS = 5 * 60_000;
let retryAttempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
function retryLater() {
  if (retryTimer) clearTimeout(retryTimer);
  const exp = Math.min(RETRY_BASE_MS * 2 ** retryAttempt, RETRY_MAX_MS);
  const delay = Math.round(exp * (0.8 + Math.random() * 0.4));
  retryAttempt = Math.min(retryAttempt + 1, 6);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    void syncNow();
  }, delay);
}

function schedule() {
  if (!state.shopId) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), DEBOUNCE_MS);
}

function attach(id: string) {
  if (id !== state.shopId) {
    pushed = new Map();
    pushedProfile = '';
  }
  set({ shopId: id, status: 'idle' });
  void syncNow();
}

// ------------------------------------------------------------------ restore

async function fetchAll(table: keyof CloudRows, id: string): Promise<CloudRows[typeof table]> {
  const orderCols = CONFLICT_KEYS[table].split(',');
  const out: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase!.from(table).select('*').eq('shop_id', id);
    for (const col of orderCols) q = q.order(col, { ascending: true });
    const { data, error } = await q.range(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out as CloudRows[typeof table];
}

/** Bring the account's shop onto this phone from the cloud copy. */
async function restore(id: string): Promise<AppData> {
  const rows = {} as CloudRows;
  for (const t of TABLE_ORDER) (rows as unknown as Record<string, unknown>)[t] = await fetchAll(t, id);
  const shop = await supabase!.from('shops').select('*').eq('id', id).single();
  if (shop.error) throw shop.error;
  const pref = await supabase!.from('shop_preferences').select('*').eq('shop_id', id).maybeSingle();
  if (pref.error) throw pref.error;
  const s = shop.data;
  const p = pref.data;
  const settings: ShopSettings = {
    shopName: s.name,
    lang: (p?.lang ?? s.lang) as Lang,
    speak: p?.speak ?? true,
    onboarded: true,
    demoMode: false,
    voiceURI: p?.voice_uri ?? null,
    ...(p?.speech_rate ? { speechRate: Number(p.speech_rate) } : {}),
    category: s.category,
    ownerName: s.owner_name,
    currency: (s.currency ?? 'INR') as CurrencyCode,
    diasporaRegion: (s.diaspora_region ?? 'IN') as DiasporaRegion,
    taxEnabled: Boolean(s.tax_enabled),
    address: s.address,
    contactPhone: s.contact_phone,
    contactEmail: s.contact_email,
  };
  const data = fromRows(rows, settings, Date.now());
  pushed = new Map();
  const restored = toRows(data, id);
  for (const t of TABLE_ORDER) for (const r of restored[t]) pushed.set(rowKey(t, r), JSON.stringify(r));
  pushedProfile = JSON.stringify([shopColumns(settings), prefColumns(id, settings)]);
  return data;
}

// --------------------------------------------------------------------- link

async function link(email: string | null, fullName: string | null) {
  if (!supabase) return;
  const open = openShopOnLink;
  openShopOnLink = false;
  set({ email, fullName, status: 'syncing', message: null });
  try {
    const { data: shops, error } = await supabase.from('shops').select('id').eq('is_demo', false).order('created_at').limit(1);
    if (error) throw error;
    const id = shops?.[0]?.id as string | undefined;
    if (!id) return set({ status: 'no_shop', shopId: null });
    if (getState().scope !== id && open) {
      if (hasSavedData(id)) switchScope(id);
      else switchScope(id, await restore(id));
    }
    attach(id);
  } catch (e) {
    set({ status: 'error', message: errorText(e) });
  }
}

/** From the demo shop: open the signed-in account's own shop again. */
export function openMyShop() {
  openShopOnLink = true;
  return link(state.email, state.fullName);
}

// --------------------------------------------------------------------- auth

export async function signUp(fullName: string, email: string, password: string): Promise<{ error?: string; confirmEmail?: boolean }> {
  if (!supabase) return { error: 'Accounts are not set up in this build.' };
  openShopOnLink = true;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName }, emailRedirectTo: window.location.origin },
  });
  if (error) return { error: error.message };
  // Supabase returns a user with no identities when the email is already registered.
  if (data.user && data.user.identities?.length === 0) return { error: 'An account with this email already exists. Please sign in.' };
  return data.session ? {} : { confirmEmail: true };
}

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabase) return 'Accounts are not set up in this build.';
  openShopOnLink = true;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return null;
  if (/not confirmed/i.test(error.message)) return 'Please confirm your email first — open the link we sent you, then sign in.';
  if (/invalid login/i.test(error.message)) return 'Email or password is incorrect.';
  return error.message;
}

export async function resendConfirmation(email: string): Promise<string | null> {
  if (!supabase) return null;
  const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: window.location.origin } });
  return error ? error.message : null;
}

/** "Forgot password?": Supabase emails a link that opens this app and asks for a new password. */
export async function sendPasswordReset(email: string): Promise<string | null> {
  if (!supabase) return 'Accounts are not set up in this build.';
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  return error ? error.message : null;
}

/** After the reset link: save the new password for the signed-in (recovering) account. */
export async function updatePassword(password: string): Promise<string | null> {
  if (!supabase) return 'Accounts are not set up in this build.';
  if (password.length < 8) return 'Use at least 8 characters for the password.';
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return error.message;
  set({ recovering: false });
  return null;
}

export function cancelPasswordRecovery() {
  set({ recovering: false });
}

export async function signOut() {
  if (!supabase) return;
  await supabase.auth.signOut();
  // Leave the shop's books on the phone (offline copy) but stop showing them.
  if (getState().scope !== 'demo') switchScope('demo');
}

// -------------------------------------------------------------------- start

let started = false;

export function initCloud() {
  if (!supabase || started) return;
  started = true;
  supabase.auth.onAuthStateChange((event, session) => {
    setHostedAiSignedIn(session !== null);
    if (event === 'PASSWORD_RECOVERY') set({ recovering: true });
    if (event === 'SIGNED_OUT' || !session) {
      pushed = new Map();
      set({ status: 'signed_out', email: null, fullName: null, shopId: null, message: null });
      return;
    }
    if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
      const name = (session.user.user_metadata?.full_name as string | undefined) ?? null;
      // Supabase recommends not awaiting other calls inside this callback.
      setTimeout(() => void link(session.user.email ?? null, name), 0);
    }
  });
  let lastData = getState().data;
  subscribeStore(() => {
    const data = getState().data;
    if (data !== lastData) {
      lastData = data;
      schedule();
    }
  });
  window.addEventListener('online', () => schedule());
}
