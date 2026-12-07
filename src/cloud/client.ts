import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** No cloud request may hang: a slow or dropped connection fails after this long. */
export const CLOUD_TIMEOUT_MS = 15_000;

/** fetch with a time limit, keeping any signal the caller passed. */
export function fetchWithTimeout(timeoutMs = CLOUD_TIMEOUT_MS, base: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return (input, init = {}) => {
    // Older browsers without these helpers keep the old behaviour rather than break.
    if (typeof AbortSignal.timeout !== 'function') return base(input, init);
    const timeout = AbortSignal.timeout(timeoutMs);
    if (init.signal && typeof AbortSignal.any !== 'function') return base(input, init);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    return base(input, { ...init, signal });
  };
}

/**
 * Supabase client, or null when the build has no Supabase settings (for
 * example the Docker demo). The app then runs fully local, as before.
 */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'billflow:auth' }, global: { fetch: fetchWithTimeout() } }) : null;
