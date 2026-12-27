import { geminiRequest, geminiUrl, readGeminiJson, readGeminiUsage, type GeminiUsage } from '../../supabase/functions/_shared/gemini';

/**
 * Optional language model, used only when the deterministic parser does
 * not understand a turn. The app is complete without it. Either Ollama on this
 * computer (nothing leaves the machine), or, in a deployed build with
 * VITE_CLOUD_AI=1, a hosted model behind the `assist` server function.
 */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmProvider {
  readonly name: string;
  /**
   * How many products to offer. Unset: only the best matches (a small local model, helped by semantic
   * search). Set for the hosted models, which read a whole catalogue and have no semantic search behind them.
   */
  readonly offers?: number;
  /** True when the model answers within `timeoutMs` (default 1.5 s). */
  health(timeoutMs?: number): Promise<boolean>;
  /** Ask for one JSON object. Rejects on timeout or a bad response. */
  completeJson(messages: ChatMessage[], timeoutMs?: number, signal?: AbortSignal): Promise<unknown>;
}

/** Keeps the prompt, with bill and history, inside the server's limit (MAX_PROMPT_CHARS). */
const HOSTED_OFFERS = 80;

export const HEALTH_TIMEOUT_MS = 1500;

/** Runs `run` with a signal that aborts after `ms`, or as soon as `outer` aborts (a newer turn). */
async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>, outer?: AbortSignal): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const onOuter = () => ctl.abort();
  if (outer?.aborted) ctl.abort();
  outer?.addEventListener('abort', onOuter, { once: true });
  try {
    return await run(ctl.signal);
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', onOuter);
  }
}

/** Ollama on localhost (https://ollama.com). The model must already be pulled. */
export class OllamaProvider implements LlmProvider {
  readonly name: string;
  constructor(
    private readonly baseUrl = 'http://localhost:11434',
    private readonly model = 'qwen3:4b',
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
  ) {
    this.name = `Ollama · ${model}`;
  }

  async health(timeoutMs = HEALTH_TIMEOUT_MS): Promise<boolean> {
    try {
      return await withTimeout(timeoutMs, async (signal) => {
        const r = await this.fetcher(`${this.baseUrl}/api/tags`, { signal });
        if (!r.ok) return false;
        const body = (await r.json()) as { models?: { name: string }[] };
        return Boolean(body.models?.some((m) => m.name === this.model || m.name === `${this.model}:latest`));
      });
    } catch {
      return false;
    }
  }

  async completeJson(messages: ChatMessage[], timeoutMs = 20_000, outer?: AbortSignal): Promise<unknown> {
    return withTimeout(timeoutMs, async (signal) => {
      const r = await this.fetcher(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Qwen3 thinks before answering unless told not to; the JSON answer is all we need.
        body: JSON.stringify({ model: this.model, messages, stream: false, format: 'json', options: { temperature: 0 }, ...(/^qwen3/.test(this.model) ? { think: false } : {}) }),
        signal,
      });
      if (!r.ok) throw new Error(`Ollama answered ${r.status}`);
      const body = (await r.json()) as { message?: { content?: string } };
      return JSON.parse(body.message?.content ?? '');
    }, outer);
  }
}

const promptParts = (messages: ChatMessage[]) => ({
  system: messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n'),
  prompt: messages.filter((m) => m.role !== 'system').map((m) => m.content).join('\n'),
});

/**
 * Gemini called directly with a key. For the benchmarks (Node) only: never construct it
 * in the app, where anyone could read the key. The app uses CloudProvider.
 */
export class GeminiProvider implements LlmProvider {
  readonly name: string;
  readonly offers = HOSTED_OFFERS;
  constructor(
    private readonly key: string,
    private readonly model: string,
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
    private readonly onUsage: (u: GeminiUsage) => void = () => undefined,
  ) {
    this.name = `Gemini · ${model}`;
  }

  async health(): Promise<boolean> {
    return this.key.length > 0;
  }

  async completeJson(messages: ChatMessage[], timeoutMs = 20_000, outer?: AbortSignal): Promise<unknown> {
    const { system, prompt } = promptParts(messages);
    return withTimeout(timeoutMs, async (signal) => {
      const r = await this.fetcher(geminiUrl(this.model), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.key },
        body: JSON.stringify(geminiRequest(system, prompt)),
        signal,
      });
      if (!r.ok) throw new Error(`Gemini answered ${r.status}`);
      const body: unknown = await r.json();
      this.onUsage(readGeminiUsage(body));
      return readGeminiJson(body);
    }, outer);
  }
}

/** Calls the `assist` server function (supabase/functions/assist) as the signed-in shopkeeper. */
export type CloudInvoke = (body: { prompt: string }, signal: AbortSignal) => Promise<{ data: unknown; error: unknown }>;

/** The hosted model, through our own server: the key and the rules never reach the app. */
export class CloudProvider implements LlmProvider {
  readonly name = 'Hosted AI';
  readonly offers = HOSTED_OFFERS;
  constructor(
    private readonly invoke: CloudInvoke,
    /** The server failed or was too slow (not: a newer turn cancelled this one). */
    private readonly onDown: () => void = () => undefined,
  ) {}

  async health(): Promise<boolean> {
    return true;
  }

  async completeJson(messages: ChatMessage[], timeoutMs = 10_000, outer?: AbortSignal): Promise<unknown> {
    const { prompt } = promptParts(messages);
    try {
      return await withTimeout(timeoutMs, async (signal) => {
        const stopped = new Promise<never>((_, reject) => {
          const stop = () => reject(new Error('the hosted AI took too long or was cancelled'));
          if (signal.aborted) stop();
          else signal.addEventListener('abort', stop, { once: true });
        });
        const { data, error } = await Promise.race([this.invoke({ prompt }, signal), stopped]);
        if (error) throw new Error('the hosted AI is not available');
        const proposal = (data as { proposal?: unknown } | null)?.proposal;
        if (proposal === undefined) throw new Error('the hosted AI gave no answer');
        return proposal;
      }, outer);
    } catch (e) {
      if (!outer?.aborted) this.onDown();
      throw e;
    }
  }
}
