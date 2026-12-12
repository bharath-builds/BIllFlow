/**
 * Voice activity detection with Silero VAD v5 (MIT, 2.2 MB ONNX, in
 * public/models/silero-vad) running in the browser through onnxruntime-web
 * (MIT). It replaces the loudness threshold for deciding when the shopkeeper
 * has finished speaking, and it is what barge-in listens with.
 *
 * Everything here is optional: if the model or the runtime cannot load, the
 * caller keeps the loudness detector (see whisper.ts) and nothing else changes.
 */

export const VAD_RATE = 16_000;
/** Silero v5 takes 512-sample frames at 16 kHz (32 ms) plus 64 samples of context. */
export const FRAME = 512;
const CONTEXT = 64;
export const FRAME_MS = (FRAME / VAD_RATE) * 1000;

export interface SegmenterOptions {
  /** Probability at which speech starts. */
  startAt: number;
  /** Probability below which a frame counts as silence (hysteresis). */
  endAt: number;
  /** Speech must last this long before it counts (filters clicks and coughs). */
  minSpeechMs: number;
  /** This much silence ends the utterance. */
  endSilenceMs: number;
  /** Audio kept from before speech started, so the first syllable is not cut. */
  padMs: number;
}

/** For dictating a command: a real pause ends it, a breath between items ("chawal do kilo… aur cheeni") does not. */
export const COMMAND: SegmenterOptions = { startAt: 0.5, endAt: 0.35, minSpeechMs: 96, endSilenceMs: 1300, padMs: 320 };
/** For barge-in while the app speaks: stricter, so only clear speech interrupts. */
export const BARGE_IN: SegmenterOptions = { startAt: 0.7, endAt: 0.5, minSpeechMs: 256, endSilenceMs: 400, padMs: 320 };

export type SegmentEvent = { type: 'start' } | { type: 'end'; audio: Float32Array };

/**
 * Turns per-frame speech probabilities into utterances. Pure and synchronous,
 * so it is tested without a microphone.
 */
export class Segmenter {
  private pre: Float32Array[] = [];
  private speech: Float32Array[] = [];
  private speechFrames = 0;
  private silentFrames = 0;
  private started = false;
  private readonly minFrames: number;
  private readonly endFrames: number;
  private readonly padFrames: number;

  constructor(private readonly o: SegmenterOptions = COMMAND) {
    this.minFrames = Math.max(1, Math.round(o.minSpeechMs / FRAME_MS));
    this.endFrames = Math.max(1, Math.round(o.endSilenceMs / FRAME_MS));
    this.padFrames = Math.round(o.padMs / FRAME_MS);
  }

  get speaking(): boolean {
    return this.started;
  }

  push(frame: Float32Array, prob: number): SegmentEvent | null {
    if (!this.started) {
      if (prob >= this.o.startAt) {
        this.speech.push(frame);
        this.speechFrames++;
        if (this.speechFrames >= this.minFrames) {
          this.started = true;
          this.silentFrames = 0;
          return { type: 'start' };
        }
        return null;
      }
      // A blip shorter than minSpeechMs: it becomes padding, not speech.
      for (const f of this.speech) this.keepPre(f);
      this.speech = [];
      this.speechFrames = 0;
      this.keepPre(frame);
      return null;
    }
    this.speech.push(frame);
    this.silentFrames = prob < this.o.endAt ? this.silentFrames + 1 : 0;
    if (this.silentFrames < this.endFrames) return null;
    const audio = concat([...this.pre, ...this.speech]);
    this.reset();
    return { type: 'end', audio };
  }

  /** End now (the stop button, or the length limit): whatever speech there is. */
  flush(): Float32Array | null {
    if (!this.started) return null;
    const audio = concat([...this.pre, ...this.speech]);
    this.reset();
    return audio;
  }

  reset() {
    this.pre = [];
    this.speech = [];
    this.speechFrames = 0;
    this.silentFrames = 0;
    this.started = false;
  }

  private keepPre(f: Float32Array) {
    this.pre.push(f);
    if (this.pre.length > this.padFrames) this.pre.shift();
  }
}

export function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * Streaming resampler (linear interpolation) from the microphone's rate to
 * 16 kHz, emitting whole 512-sample frames. Speech is band-limited well below
 * 8 kHz after the browser's processing, so linear interpolation is enough for
 * detection; whisper gets the OfflineAudioContext resample of the full clip.
 */
export class FrameResampler {
  private pos = 0;
  private last = 0;
  private buf = new Float32Array(FRAME);
  private fill = 0;
  private readonly step: number;

  constructor(inputRate: number) {
    this.step = inputRate / VAD_RATE;
  }

  push(input: Float32Array, onFrame: (f: Float32Array) => void) {
    // `pos` is the next output sample's position in input coordinates, relative to input[0]; -1 is the previous chunk's last sample.
    while (this.pos <= input.length - 1) {
      const i = Math.floor(this.pos);
      const t = this.pos - i;
      const a = i < 0 ? this.last : input[i];
      const b = i + 1 < input.length ? input[i + 1] : a;
      this.buf[this.fill++] = a + (b - a) * t;
      if (this.fill === FRAME) {
        onFrame(this.buf);
        this.buf = new Float32Array(FRAME);
        this.fill = 0;
      }
      this.pos += this.step;
    }
    this.pos -= input.length;
    this.last = input[input.length - 1] ?? this.last;
  }
}

type Ort = typeof import('onnxruntime-web');
type OrtSession = import('onnxruntime-web').InferenceSession;
type OrtTensor = import('onnxruntime-web').Tensor;

/** Silero VAD v5. Load once; `prob` is called for each 512-sample frame, in order. */
export class SileroVad {
  private state: OrtTensor;
  private context = new Float32Array(CONTEXT);
  private readonly sr: OrtTensor;

  private constructor(
    private readonly ort: Ort,
    private readonly session: OrtSession,
  ) {
    this.state = new ort.Tensor('float32', new Float32Array(2 * 128), [2, 1, 128]);
    this.sr = new ort.Tensor('int64', BigInt64Array.from([BigInt(VAD_RATE)]), []);
  }

  /** `model` is the ONNX bytes or a URL. `wasm` points the runtime at its .wasm file. */
  static async load(model: string | Uint8Array, wasm?: string): Promise<SileroVad> {
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.numThreads = 1; // no cross-origin isolation needed
    if (wasm) ort.env.wasm.wasmPaths = { wasm };
    const bytes = typeof model === 'string' ? new Uint8Array(await (await fetch(model)).arrayBuffer()) : model;
    const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    return new SileroVad(ort, session);
  }

  reset() {
    this.state = new this.ort.Tensor('float32', new Float32Array(2 * 128), [2, 1, 128]);
    this.context = new Float32Array(CONTEXT);
  }

  async prob(frame: Float32Array): Promise<number> {
    const input = new Float32Array(CONTEXT + FRAME);
    input.set(this.context);
    input.set(frame, CONTEXT);
    const out = await this.session.run({ input: new this.ort.Tensor('float32', input, [1, CONTEXT + FRAME]), state: this.state, sr: this.sr });
    this.state = out.stateN as OrtTensor;
    this.context = frame.slice(FRAME - CONTEXT);
    return (out.output.data as Float32Array)[0];
  }
}

let shared: Promise<SileroVad | null> | null = null;

/** The app's VAD, loaded on first use from /models (works offline once cached). Null if it cannot load. */
export function appVad(): Promise<SileroVad | null> {
  shared ??= (async () => {
    try {
      const wasm = (await import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url')).default;
      return await SileroVad.load(`${import.meta.env.BASE_URL}models/silero-vad/model.onnx`, wasm);
    } catch {
      return null;
    }
  })();
  return shared;
}

/**
 * Run VAD on a live stream. Calls `onEvent` for speech start/end. Returns a
 * stop function. The AudioContext and processing node are released on stop.
 */
export async function runVad(
  vad: SileroVad,
  stream: MediaStream,
  opts: SegmenterOptions,
  onEvent: (e: SegmentEvent) => void,
  onProb?: (p: number) => void,
  onAudio?: (frame: Float32Array, speech: boolean) => void,
): Promise<() => Float32Array | null> {
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(2048, 1, 1);
  const rs = new FrameResampler(ctx.sampleRate);
  const seg = new Segmenter(opts);
  vad.reset();
  let queue = Promise.resolve();
  let live = true;
  proc.onaudioprocess = (e) => {
    const chunk = new Float32Array(e.inputBuffer.getChannelData(0));
    rs.push(chunk, (frame) => {
      const f = frame;
      queue = queue.then(async () => {
        if (!live) return;
        const p = await vad.prob(f);
        onProb?.(p);
        const wasSpeaking = seg.speaking;
        const ev = seg.push(f, p);
        onAudio?.(f, wasSpeaking || seg.speaking);
        if (ev && live) onEvent(ev);
      });
    });
  };
  source.connect(proc);
  proc.connect(ctx.destination);
  return () => {
    live = false;
    proc.onaudioprocess = null;
    proc.disconnect();
    source.disconnect();
    void ctx.close();
    return seg.flush();
  };
}
