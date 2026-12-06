// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { BARGE_IN, COMMAND, FRAME, FRAME_MS, FrameResampler, Segmenter, SileroVad } from '../src/voice/vad';

const frame = (v = 0) => new Float32Array(FRAME).fill(v);
const frames = (ms: number) => Math.round(ms / FRAME_MS);

describe('segmenter', () => {
  it('starts after the minimum speech, ends after the silence, keeps padding', () => {
    const seg = new Segmenter(COMMAND);
    const events: string[] = [];
    let audio: Float32Array | null = null;
    for (let i = 0; i < 20; i++) seg.push(frame(0.01), 0.05);
    for (let i = 0; i < 30; i++) {
      const e = seg.push(frame(0.5), 0.9);
      if (e) events.push(e.type);
    }
    for (let i = 0; i < frames(COMMAND.endSilenceMs) + 2; i++) {
      const e = seg.push(frame(0), 0.05);
      if (e) {
        events.push(e.type);
        if (e.type === 'end') audio = e.audio;
      }
    }
    expect(events).toEqual(['start', 'end']);
    // padding (10 frames) + 30 speech + the silence that ended it
    expect(audio!.length).toBe((frames(COMMAND.padMs) + 30 + frames(COMMAND.endSilenceMs)) * FRAME);
  });

  it('ignores a click shorter than the minimum speech', () => {
    const seg = new Segmenter(BARGE_IN);
    const out = [seg.push(frame(), 0.95), seg.push(frame(), 0.95), seg.push(frame(), 0.1)];
    expect(out.every((e) => e === null)).toBe(true);
    expect(seg.speaking).toBe(false);
  });

  it('a short dip inside speech does not end the utterance', () => {
    const seg = new Segmenter(COMMAND);
    for (let i = 0; i < 5; i++) seg.push(frame(), 0.9);
    for (let i = 0; i < frames(COMMAND.endSilenceMs) - 2; i++) expect(seg.push(frame(), 0.1)).toBeNull();
    expect(seg.push(frame(), 0.9)).toBeNull();
    expect(seg.speaking).toBe(true);
  });
});

describe('resampler', () => {
  it('turns 48 kHz into 16 kHz frames, across chunk borders', () => {
    const rs = new FrameResampler(48_000);
    const out: Float32Array[] = [];
    const ramp = (start: number, n: number) => Float32Array.from({ length: n }, (_, i) => (start + i) / 48_000);
    // 1 s of a ramp in uneven chunks
    let at = 0;
    for (const n of [1000, 4096, 777, 48_000 - 1000 - 4096 - 777]) {
      rs.push(ramp(at, n), (f) => out.push(new Float32Array(f)));
      at += n;
    }
    expect(out.length).toBe(Math.floor(16_000 / FRAME));
    const flat = out.flatMap((f) => [...f]);
    // sample k of the output is input sample 3k: value 3k/48000 = k/16000
    for (const k of [0, 1, 511, 512, 5000, 15_000]) expect(flat[k]).toBeCloseTo(k / 16_000, 6);
  });
});

describe('silero (real model)', () => {
  const model = path.resolve('public/models/silero-vad/model.onnx');
  const canSay = process.platform === 'darwin';
  it.skipIf(!canSay)('finds the speech in a synthesized clip and none in silence', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vad-'));
    execFileSync('say', ['-o', path.join(dir, 'a.aiff'), 'Daal do kilo, chawal paanch kilo.']);
    execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', path.join(dir, 'a.aiff'), path.join(dir, 'a.wav')]);
    const buf = fs.readFileSync(path.join(dir, 'a.wav'));
    let o = 12;
    while (buf.toString('ascii', o, o + 4) !== 'data') o += 8 + buf.readUInt32LE(o + 4);
    const n = buf.readUInt32LE(o + 4) / 2;
    // One second before the clip; two after, longer than the pause that ends a command.
    const audio = new Float32Array(16_000 + n + 32_000);
    for (let i = 0; i < n; i++) audio[16_000 + i] = buf.readInt16LE(o + 8 + i * 2) / 32768;
    const vad = await SileroVad.load(new Uint8Array(fs.readFileSync(model)));
    const seg = new Segmenter(COMMAND);
    const events: { type: string; at: number }[] = [];
    for (let i = 0; i + FRAME <= audio.length; i += FRAME) {
      const f = audio.slice(i, i + FRAME);
      const e = seg.push(f, await vad.prob(f));
      if (e) events.push({ type: e.type, at: i / 16_000 });
    }
    expect(events.map((e) => e.type)).toEqual(['start', 'end']);
    expect(events[0].at).toBeGreaterThan(0.9);
    expect(events[0].at).toBeLessThan(1.3);
    // ends within the silence window after the clip
    expect(events[1].at).toBeGreaterThan((16_000 + n) / 16_000);
    expect(events[1].at).toBeLessThan((16_000 + n) / 16_000 + COMMAND.endSilenceMs / 1000 + 0.2);
    vad.reset();
    let maxSilent = 0;
    for (let i = 0; i < 30; i++) maxSilent = Math.max(maxSilent, await vad.prob(new Float32Array(FRAME)));
    expect(maxSilent).toBeLessThan(0.1);
  }, 30_000);
});
