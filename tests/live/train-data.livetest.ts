import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeExamples, TRAINING_PRODUCT_NAMES } from '../../scripts/train/makeData';
import { benchShop } from '../fixtures/understanding/shop';

/**
 * Writes the LoRA training data (services/train/data/{train,valid}.jsonl).
 * Only when asked: MAKE_TRAIN=1 npm run test:live -- train-data
 */
it.skipIf(process.env.MAKE_TRAIN !== '1')('writes the synthetic training data', () => {
  // Held-out hygiene: no product that the held-out test set asks for may be a training product.
  const test = JSON.parse(readFileSync('tests/fixtures/understanding/cases.test.json', 'utf8')) as { cases: { expect: unknown }[] };
  const testTargets = new Set(JSON.stringify(test.cases.map((c) => c.expect)).match(/"(?:add|set|remove)":"(p_[a-z_]+)"/g)!.map((m) => m.split('"')[3]));
  const dev = JSON.parse(readFileSync('tests/fixtures/understanding/cases.dev.json', 'utf8')) as { cases: { expect: unknown }[] };
  const devTargets = new Set(JSON.stringify(dev.cases.map((c) => c.expect)).match(/"(?:add|set|remove)":"(p_[a-z_]+)"/g)!.map((m) => m.split('"')[3]));
  const shop = benchShop('en');
  const nameOf = (id: string) => shop.products.find((p) => p.id === id)!.name;
  // Targets the held-out set shares with the dev set (staples asked for directly) are allowed; test-only targets are not.
  const testOnly = [...testTargets].filter((id) => !devTargets.has(id)).map(nameOf);
  const leaked = TRAINING_PRODUCT_NAMES.filter((n) => testOnly.includes(n));
  expect(leaked).toEqual([]);

  mkdirSync('services/train/data', { recursive: true });
  const write = (f: string, n: number, seed: number) => {
    const ex = makeExamples(n, seed);
    writeFileSync(`services/train/data/${f}.jsonl`, ex.map((e) => JSON.stringify({ messages: e.messages })).join('\n') + '\n');
    const kinds: Record<string, number> = {};
    for (const e of ex) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
    return kinds;
  };
  const summary = { train: write('train', 2400, 7), valid: write('valid', 240, 99), testOnlyTargetsExcluded: testOnly };
  writeFileSync('services/train/data/summary.json', JSON.stringify(summary, null, 1));
});
