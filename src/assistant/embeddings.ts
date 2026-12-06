/**
 * Semantic search over the shop's products with a local multilingual embedding
 * model (BGE-M3 through Ollama, MIT licence; nothing leaves the machine).
 *
 * It finds products by meaning when no word sounds like the product's name:
 * "kapde dhone wala powder" → Surf Excel, "దోమలు రాకుండా" → Good Knight.
 * It only adds candidates for the language model to choose from; the
 * validator still accepts nothing outside that list, so a bad match can at
 * worst be offered, never committed.
 */

export interface Embedder {
  readonly name: string;
  /** One unit-length vector per text. Rejects on timeout or a bad response. */
  embed(texts: string[], signal?: AbortSignal): Promise<Float32Array[]>;
}

const unit = (v: number[]): Float32Array => {
  let n = 0;
  for (const x of v) n += x * x;
  const s = n > 0 ? 1 / Math.sqrt(n) : 0;
  return Float32Array.from(v, (x) => x * s);
};

export const dot = (a: Float32Array, b: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

/** BGE-M3 (or another embedding model) on Ollama at localhost. */
export class OllamaEmbedder implements Embedder {
  readonly name: string;
  constructor(
    private readonly baseUrl = 'http://localhost:11434',
    private readonly model = 'bge-m3',
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
    private readonly timeoutMs = 4_000,
  ) {
    this.name = `Ollama · ${model}`;
  }

  async embed(texts: string[], outer?: AbortSignal): Promise<Float32Array[]> {
    if (!texts.length) return [];
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    const onOuter = () => ctl.abort();
    if (outer?.aborted) ctl.abort();
    outer?.addEventListener('abort', onOuter, { once: true });
    try {
      const r = await this.fetcher(`${this.baseUrl}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.model, input: texts, keep_alive: '30m' }),
        signal: ctl.signal,
      });
      if (!r.ok) throw new Error(`Ollama answered ${r.status}`);
      const body = (await r.json()) as { embeddings?: number[][] };
      if (!Array.isArray(body.embeddings) || body.embeddings.length !== texts.length) throw new Error('bad embeddings');
      return body.embeddings.map(unit);
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onOuter);
    }
  }
}

export interface SemanticDoc {
  id: string;
  text: string;
}

/**
 * Vectors for the products, cached by the text that describes each one, so a
 * renamed product is embedded again and an unchanged catalogue costs one
 * query embedding per turn.
 */
export class SemanticIndex {
  private readonly cache = new Map<string, Float32Array>();
  constructor(readonly embedder: Embedder) {}

  get size(): number {
    return this.cache.size;
  }

  /** Embed any documents not seen yet (the catalogue warm-up). */
  async prepare(docs: SemanticDoc[], signal?: AbortSignal): Promise<void> {
    const missing = [...new Set(docs.map((d) => d.text).filter((t) => !this.cache.has(t)))];
    for (let i = 0; i < missing.length; i += 64) {
      const batch = missing.slice(i, i + 64);
      const vecs = await this.embedder.embed(batch, signal);
      batch.forEach((t, j) => this.cache.set(t, vecs[j]));
    }
  }

  /** Documents ranked by cosine similarity to the query, best first. */
  async search(query: string, docs: SemanticDoc[], limit: number, signal?: AbortSignal): Promise<{ id: string; score: number }[]> {
    if (!docs.length || !query.trim()) return [];
    await this.prepare(docs, signal);
    const [q] = await this.embedder.embed([query], signal);
    return docs
      .map((d) => ({ id: d.id, score: dot(q, this.cache.get(d.text)!) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}
