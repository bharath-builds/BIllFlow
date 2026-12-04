import { appVad, BARGE_IN, runVad } from './vad';

/**
 * Barge-in: while the app is speaking in conversation mode, the microphone
 * stays open (with the browser's echo cancellation) and Silero VAD listens
 * for the shopkeeper. Clear speech of at least a quarter second stops the
 * app's voice at once.
 *
 * It is only safe if the app cannot hear itself. That depends on the device
 * (speakers, microphone, the browser's echo canceller, and whether the voice is
 * played by the browser or by the operating system), so it is measured, not
 * assumed: `selfHearingTest` plays the app's own voice with the microphone
 * open. If the VAD hears speech, barge-in stays off on this device and the
 * microphone remains closed while the app speaks, as before.
 */

export interface SelfTestResult {
  ok: boolean;
  detail: string;
  /** Highest speech probability heard while the app spoke (0..1). */
  peak: number;
}

const MIC: MediaTrackConstraints = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };

export async function selfHearingTest(speakSample: () => Promise<void>): Promise<SelfTestResult> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return { ok: false, detail: 'No microphone access in this browser.', peak: 0 };
  const vad = await appVad();
  if (!vad) return { ok: false, detail: 'The voice detector could not load.', peak: 0 };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: MIC });
  } catch {
    return { ok: false, detail: 'Microphone permission was not given.', peak: 0 };
  }
  const settings = stream.getAudioTracks()[0]?.getSettings?.() ?? {};
  if (settings.echoCancellation === false) {
    stream.getTracks().forEach((t) => t.stop());
    return { ok: false, detail: 'This browser does not cancel echo on this microphone.', peak: 0 };
  }
  let heard = false;
  let peak = 0;
  const stop = await runVad(
    vad,
    stream,
    BARGE_IN,
    (e) => {
      if (e.type === 'start') heard = true;
    },
    (p) => (peak = Math.max(peak, p)),
  );
  try {
    await speakSample();
    // The tail of the voice can still be in the room.
    await new Promise((r) => setTimeout(r, 400));
  } finally {
    stop();
    stream.getTracks().forEach((t) => t.stop());
  }
  return heard
    ? { ok: false, detail: 'The microphone heard the app’s own voice, so interrupting stays off on this device.', peak }
    : { ok: true, detail: 'The app did not hear itself. You can speak over it to interrupt.', peak };
}

/** Listen for the shopkeeper while the app speaks. Returns a function that stops listening. */
export async function watchForBargeIn(onSpeech: () => void): Promise<() => void> {
  const vad = await appVad();
  if (!vad || !navigator.mediaDevices?.getUserMedia) return () => {};
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: MIC });
  } catch {
    return () => {};
  }
  let fired = false;
  const stop = await runVad(vad, stream, BARGE_IN, (e) => {
    if (e.type === 'start' && !fired) {
      fired = true;
      onSpeech();
    }
  });
  return () => {
    stop();
    stream.getTracks().forEach((t) => t.stop());
  };
}
