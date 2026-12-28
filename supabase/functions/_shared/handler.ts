import { SYSTEM } from './prompt.ts';

/**
 * One request to the hosted model, for a signed-in shopkeeper. It only returns a
 * proposal: the app checks it (ids offered, numbers spoken) before anything happens.
 * The rules are added here, so a client cannot replace them; daily limits cap misuse.
 */

/** The app's prompt is a few thousand characters; anything much longer is not from the app. */
export const MAX_PROMPT_CHARS = 12_000;
/** Hard cap on raw JSON request body before parsing (UTF-8 overhead over prompt length). */
export const MAX_BODY_BYTES = 48_000;

export interface AssistDeps {
  /** Counts this call; null when the caller is not signed in. Today's calls by this user and by everyone. */
  takeCall(authorization: string): Promise<{ mine: number; everyone: number } | null>;
  complete(system: string, prompt: string): Promise<unknown>;
  userLimit: number;
  totalLimit: number;
  /** Optional explicit CORS origin allowlist; defaults to '*' when unset. */
  allowedOrigins?: string[];
  /** Optional privacy-safe error logger (never passed prompt text). */
  logError?(info: { requestId: string; errorName: string }): void;
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function corsHeaders(req: Request, allowedOrigins?: string[]): Record<string, string> {
  if (!allowedOrigins?.length) return CORS;
  const origin = req.headers.get('Origin') ?? '';
  const allow = allowedOrigins.includes(origin) ? origin : allowedOrigins[0];
  return { ...CORS, 'Access-Control-Allow-Origin': allow, Vary: 'Origin' };
}

export async function handleAssist(req: Request, deps: AssistDeps): Promise<Response> {
  const requestId = req.headers.get('x-request-id') || crypto.randomUUID();
  const cors = corsHeaders(req, deps.allowedOrigins);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json', 'X-Request-Id': requestId },
    });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'X-Request-Id': requestId } });
  if (req.method !== 'POST') return json(405, { error: 'method' });

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json(401, { error: 'sign_in' });

  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) return json(413, { error: 'bad_request' });

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return json(400, { error: 'bad_request' });
  }
  if (raw.length > MAX_BODY_BYTES) return json(413, { error: 'bad_request' });

  let prompt: unknown;
  try {
    prompt = ((JSON.parse(raw) as { prompt?: unknown } | null)?.prompt);
  } catch {
    return json(400, { error: 'bad_request' });
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT_CHARS) return json(400, { error: 'bad_request' });

  try {
    const used = await deps.takeCall(authorization);
    if (!used) return json(401, { error: 'sign_in' });
    if (used.mine > deps.userLimit || used.everyone > deps.totalLimit) return json(429, { error: 'daily_limit' });
    return json(200, { proposal: await deps.complete(SYSTEM, prompt) });
  } catch (e) {
    // Log only error class and request id — never the provider body or shop's words.
    const errorName = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : 'Error';
    deps.logError?.({ requestId, errorName });
    return json(502, { error: 'unavailable' });
  }
}
