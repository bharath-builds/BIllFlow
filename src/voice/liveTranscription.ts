/** Refresh the visible words roughly twice a second while local audio is still arriving. */
export const LIVE_UPDATE_SAMPLES = 9_600; // 600 ms at 16 kHz
const PAD_SAMPLES = 5_120;

export type Transcription = { text: string; confidence?: number };
export type TranscribeAudio = (audio: Float32Array, signal: AbortSignal) => Promise<Transcription>;

/**
 * Transcribe growing audio prefixes for display only. Keep one request in flight;
 * slow engines skip intermediate prefixes instead of building a request queue.
 * Only the separate, final transcription may execute a command.
 */
export class LiveTranscription {
  private padding: Float32Array[] = [];
  private paddingSamples = 0;
  private chunks: Float32Array[] = [];
  private samples = 0;
  private sentSamples = 0;
  private heard = false;
  private active = true;
  private request: AbortController | null = null;

  constructor(private readonly transcribe: TranscribeAudio, private readonly onText: (text: string) => void) {}

  push(frame: Float32Array, speech: boolean) {
    if (!this.active) return;
    if (!this.heard) {
      if (!speech) {
        this.padding.push(frame);
        this.paddingSamples += frame.length;
        while (this.paddingSamples > PAD_SAMPLES && this.padding.length > 1) {
          this.paddingSamples -= this.padding.shift()!.length;
        }
        return;
      }
      this.heard = true;
      this.chunks = this.padding;
      this.samples = this.paddingSamples;
      this.padding = [];
    }
    this.chunks.push(frame);
    this.samples += frame.length;
    if (this.request || this.samples - this.sentSamples < LIVE_UPDATE_SAMPLES) return;

    const audio = new Float32Array(this.samples);
    let offset = 0;
    for (const chunk of this.chunks) {
      audio.set(chunk, offset);
      offset += chunk.length;
    }
    this.sentSamples = this.samples;
    const request = new AbortController();
    this.request = request;
    void this.transcribe(audio, request.signal).then((result) => {
      const text = result.text.trim();
      if (this.active && !request.signal.aborted && text) this.onText(text);
    }).catch(() => {
      // A failed preview must not stop recording. The final request reports errors.
    }).finally(() => {
      if (this.request === request) this.request = null;
    });
  }

  stop() {
    this.active = false;
    this.request?.abort();
    this.request = null;
    this.padding = [];
    this.chunks = [];
  }
}
