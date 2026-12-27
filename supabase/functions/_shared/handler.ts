import { SYSTEM } from './prompt.ts';

/**
 * One request to the hosted model, for a signed-in shopkeeper. It only returns a
 * proposal: the app checks it (ids offered, numbers spoken) before anything happens.
 * The rules are added here, so a client cannot replace them; daily limits cap misuse.
 */

/** The app's prompt is a few thousand characters; anything much longer is not from the app. */
export const MAX_PROMPT_CHARS = 12_000;

export interface AssistDeps {
  /** Counts this call; null when the caller is not signed in. Today's calls by this user and by everyone. */
  takeCall(authorization: string): Promise<{ mine: number; everyone: number } | null>;
  complete(system: string, prompt: string): Promise<unknown>;
  userLimit: number;
  totalLimit: number;
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

export async function handleAssist(req: Request, deps: AssistDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const authorization = req.headers.get('Authorization');
  if (!authorization) return json(401, { error: 'sign_in' });
  let prompt: unknown;
  try {
    prompt = ((await req.json()) as { prompt?: unknown } | null)?.prompt;
  } catch {
    return json(400, { error: 'bad_request' });
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT_CHARS) return json(400, { error: 'bad_request' });
  try {
    const used = await deps.takeCall(authorization);
    if (!used) return json(401, { error: 'sign_in' });
    if (used.mine > deps.userLimit || used.everyone > deps.totalLimit) return json(429, { error: 'daily_limit' });
    return json(200, { proposal: await deps.complete(SYSTEM, prompt) });
  } catch {
    // No details: they could name the provider's error or the shop's words.
    return json(502, { error: 'unavailable' });
  }
}
