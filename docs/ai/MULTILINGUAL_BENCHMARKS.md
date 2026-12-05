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
- This was the case for testing IndicConformer (MIT, AI4Bharat); it has now been measured (see "IndicConformer vs Whisper" below).
- Process memory during the run: about 460 MB of RSS. MLX allocates on the GPU in unified memory, which RSS may not show, so memory pressure for the whole system is still to be measured.
- turbo's first-call time (241 s) included downloading the model.

## Voice activity detection (Silero v5, browser)

| What | Result |
|---|---|
| Synthetic sentence with 1 s of silence either side | Speech start found at 0.9–1.3 s; end within 0.9 s of the last word (`tests/vad.test.ts`, real model) |
| Silence | Peak probability < 0.1 |
| Chrome on this Mac | Loads in 388 ms; 0.22 ms per 32 ms frame |

## IndicConformer vs Whisper (synthetic voices)

Same 120 synthetic sentences and the same macOS voices as above (Lekha for hi and mr, Isha for en, Geeta for te, Vani for ta, Piya for bn). **Synthetic speech, not real shopkeepers.** Scored by the same parser (`tests/live/stt-intent.livetest.ts`); parser ceiling is 20/20 in every language.

- IndicConformer: `ai4bharat/indic-conformer-600m-multilingual` (MIT), run by `services/voice/bench_stt_indic.py`. It ships as ONNX graphs; on this Mac it runs on the **CPU** (onnxruntime CPU provider). MPS does not apply to ONNX; the CoreML provider was tried on the encoder and was slower than CPU on a test clip, so it was not used. Each decoding ran in its own process.
- Whisper: MLX on the Apple GPU (numbers from the run above).
- Peak memory is process RSS. For IndicConformer on CPU that includes all the weights. For MLX Whisper it does **not** include GPU allocations in unified memory, so the Whisper figures understate its real footprint; the two columns are not like for like.
- Time to first transcript: whisper-small 3.0 s; turbo 242 s (included the download); IndicConformer 1.5 s (CTC) / 1.4 s (RNNT), weights already on disk.

Intent correct /20, median time per command, median real-time factor (time ÷ audio length), peak RSS.

**Hindi**

| Model | Intent /20 | Median | RTF | Peak RSS |
|---|---|---|---|---|
| whisper-small (MLX) | 9 | 173 ms | 0.128 | 459 MB |
| whisper-large-v3-turbo (MLX) | 10 | 447 ms | 0.326 | 458 MB |
| IndicConformer CTC | 10 | 52 ms | 0.038 | 2,902 MB |
| IndicConformer RNNT | 10 | 62 ms | 0.043 | 2,880 MB |

**English**

| Model | Intent /20 | Median | RTF | Peak RSS |
|---|---|---|---|---|
| whisper-small (MLX) | 19 | 121 ms | 0.070 | 459 MB |
| whisper-large-v3-turbo (MLX) | 19 | 397 ms | 0.233 | 458 MB |
| IndicConformer CTC / RNNT | not supported | – | – | – |

**Telugu**

| Model | Intent /20 | Median | RTF | Peak RSS |
|---|---|---|---|---|
| whisper-small (MLX) | 0 | 974 ms | 0.557 | 459 MB |
| whisper-large-v3-turbo (MLX) | 8 | 519 ms | 0.286 | 458 MB |
| IndicConformer CTC | 19 | 57 ms | 0.035 | 2,902 MB |
| IndicConformer RNNT | 19 | 66 ms | 0.040 | 2,880 MB |

**Tamil**

| Model | Intent /20 | Median | RTF | Peak RSS |
|---|---|---|---|---|
| whisper-small (MLX) | 12 | 175 ms | 0.106 | 459 MB |
| whisper-large-v3-turbo (MLX) | 11 | 447 ms | 0.276 | 458 MB |
| IndicConformer CTC | 16 | 56 ms | 0.039 | 2,902 MB |
| IndicConformer RNNT | 16 | 63 ms | 0.042 | 2,880 MB |

**Marathi** (read by the Hindi voice)

| Model | Intent /20 | Median | RTF | Peak RSS |
|---|---|---|---|---|
| whisper-small (MLX) | 4 | 194 ms | 0.122 | 459 MB |
| whisper-large-v3-turbo (MLX) | 11 | 450 ms | 0.296 | 458 MB |
| IndicConformer CTC | 15 | 53 ms | 0.036 | 2,902 MB |
| IndicConformer RNNT | 15 | 63 ms | 0.045 | 2,880 MB |

**Bengali**

| Model | Intent /20 | Median | RTF | Peak RSS |
|---|---|---|---|---|
| whisper-small (MLX) | 3 | 954 ms | 0.509 | 459 MB |
| whisper-large-v3-turbo (MLX) | 6 | 481 ms | 0.331 | 458 MB |
| IndicConformer CTC | 14 | 52 ms | 0.037 | 2,902 MB |
| IndicConformer RNNT | 14 | 61 ms | 0.046 | 2,880 MB |

**Reading.**

- On these synthetic voices IndicConformer gets more intents right than turbo in Telugu (19 vs 8), Bengali (14 vs 6), Tamil (16 vs 11) and Marathi (15 vs 11), and ties in Hindi (10 vs 10). It writes each language in its own script, which removes Whisper's wrong-script failures.
- Hindi stays at 10/20 for every model. The Hindi script is romanised text read by the Hindi voice; IndicConformer's misses there are misheard words in the audio (e.g. "tel" heard as "टेलीफ़ोन"), so the audio is a likely limit, not only the recogniser.
- It is fast on CPU: about 50–65 ms per command (RTF about 0.04), roughly 8× faster than turbo on the GPU. CTC and RNNT give the same intent score in every language; transcripts differ in 30 of 100 commands, and CTC is about 10 ms faster.
- It costs memory: about 2.9 GB of RSS, all on the CPU, against about 0.46 GB of RSS for MLX Whisper (which excludes its GPU memory).
- It has no English, so English still needs Whisper (19/20 with either size) or another model alongside it.
