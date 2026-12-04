# Latency and memory

No end-to-end response time is promised until it is measured on the full path.

## Measured stages (Apple M5, 16 GB)

| Stage | Measured |
|---|---|
| End of speech | 700 ms of silence with Silero (was 1,200 ms with the loudness check) |
| VAD compute | 0.22 ms per 32 ms frame |
| STT, MLX whisper-turbo, one command | median 397–519 ms |
| STT, MLX whisper-small | median 121–194 ms (hi/en/ta/mr); ~950 ms (te/bn) |
| Parser + executor | well under 10 ms (unit tests run 400+ cases in ~3 s) |
| LLM planner, Qwen3 4B, warm | p50 431 ms, p90 685 ms (only when the parser does not understand) |
| TTS, Kokoro, one sentence (batch script) | median 309–384 ms for 2–7 s of audio |
| TTS, Kokoro via the service, from the browser | warm 502–649 ms per sentence (2.5–3.2 s of audio); **first call 4.3 s** (model load), so a warm-up is needed |

### Natural voice: time to first audio (measured in the browser, 2026-12-05)

From `say()` to the first audio starting, new sentences (nothing cached), voice service warm, MacBook Air M5:

| Language | Voice | First audio | Later pieces |
|---|---|---|---|
| Hindi | Kokoro | 386 ms | no stall |
| English | Kokoro | 350 ms | no stall |
| Telugu | OmniVoice | 1,468 ms | no stall |
| Tamil | OmniVoice | 977 ms | no stall |
| Marathi | OmniVoice | 995 ms | no stall |
| Bengali | OmniVoice | 940 ms | no stall |

"No stall" means each piece started the moment the one before it ended. How OmniVoice got from 8–21 s per sentence to about 1 s:

| Change | One clause, Marathi |
|---|---|
| Cloned voice, 4.5 s reference, 32 steps (library default) | ~7–9 s |
| 12 decoding steps | ~2.6 s |
| 2.4 s reference made in the same voice (`shorten_refs.py`) | ~1.8–2.0 s |
| `torch.compile` of the backbone | **~1.05–1.6 s** |

- 12 steps is the lowest that kept amounts right in the Whisper read-back. At 10 steps, Bengali "2450" came back as "2465" and a Tamil amount was broken.
- Compiling changes no output: seed for seed, the compiled and plain models gave the same Whisper transcripts (8 sentences × 3 seeds).
- Compiling costs about 25 s once per service start. `/warm` pays it, not a reply.
- Other attempts did not help: bf16 (2.06 s) and fp32 (3.68 s) are slower than fp16; eager attention is slower than SDPA; switching guidance off saves nothing, because both passes already run as one batch.
- Repeated phrases come from a 128-entry cache in the service (about 1 ms).

So on the parser path, end of speech → spoken reply is roughly:

> 0.7 s (pause) + ~0.4 s (STT) + ~0.35 s (TTS, first sentence)

That is an estimate from the stage measurements above, not a measurement of the whole path. Measuring the whole path is Phase I.

## Memory plan for 16 GB

- One LLM of at most about 3 GB (Qwen3 4B: 2.9 GB).
- The TTS models load on first use and unload after 10 idle minutes (`services/voice/server.py`).
- onnxruntime-web is loaded only when the VAD is first needed.

## Not done yet (Phase H/I)

- Streaming LLM replies.
- A whole-path timing harness.
- System memory-pressure readings (`memory_pressure` / `vm_stat`) during combined load.
