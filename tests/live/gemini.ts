import { existsSync, readFileSync } from 'node:fs';
import type { ExecOutput } from '../../src/state/executor';
import { GeminiProvider } from '../../src/assistant/llm';

/** GEMINI_API_KEY from the environment or .env.local. No VITE_ prefix: Vite would put it in the app. */
function geminiKey(): string {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  if (!existsSync('.env.local')) return '';
  const m = /^\s*GEMINI_API_KEY\s*=\s*(.*?)\s*$/m.exec(readFileSync('.env.local', 'utf8'));
  return m ? m[1].replace(/^(['"])(.*)\1$/, '$2') : '';
}

/** Tokens used by the run, for its cost. */
export const bill = { calls: 0, input: 0, output: 0, retries: 0 };
let lastStatus = 0;

export function geminiFromEnv(model: string): GeminiProvider {
  const fetcher: typeof fetch = async (...a) => {
    lastStatus = 0;
    const r = await fetch(...a);
    lastStatus = r.status;
    return r;
  };
  return new GeminiProvider(geminiKey(), model, fetcher, (u) => {
    bill.calls++;
    bill.input += u.input;
    bill.output += u.output;
  });
}

/**
 * One scored turn. A rate limit or an overloaded server would otherwise be scored as the
 * parser's answer and flatter or hide the model, so those turns wait and run again, and any
 * other API error stops the run. A timeout is kept: the app would fall back there too.
 */
export async function settled<T extends ExecOutput & { rejected?: string }>(model: string, run: () => Promise<T>): Promise<{ out: T; ms: number }> {
  for (let attempt = 0; ; attempt++) {
    lastStatus = 0;
    const t = performance.now();
    const out = await run();
    const ms = Math.round(performance.now() - t);
    const failed = model.startsWith('gemini') && out.rejected === 'unavailable' && lastStatus >= 400;
    if (!failed) return { out, ms };
    if (![429, 500, 503].includes(lastStatus) || attempt >= 6) throw new Error(`Gemini answered ${lastStatus}; the run was stopped, not scored`);
    bill.retries++;
    await new Promise((r) => setTimeout(r, 15_000));
  }
}
