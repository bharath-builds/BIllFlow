import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createEmptyData } from '../../src/data/seed';
import { detectHeaderRow, suggestMapping } from '../../src/import/fields';
import { applyImport, planImport } from '../../src/import/plan';
import { parseCsv } from '../../src/import/read';
import { emptyContext, runText } from '../../src/state/executor';
import type { AppData, Lang } from '../../src/types';
import { normalize, tokenize } from '../../src/voice/normalizer';
import { transcribe, vocabularyPrompt, whisperReachable } from '../../src/voice/whisper';
import { SHOPS } from '../fixtures/shops';

/**
 * Speech benchmark (Phase 7): sentences are spoken by this Mac's built-in
 * Indian voices (`say`), transcribed by whisper.cpp with and without the
 * shop's vocabulary hint, and the transcript goes through the same retrieval
 * as typed text. This is synthetic speech — clean, one speaker per language —
 * so it is an optimistic stand-in for real shop audio, not a replacement.
 *
 * Needs macOS `say`/`afconvert`, `whisper-server` on PATH and
 * WHISPER_MODELS=/path/ggml-small.bin,/path/other.bin. Skipped otherwise.
 */
const models = (process.env.WHISPER_MODELS ?? '').split(',').filter((m) => m && existsSync(m));
const hasSay = process.platform === 'darwin' && existsSync('/usr/bin/say');
const OUT = join(process.env.TMPDIR ?? '/tmp', 'billflow-speech');

type Want = string | { clarify: string[] };
interface Case {
  shop: string;
  lang: Lang;
  voice: string;
  lines: [string, Want][];
}

const CASES: Case[] = [
  {
    shop: 'Vegetables, Hindi', lang: 'hi', voice: 'Lekha',
    lines: [
      ['टमाटर दो किलो', 'Tamatar'], ['प्याज तीन किलो', 'Pyaaz'], ['आलू पांच किलो', 'Aloo'], ['हरी मिर्च एक किलो', 'Hari Mirch'],
      ['भिंडी दो किलो', 'Bhindi'], ['अदरक एक किलो', 'Adrak'], ['लहसुन दो किलो', 'Lehsun'], ['लौकी तीन किलो', 'Lauki'],
      ['धनिया चार', 'Dhaniya'], ['मिर्च दो किलो', { clarify: ['Hari Mirch', 'Lal Mirch'] }],
    ],
  },
  {
    shop: 'Vegetables, Hindi', lang: 'en', voice: 'Rishi',
    lines: [
      ['two kilo tomato', 'Tamatar'], ['three kilo onion', 'Pyaaz'], ['five kilo potato', 'Aloo'], ['one kilo ginger', 'Adrak'],
      ['garlic two kilo', 'Lehsun'], ['lady finger two kilo', 'Bhindi'], ['cabbage one', 'Patta Gobhi'], ['cauliflower two', 'Phool Gobhi'],
      ['coriander four', 'Dhaniya'], ['lemon ten', 'Nimbu'],
    ],
  },
  {
    shop: 'Kirana, Telugu', lang: 'te', voice: 'Geeta',
    lines: [
      ['కంది పప్పు ఒక కిలో', 'Toor Dal'], ['పెసర పప్పు రెండు కిలోలు', 'Moong Dal'], ['చక్కెర రెండు కిలోలు', 'Sugar'], ['ఉప్పు ఒక ప్యాకెట్', 'Tata Salt'],
      ['టీ పొడి ఒక ప్యాకెట్', 'Tea Powder'], ['బాస్మతి బియ్యం రెండు కిలోలు', 'Basmati Rice'], ['పల్లి నూనె ఒకటి', 'Groundnut Oil'],
      ['సోనా మసూరి బియ్యం ఐదు కిలోలు', 'Sona Masoori Rice'], ['బియ్యం రెండు కిలోలు', { clarify: ['Sona Masoori Rice', 'Basmati Rice'] }],
      ['నూనె రెండు', { clarify: ['Sunflower Oil', 'Groundnut Oil'] }],
    ],
  },
  {
    shop: 'Stores, Tamil', lang: 'ta', voice: 'Vani',
    lines: [
      ['பால் இரண்டு பாக்கெட்', 'Aavin Milk'], ['தயிர் ஒரு பாக்கெட்', 'Curd'], ['முட்டை பத்து', 'Eggs'], ['சர்க்கரை இரண்டு கிலோ', 'Sugar'],
      ['ரவை ஒரு கிலோ', 'Bombay Rava'], ['உளுந்து ஒரு கிலோ', 'Urad Dal'], ['நல்லெண்ணெய் ஒன்று', 'Gingelly Oil'], ['தேங்காய் எண்ணெய் ஒன்று', 'Coconut Oil'],
      ['அரிசி ஐந்து கிலோ', { clarify: ['Ponni Rice', 'Idli Rice'] }], ['இட்லி அரிசி இரண்டு கிலோ', 'Idli Rice'],
    ],
  },
];

async function shopData(label: string, lang: Lang): Promise<AppData> {
  const s = SHOPS.find((x) => x.label === label)!;
  const data = createEmptyData(1_000, { shopName: 'Shop', lang, speak: false, onboarded: true, demoMode: false });
  const rows = parseCsv(s.csv);
  const h = detectHeaderRow(rows);
  return (await applyImport(data, planImport(data, rows, h, suggestMapping(rows[h]), 'skip'), 'shop.csv', 1_500)).data;
}

type Outcome = 'right' | 'confirm' | 'wrong' | 'missed';
function judge(data: AppData, text: string, want: Want): Outcome {
  const out = runText({ data, ctx: emptyContext() }, text, { now: 2_000 });
  const id = (n: string) => data.products.find((p) => p.name === n)!.id;
  const pending = out.ctx.pending;
  if (typeof want !== 'string') return pending?.kind === 'choose_product' && want.clarify.every((n) => pending.options.includes(id(n))) ? 'right' : 'wrong';
  if (pending?.kind === 'choose_product') return pending.options.includes(id(want)) ? 'confirm' : 'wrong';
  const item = out.data.draft.items[0] ?? (pending?.kind === 'need_rate' ? pending.item : undefined);
  if (!item?.productId) return 'missed';
  if (item.productId !== id(want)) return 'wrong';
  return item.uncertain ? 'confirm' : 'right';
}

const words = (s: string) => tokenize(normalize(s).replace(/[.,!?।]/g, ' '));
export function wer(ref: string, hyp: string): number {
  const a = words(ref);
  const b = words(hyp);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return a.length ? d[a.length][b.length] / a.length : 0;
}

function speak(voice: string, text: string, file: string): number {
  const aiff = `${file}.aiff`;
  const t = performance.now();
  execFileSync('say', ['-v', voice, '-o', aiff, text]);
  const ms = performance.now() - t;
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', aiff, `${file}.wav`]);
  return ms;
}

const servers: ChildProcess[] = [];
afterAll(() => servers.forEach((s) => s.kill()));

async function startServer(model: string, port: number): Promise<{ proc: ChildProcess; rssMb: () => number; loadMs: number }> {
  const t = performance.now();
  const proc = spawn('whisper-server', ['-m', model, '--port', String(port), '-t', '8'], { stdio: 'ignore' });
  servers.push(proc);
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240 && !(await whisperReachable(url, 500)); i++) await new Promise((r) => setTimeout(r, 500));
  const loadMs = performance.now() - t;
  const rssMb = () => Number(execFileSync('ps', ['-o', 'rss=', '-p', String(proc.pid)]).toString().trim()) / 1024;
  return { proc, rssMb, loadMs };
}

describe.skipIf(!models.length || !hasSay)('speech benchmark (synthetic speech, whisper.cpp)', () => {
  it('measures WER, retrieval on transcripts, latency and memory', async () => {
    mkdirSync(OUT, { recursive: true });
    const shops = new Map<string, AppData>();
    for (const c of CASES) shops.set(`${c.shop}:${c.lang}`, await shopData(c.shop, c.lang));

    // Typed baseline, and the audio (system voices = what the browser uses on a Mac).
    const ttsMs: Record<string, number[]> = {};
    const rows: string[] = [];
    const typed: Record<string, Outcome[]> = {};
    for (const c of CASES) {
      const data = shops.get(`${c.shop}:${c.lang}`)!;
      c.lines.forEach(([text, want], i) => {
        (typed[c.lang] ??= []).push(judge(data, text, want));
        (ttsMs[c.voice] ??= []).push(speak(c.voice, text, join(OUT, `${c.lang}-${i}`)));
      });
    }

    const summary: string[] = [];
    const count = (o: Outcome[], k: Outcome) => o.filter((x) => x === k).length;
    for (const [lang, o] of Object.entries(typed)) summary.push(`| typed text | ${lang} | — | — | ${count(o, 'right')} | ${count(o, 'confirm')} | ${count(o, 'wrong')} | ${count(o, 'missed')} | — |`);

    let port = 8190;
    const resources: string[] = [];
    for (const model of models) {
      const srv = await startServer(model, port);
      const url = `http://127.0.0.1:${port++}`;
      resources.push(`| ${basename(model)} | ${(srv.loadMs / 1000).toFixed(1)} s | ${Math.round(srv.rssMb())} MB |`);
      for (const withPrompt of [false, true]) {
        for (const c of CASES) {
          const data = shops.get(`${c.shop}:${c.lang}`)!;
          const prompt = withPrompt ? vocabularyPrompt(data) : '';
          const outcomes: Outcome[] = [];
          const errs: number[] = [];
          const ms: number[] = [];
          for (let i = 0; i < c.lines.length; i++) {
            const [text, want] = c.lines[i];
            const wav = new Uint8Array(readFileSync(join(OUT, `${c.lang}-${i}.wav`)));
            const t = performance.now();
            const r = await transcribe(url, wav, c.lang, prompt, undefined, 120_000);
            ms.push(performance.now() - t);
            errs.push(wer(text, r.text));
            const o = judge(data, r.text, want);
            outcomes.push(o);
            if (o !== 'right') rows.push(`| ${basename(model)} | ${withPrompt ? 'yes' : 'no'} | ${c.lang} | ${text} | ${r.text} | ${o} |`);
          }
          const avg = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
          summary.push(
            `| ${basename(model)} | ${c.lang} | ${withPrompt ? 'yes' : 'no'} | ${(avg(errs) * 100).toFixed(0)}% | ${count(outcomes, 'right')} | ${count(outcomes, 'confirm')} | ${count(outcomes, 'wrong')} | ${count(outcomes, 'missed')} | ${Math.round(avg(ms))} ms |`,
          );
        }
      }
      srv.proc.kill();
    }
    const tts = Object.entries(ttsMs).map(([v, x]) => `| ${v} | ${Math.round(x.reduce((a, b) => a + b, 0) / x.length)} ms |`);
    console.log(
      [
        '### Recognition and retrieval (10 sentences per language)',
        '| Model | Lang | Vocabulary hint | WER | Right | After confirm | Wrong | Not found | Mean latency |',
        '|---|---|---|---|---|---|---|---|---|',
        ...summary,
        '',
        '### whisper-server load time and memory',
        '| Model | Load | Memory (RSS) |',
        '|---|---|---|',
        ...resources,
        '',
        '### System voices: time to synthesise one sentence to a file',
        '| Voice | Mean |',
        '|---|---|',
        ...tts,
        '',
        '### Transcripts that were not right first time',
        '| Model | Hint | Lang | Said | Heard | Outcome |',
        '|---|---|---|---|---|---|',
        ...rows,
      ].join('\n'),
    );
    expect(summary.length).toBeGreaterThan(0);
  });
});
