import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { createSeedData } from '../../src/data/seed';
import { emptyContext, runText } from '../../src/state/executor';
import type { Lang } from '../../src/types';

/**
 * Scores the held-out speech set (services/voice/bench_heldout.py) the same way
 * as stt-intent.livetest.ts: each transcript goes through the app's parser and
 * the intent is compared with the expected one. Writes heldout-summary.json and
 * heldout-misses.json. The set is never used to tune the repair or the parser.
 */
const DIR = 'services/voice/bench';
interface Row { id: string; lang: Lang; said: string; intent: string; heard: string }

const intentOf = (text: string, lang: Lang, want: string) => {
  const data = createSeedData(1_000);
  data.settings = { ...data.settings, lang };
  const s = want.startsWith('ADD_') ? { data, ctx: emptyContext() } : runText({ data, ctx: emptyContext() }, lang === 'en' ? '2 kilo rice and 1 kilo dal' : 'chawal 2 kilo daal 1 kilo', { now: 2_000 });
  return runText({ data: s.data, ctx: s.ctx }, text, { now: 5_000 }).result.intent;
};
const same = (a: string, b: string) => a === b || (a.startsWith('ADD_') && b.startsWith('ADD_'));

it.skipIf(!existsSync(DIR))('scores held-out STT transcripts by intent', () => {
  const summary: Record<string, unknown>[] = [];
  const misses: Record<string, string>[] = [];
  for (const f of readdirSync(DIR).filter((x) => x.startsWith('heldout-') && x.endsWith('.json') && !['heldout-summary.json', 'heldout-misses.json'].includes(x))) {
    const rep = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as { model: string; rows: Row[] };
    const by: Record<string, { n: number; ok: number }> = {};
    for (const r of rep.rows) {
      const b = (by[r.lang] ??= { n: 0, ok: 0 });
      b.n++;
      const got = intentOf(r.heard, r.lang, r.intent);
      if (same(got, r.intent)) b.ok++;
      else misses.push({ model: rep.model, id: r.id, intent: r.intent, said: r.said, heard: r.heard, got });
    }
    for (const [lang, b] of Object.entries(by)) summary.push({ model: rep.model, lang, intent_ok: `${b.ok}/${b.n}` });
  }
  writeFileSync(`${DIR}/heldout-summary.json`, JSON.stringify(summary, null, 1));
  writeFileSync(`${DIR}/heldout-misses.json`, JSON.stringify(misses, null, 1));
});
