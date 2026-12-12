import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { balanceOf } from '../../src/domain/ledger';
import { runText } from '../../src/state/executor';
import { transcribe, vocabularyPrompt } from '../../src/voice/whisper';
import { fresh, NOW } from '../helpers';

// Opt in with COUNTER_AUDIO=1 on macOS with the Isha voice and local whisper-server.
// Exercise a complete transaction across turns, including the spoken confirmation.
it.skipIf(process.env.COUNTER_AUDIO !== '1')('bills and corrects a synthetic English order and credits the exact balance', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'billflow-counter-'));
  const start = fresh('en');
  let state = start;
  const lines = [
    'Two kilos of rice, one kilo of sugar and one kilo of flour.',
    'Change sugar to two kilos.',
    'Put it on Ramesh’s account.',
    'Yes.',
  ];
  try {
    for (const [index, line] of lines.entries()) {
      const aiff = join(dir, index + '.aiff');
      const wav = join(dir, index + '.wav');
      execFileSync('say', ['-v', 'Isha', '-o', aiff, line]);
      execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', aiff, wav]);
      const audio = Uint8Array.from(readFileSync(wav));
      const heard = await transcribe('http://127.0.0.1:8080', audio, 'en', vocabularyPrompt(state.data));
      const out = runText(state, heard.text, { source: 'voice', confidence: heard.confidence, now: NOW + index * 5_000 });
      console.log(heard.text, '→', out.result.message);
      state = out;
      if (index === 2) expect(state.ctx.pending).toMatchObject({ kind: 'confirm_credit', customerId: 'cust_ramesh', totalPaise: 25000 });
      if (index < 3) expect(state.data.bills.length).toBe(start.data.bills.length);
    }
    const bill = state.data.bills.at(-1);
    expect(state.data.bills.length).toBe(start.data.bills.length + 1);
    expect(bill).toMatchObject({ method: 'credit', customerId: 'cust_ramesh', totalPaise: 25000 });
    expect(bill?.items.map((item) => [item.productId, item.qtyMilli])).toEqual([
      ['p_chawal', 2000], ['p_cheeni', 2000], ['p_atta', 1000],
    ]);
    expect(balanceOf(state.data.ledger, 'cust_ramesh') - balanceOf(start.data.ledger, 'cust_ramesh')).toBe(25000);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 150_000);
