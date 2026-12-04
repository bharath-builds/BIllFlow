# Model evaluation

All measurements were taken on this machine: Apple M5, 16 GB. Raw results are in `services/voice/bench/`.

## Language model (planner)

The test is the planner on sentences the parser does not understand (`tests/live/plans.livetest.ts`). 21 sentences reach the model; 13 more are handled by the parser and skipped.

- **Correct**: the right action on the right item.
- **Declined**: the model or the validator said no, so the parser's answer stands.
- **Wrong**: accepted but not what was meant. It is still only highlighted or asked; nothing is committed.

| Model | Licence | Correct | Declined | Wrong | p50 | p90 | Memory (`ollama ps`) |
|---|---|---|---|---|---|---|---|
| **Qwen3 4B** (`think: false`) | Apache-2.0 | **11** | 9 | **1** | 431 ms | 685 ms | 2.9 GB |
| Qwen2.5 3B | qwen-research (not commercial) | 8 | 11 | 2 | 212 ms | 404 ms | 2.1 GB |
| Qwen2.5 7B | Apache-2.0 | 9 | 7 | 5 | 923 ms | 1,433 ms | 4.6 GB |

**Decision.** Qwen3 4B is the new default. It is the most accurate, licensed for commercial use, and fits in 16 GB beside the app.

**Safety.** All three models were also asserted, on every case, to have saved no bill and recorded no payment.

Gemma was not downloaded: the approval said to try it only if the first candidates failed, and they did not.

**Caveat.** 21 sentences is a small set: the differences are indicative, not significant.

## Speech recognition

See MULTILINGUAL_BENCHMARKS.md.

## Voices (TTS)

| Voice | Licence | Languages | Median synthesis time per sentence | Real-time factor |
|---|---|---|---|---|
| Kokoro-82M | Apache-2.0 | hi, en | 309–384 ms | 0.09 (11× faster than real time) |
| macOS voices (fallback baseline) | OS | all six (Marathi read by the Hindi voice) | 450–546 ms | 0.13–0.20 |
| OmniVoice | **CC-BY-NC, internal only** | all six | ~1.6 s | ~0.7 (MPS) |

**Not measured**, because the models are gated and need the owner's Hugging Face login: Indic Parler-TTS (Apache-2.0), IndicF5 (MIT).

### Do the voices say the amounts right?

Each sample was transcribed back with Whisper turbo (`services/voice/check_amounts.py`). The transcript is shown on the developer page once names are revealed. This is a machine check: Whisper is weak in te/ta/bn (see MULTILINGUAL_BENCHMARKS.md), so a mismatch there is a reason to listen closely, not a verdict.

- **Kokoro, English.** All nine sentences come back with the right amounts in both voices.

  This is after one fix: "ninety-nine" with a hyphen was read as "nine to nine" by bf_emma, so English spoken numbers no longer use hyphens.
- **Kokoro, Hindi.** Every amount comes back right in all four voices, except one: "डेढ़ किलो" (1.5 kg) came back as "8.5" for both female voices (hf_alpha, hf_beta), and right for the male voices. **Listen to this one.**
- **OmniVoice** (internal only). Hindi and Marathi are mostly right. Tamil and Telugu transcripts are unreliable, and two Tamil samples came back as a repeated phrase unrelated to the text. Since it cannot ship, this only informs what a good Indic voice sounds like.

**Naturalness is not scored here.** The owner listens at `#/dev/voices`.

## Owner's listening choice (2026-12-04, blind)

The letters are mapped to voices with the page's fixed shuffle (`hash(id + lang)` in `DevVoices.tsx`).

| Language | Picked | Voice | Can ship? |
|---|---|---|---|
| Hindi | D | Kokoro `hf_alpha` (female) | **Yes** (Apache-2.0). Check "डेढ़ किलो": the machine check heard "8.5" for this voice. |
| English | A | Kokoro `bf_emma` (female, en-GB) | **Yes** (Apache-2.0) |
| Telugu | A | OmniVoice female | **Hackathon demo only**: CC-BY-NC weights, credit shown, never in a commercial release |
| Marathi | A | OmniVoice female | **Hackathon demo only**: CC-BY-NC weights, credit shown, never in a commercial release |
| Tamil | A | OmniVoice female | **Hackathon demo only**: CC-BY-NC weights, credit shown, never in a commercial release |
| Bengali | A | OmniVoice female | **Hackathon demo only**: CC-BY-NC weights, credit shown, never in a commercial release |

For Telugu, Marathi, Tamil and Bengali, the owner preferred a neural female voice over the device voices. The next step is to find a commercial-licence voice that sounds like it: Indic Parler-TTS (Apache-2.0) or IndicF5 (MIT), both gated on Hugging Face. For the hackathon (non-commercial), the owner chose to use OmniVoice for these four languages, clearly labelled as a demo voice with the credit line "OmniVoice by k2-fsa (CC BY-NC 4.0)". It runs only when the voice service is started with `BILLFLOW_DEMO_VOICES=1`. A commercial build keeps the device voice for these languages until a commercial-licence voice is chosen.
