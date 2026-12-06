import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { createSeedData } from '../../src/data/seed';
import { emptyContext, runText } from '../../src/state/executor';
import type { Lang } from '../../src/types';

/**
 * Scores the STT benchmark (services/voice/bench_stt.py): every transcript goes
 * through the app's parser, as if spoken to the app, and the intent is compared
 * with the expected one. The same is done for the exact text that was said,
 * which is the ceiling: a miss there is the parser's, not the recogniser's.
 * Synthetic speech; see the note in bench_stt.py.
 */
const DIR = 'services/voice/bench';
interface Row { id: string; lang: Lang; said: string; intent: string; heard: string; ms: number; audio_s: number }

it.skipIf(!existsSync(DIR))('scores STT transcripts by intent', () => {
  const intentOf = (text: string, lang: Lang, want: string) => {
    const data = createSeedData(1_000);
    data.settings = { ...data.settings, lang };
    // Adds start from an empty bill; edits and saves from a bill with chawal and daal
    // ("daal hata do", "chawal teen kilo kar do").
    const s = want.startsWith('ADD_') ? { data, ctx: emptyContext() } : runText({ data, ctx: emptyContext() }, lang === 'en' ? '2 kilo rice and 1 kilo dal' : 'chawal 2 kilo daal 1 kilo', { now: 2_000 });
    return runText({ data: s.data, ctx: s.ctx }, text, { now: 5_000 }).result.intent;
  };
  // One item or several: both are "add to the bill".
  const same = (a: string, b: string) => a === b || (a.startsWith('ADD_') && b.startsWith('ADD_'));
  const summary: Record<string, unknown>[] = [];
  for (const f of readdirSync(DIR).filter((x) => x.startsWith('stt-') && x.endsWith('.json') && x !== 'stt-summary.json')) {
    const rep = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as { model: string; load_ms: number; peak_rss_mb: number; rows: Row[] };
    const byLang: Record<string, { n: number; ok: number; ceiling: number; ms: number[]; rtf: number[] }> = {};
    for (const r of rep.rows) {
      const b = (byLang[r.lang] ??= { n: 0, ok: 0, ceiling: 0, ms: [], rtf: [] });
      b.n++;
      if (same(intentOf(r.heard, r.lang, r.intent), r.intent)) b.ok++;
      if (same(intentOf(r.said, r.lang, r.intent), r.intent)) b.ceiling++;
      b.ms.push(r.ms);
      b.rtf.push(r.ms / 1000 / r.audio_s);
    }
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    for (const [lang, b] of Object.entries(byLang)) {
      summary.push({ model: rep.model, lang, intent_ok: `${b.ok}/${b.n}`, parser_ceiling: `${b.ceiling}/${b.n}`, median_ms: med(b.ms), median_rtf: +med(b.rtf).toFixed(3), load_ms: rep.load_ms, peak_rss_mb: rep.peak_rss_mb });
    }
  }
  writeFileSync(`${DIR}/stt-summary.json`, JSON.stringify(summary, null, 1));
  console.table(summary);
});
