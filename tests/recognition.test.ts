import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { END_PAUSE_MS, joinSegments, listen, SILENCE_MS } from '../src/voice/recognition';

/** A stand-in for the browser's SpeechRecognition that the test drives by hand. */
class FakeRecognition {
  static last: FakeRecognition;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  stopped = false;
  constructor() {
    FakeRecognition.last = this;
  }
  start() {
    this.onstart?.();
  }
  stop() {
    this.stopped = true;
  }
  abort() {
    this.stopped = true;
  }
  /** pieces: [text, isFinal, ...other guesses] */
  say(pieces: [string, boolean, ...string[]][]) {
    const results = pieces.map(([t, isFinal, ...alts]) => Object.assign([{ transcript: t, confidence: 0.8 }, ...alts.map((a) => ({ transcript: a, confidence: 0.1 }))], { isFinal }));
    this.onresult?.({ resultIndex: 0, results });
  }
}

function handlers() {
  return { onInterim: vi.fn(), onFinal: vi.fn(), onError: vi.fn() };
}

describe('browser listening', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  it('listens continuously, so a breath between items does not end the sentence', () => {
    const h = handlers();
    listen('hi-IN', h);
    const rec = FakeRecognition.last;
    expect(rec.continuous).toBe(true);
    rec.say([['chawal do kilo', true]]);
    vi.advanceTimersByTime(END_PAUSE_MS - 300); // a breath
    rec.say([['chawal do kilo', true], ['aur cheeni ek kilo', true]]);
    expect(h.onFinal).not.toHaveBeenCalled();
    vi.advanceTimersByTime(END_PAUSE_MS + 10);
    expect(h.onFinal).toHaveBeenCalledWith('chawal do kilo aur cheeni ek kilo', undefined, undefined);
  });

  it('waits for the shopkeeper to start before giving up', () => {
    const h = handlers();
    listen('hi-IN', h);
    vi.advanceTimersByTime(SILENCE_MS - 100);
    expect(h.onError).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(h.onError).toHaveBeenCalledWith('no-speech');
  });

  it('passes the other guesses on when the sentence came in one piece', () => {
    const h = handlers();
    listen('hi-IN', h);
    FakeRecognition.last.say([['ramesh ka kitna baki hai', true, 'ramesh ka kitne baaki hai']]);
    vi.advanceTimersByTime(END_PAUSE_MS + 10);
    expect(h.onFinal).toHaveBeenCalledWith('ramesh ka kitna baki hai', 0.8, ['ramesh ka kitne baaki hai']);
  });

  it('keeps what was heard when the browser reports a late error', () => {
    const h = handlers();
    listen('hi-IN', h);
    const rec = FakeRecognition.last;
    rec.say([['maggi teen packet', false]]);
    rec.onerror?.({ error: 'network' });
    expect(h.onFinal).toHaveBeenCalledWith('maggi teen packet', undefined, undefined);
    expect(h.onError).not.toHaveBeenCalled();
  });

  it('stop delivers what was heard so far', () => {
    const h = handlers();
    const s = listen('hi-IN', h);
    FakeRecognition.last.say([['daal do', false]]);
    s.stop();
    expect(h.onFinal).toHaveBeenCalledWith('daal do', undefined, undefined);
  });
});

describe('joining pieces of one listen', () => {
  it('does not double what Chrome on Android repeats', () => {
    expect(joinSegments(['chawal do kilo', 'chawal do kilo aur daal'])).toBe('chawal do kilo aur daal');
    expect(joinSegments(['chawal do kilo aur daal', 'aur daal'])).toBe('chawal do kilo aur daal');
    expect(joinSegments(['chawal do kilo', 'cheeni ek kilo'])).toBe('chawal do kilo cheeni ek kilo');
  });
});
