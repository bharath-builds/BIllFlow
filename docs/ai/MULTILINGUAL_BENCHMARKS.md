# Multilingual benchmarks

## What is measured, and what is not

- **Typed, the 120-command recording script** (`tests/fixtures/human-speech/commands.json`, 20 per language): the parser gets **120/120** (`tests/command-script.test.ts`). Before today's fixes it got 87/120 (see INTENT_ROUTING.md).
- **Speech.** The same 120 sentences were spoken by this Mac's built-in voices: Lekha for hi (also reading Marathi), Isha for en, Geeta for te, Vani for ta, Piya for bn.

  **This is synthetic speech**: one clean voice per language, no shop noise. It is not a measure of real shopkeepers.
- **Human recordings.** None exist yet. The script and folder are ready (`tests/fixtures/human-speech/`). No recordings or scores have been made up.

## Speech → intent (MLX Whisper, synthetic voices)

Intent correct out of 20; the parser's ceiling on the exact text is 20/20 in every language.

| Language | whisper-small (MLX) | whisper-large-v3-turbo (MLX) | turbo median time | turbo real-time factor |
|---|---|---|---|---|
| Hindi | 9 | 10 | 447 ms | 0.33 |
| English | 19 | 19 | 397 ms | 0.23 |
| Telugu | 0 | 8 | 519 ms | 0.29 |
| Tamil | 12 | 11 | 447 ms | 0.28 |
| Marathi | 4 | 11 | 450 ms | 0.30 |
| Bengali | 3 | 6 | 481 ms | 0.33 |

**Reading.**

- English is good.
- Indian languages are poor with Whisper on this audio: wrong script (Bengali written in Devanagari) and misheard numbers. The Hindi set is romanised text read by a Hindi voice, which is itself a handicap.
- This is the case for IndicConformer (MIT, AI4Bharat), which needs the owner's Hugging Face login to download.
- Process memory during the run: about 460 MB of RSS. MLX allocates on the GPU in unified memory, which RSS may not show, so memory pressure for the whole system is still to be measured.
- turbo's first-call time (241 s) included downloading the model.

## Voice activity detection (Silero v5, browser)

| What | Result |
|---|---|
| Synthetic sentence with 1 s of silence either side | Speech start found at 0.9–1.3 s; end within 0.9 s of the last word (`tests/vad.test.ts`, real model) |
| Silence | Peak probability < 0.1 |
| Chrome on this Mac | Loads in 388 ms; 0.22 ms per 32 ms frame |
