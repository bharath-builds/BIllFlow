import { describe, expect, it, vi } from 'vitest';
import { LIVE_UPDATE_SAMPLES, LiveTranscription } from '../src/voice/liveTranscription';

const chunk = () => new Float32Array(LIVE_UPDATE_SAMPLES).fill(0.2);
const settle = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };

describe('live local transcription', () => {
  it('shows revised words before recording ends, using growing audio prefixes', async () => {
    const transcribe = vi.fn().mockResolvedValueOnce({ text: 'పప్పు' }).mockResolvedValueOnce({ text: 'పప్పు రెండు కిలోలు' });
    const onText = vi.fn();
    const live = new LiveTranscription(transcribe, onText);
    live.push(chunk(), true);
    await settle();
    expect(onText).toHaveBeenLastCalledWith('పప్పు');
    live.push(chunk(), true);
    await settle();
    expect(onText).toHaveBeenLastCalledWith('పప్పు రెండు కిలోలు');
    expect(transcribe.mock.calls.map(([audio]) => audio.length)).toEqual([LIVE_UPDATE_SAMPLES, LIVE_UPDATE_SAMPLES * 2]);
    live.stop();
  });

  it('does not transcribe silence before speech', () => {
    const transcribe = vi.fn();
    const live = new LiveTranscription(transcribe, vi.fn());
    for (let i = 0; i < 20; i++) live.push(new Float32Array(512), false);
    expect(transcribe).not.toHaveBeenCalled();
    live.stop();
  });

  it('keeps one request in flight and uses the latest audio after a slow request', async () => {
    let resolve!: (value: { text: string }) => void;
    const first = new Promise<{ text: string }>((done) => { resolve = done; });
    const transcribe = vi.fn().mockReturnValueOnce(first).mockResolvedValue({ text: 'పప్పు రెండు కిలోలు' });
    const live = new LiveTranscription(transcribe, vi.fn());
    live.push(chunk(), true);
    live.push(chunk(), true);
    live.push(chunk(), true);
    expect(transcribe).toHaveBeenCalledTimes(1);
    resolve({ text: 'పప్పు' });
    await settle();
    live.push(chunk(), true);
    expect(transcribe).toHaveBeenCalledTimes(2);
    expect(transcribe.mock.calls[1][0].length).toBe(LIVE_UPDATE_SAMPLES * 4);
    live.stop();
  });

  it('aborts a pending preview and discards its late text when recording ends', async () => {
    let resolve!: (value: { text: string }) => void;
    const pending = new Promise<{ text: string }>((done) => { resolve = done; });
    const transcribe = vi.fn(() => pending);
    const onText = vi.fn();
    const live = new LiveTranscription(transcribe, onText);
    live.push(chunk(), true);
    const signal = (transcribe.mock.calls[0] as unknown as [Float32Array, AbortSignal])[1];
    live.stop();
    expect(signal.aborted).toBe(true);
    resolve({ text: 'पुराने शब्द' });
    await settle();
    expect(onText).not.toHaveBeenCalled();
  });

  it('keeps the last words when a preview is empty or fails, and continues trying', async () => {
    const transcribe = vi.fn().mockResolvedValueOnce({ text: 'పప్పు' }).mockResolvedValueOnce({ text: '' }).mockRejectedValueOnce(new Error('busy')).mockResolvedValueOnce({ text: 'పప్పు రెండు' });
    const onText = vi.fn();
    const live = new LiveTranscription(transcribe, onText);
    for (let i = 0; i < 4; i++) { live.push(chunk(), true); await settle(); }
    expect(onText.mock.calls).toEqual([['పప్పు'], ['పప్పు రెండు']]);
    live.stop();
  });
});
