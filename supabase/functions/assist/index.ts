// The hosted AI fallback. Secrets (set with `supabase secrets set`): GEMINI_API_KEY, and
// optionally GEMINI_MODEL, AI_DAILY_LIMIT (per user), AI_DAILY_TOTAL (everyone together).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { DEFAULT_GEMINI_MODEL, geminiRequest, geminiUrl, readGeminiJson } from '../_shared/gemini.ts';
import { handleAssist } from '../_shared/handler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';
/** Shorter than the app's own 10 s limit, so the app gets an answer either way. */
const MODEL_TIMEOUT_MS = 8_000;
const allowedOrigins = env('ALLOWED_ORIGINS')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

Deno.serve((req) =>
  handleAssist(req, {
    userLimit: Number(env('AI_DAILY_LIMIT') || 200),
    totalLimit: Number(env('AI_DAILY_TOTAL') || 2_000),
    ...(allowedOrigins.length ? { allowedOrigins } : {}),
    logError: ({ requestId, errorName }) => console.error(`[assist] ${requestId} ${errorName}`),
    async takeCall(authorization) {
      const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
      const { data: who } = await db.auth.getUser(authorization.replace(/^Bearer\s+/i, ''));
      if (!who.user) return null;
      const { data, error } = await db.rpc('take_ai_call').single();
      if (error) throw error;
      return data as { mine: number; everyone: number };
    },
    async complete(system, prompt) {
      const r = await fetch(geminiUrl(env('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
        body: JSON.stringify(geminiRequest(system, prompt)),
        signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
      });
      if (!r.ok) throw new Error(`Gemini answered ${r.status}`);
      return readGeminiJson(await r.json());
    },
  }),
);
