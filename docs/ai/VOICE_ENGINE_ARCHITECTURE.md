# Voice engine architecture

## Listening (built)

- **Microphone.** `getUserMedia` with echo cancellation, noise suppression and auto gain.
- **End of speech.** Silero VAD v5 (MIT, 2.2 MB ONNX) runs in the browser through onnxruntime-web (MIT, wasm build only, loaded lazily).
  - It processes 32 ms frames with 64 samples of context. Speech starts at p ≥ 0.5 held for 96 ms, and ends after 700 ms below 0.35. 320 ms of audio before the start is kept, so the first syllable is not cut.
  - Measured in Chrome on this Mac: the model loads in 388 ms, then takes 0.22 ms per 32 ms frame.
  - If it does not load within 1.5 s, the old loudness check is used instead.
- **Recognition.**
  - The browser's own recognition is the default.
  - whisper.cpp on this computer is used if configured, with the shop's vocabulary as a hint.
  - MLX Whisper and IndicConformer have been measured (see MULTILINGUAL_BENCHMARKS.md) but are not wired in as providers.

## Speaking

- **Text.** Every reply is turned into spoken words first (`voice/spoken.ts`), so no voice ever reads a digit:
  - ₹1,25,000 → "एक लाख पच्चीस हज़ार रुपये"
  - 1.5 kg → "डेढ़ किलो"
  - ₹99.50 → "निन्यानवे रुपये और पचास पैसे"

  This covers six languages, including Tamil and Telugu combining forms and Marathi and Tamil fused hundreds and thousands.
- **Natural voice (built, optional).** Settings → Local AI → "Natural voice on this computer" (`src/voice/naturalVoice.ts`). The voices are the owner's blind-listening picks:

  | Language | Voice | Licence |
  |---|---|---|
  | Hindi | Kokoro `hf_alpha` | Apache-2.0 |
  | English | Kokoro `bf_emma` | Apache-2.0 |
  | Telugu, Tamil, Marathi, Bengali | OmniVoice, the chosen female voice (cloned from the owner's pick) | **CC BY-NC 4.0: hackathon demo only**, with the credit shown in Settings |

  How a reply is spoken:
  1. The reply is cut into pieces (`speechPieces`): sentences, and also clauses at commas for the slower OmniVoice.
  2. Piece 1 is requested; each next piece is requested as soon as the one before it has arrived, and pieces play in order.
  3. If piece 1 does not arrive within 6 s, or the service fails, the device voice says what is left. Nothing is lost. The service is then skipped for 30 s.
  4. `stopSpeaking()` stops both voices, so barge-in and a new turn cut the natural voice too.
  5. Text with a digit is never sent (the service refuses digits too); the device voice reads it.
  6. The app warms the voice when it opens and when the setting is switched on; concurrent warm-ups share one request.
- **Device voice.** SpeechSynthesis: the default, and the fallback whenever the natural voice is off, down or slow.
- **Gaps.** Telugu, Tamil, Marathi and Bengali have no commercial-licence neural voice yet: OmniVoice is demo-only. Indic Parler-TTS (Apache-2.0) and IndicF5 (MIT) are downloaded (2026-12-05), not yet evaluated.

## Conversation mode and barge-in (built)

- **Conversation mode** (Settings → Local AI): after each reply the app listens again; a pause ends the conversation.
- **Barge-in** is on in conversation mode only if this device passes the self-hearing test.
  - The test plays the app's own voice with the microphone open.
  - If Silero hears speech, barge-in stays off on this device and the microphone stays closed while the app speaks.
- The recogniser itself is never open while the app speaks. Barge-in uses only the VAD, then stops the voice, and the next turn listens as usual.
