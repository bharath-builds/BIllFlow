/**
 * Optional local language model, used only when the deterministic parser does
 * not understand a turn. The app is complete without it. Runs on this
 * computer through Ollama (free, open source); nothing leaves the machine.
 */

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmProvider {
  readonly name: string;
  /** True when the model answers within `timeoutMs` (default 1.5 s). */
  health(timeoutMs?: number): Promise<boolean>;
  /** Ask for one JSON object. Rejects on timeout or a bad response. */
  completeJson(messages: ChatMessage[], timeoutMs?: number, signal?: AbortSignal): Promise<unknown>;
}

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
