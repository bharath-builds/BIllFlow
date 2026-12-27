import { CloudProvider, type LlmProvider } from '../assistant/llm';
import { supabase } from './client';

/**
 * The hosted AI fallback (supabase/functions/assist), for deployed builds where the
 * phone cannot run a local model. Off unless the build sets VITE_CLOUD_AI=1, and used
 * only while signed in. The sentence, the products and customers that may match it,
 * the open bill and the last few exchanges are sent; the ledger and balances are not
 * sent as such, though a recent reply may mention one.
 */
export const HOSTED_AI: boolean = import.meta.env?.VITE_CLOUD_AI === '1' && supabase !== null;

const PAUSE_MS = 30_000;
let signedIn = false;
let pausedUntil = 0;

export function setHostedAiSignedIn(v: boolean) {
  signedIn = v;
}

const provider = supabase
  ? new CloudProvider(
      (body, signal) => supabase!.functions.invoke('assist', { body, signal }),
      // After a failure the parser answers alone for a while, so a bad connection does not slow every turn.
      () => (pausedUntil = Date.now() + PAUSE_MS),
    )
  : null;

export function hostedAi(): LlmProvider | null {
  return HOSTED_AI && signedIn && Date.now() >= pausedUntil ? provider : null;
}
