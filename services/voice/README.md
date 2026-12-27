# BillFlow voice service (optional, local)

Text-to-speech, and the speech benchmarks, on this computer. The app works fully without it: it falls back to the device's own voice.

The service listens on `127.0.0.1` only and accepts requests from `localhost` pages. Nothing leaves the machine.

## Setup (macOS, Apple silicon)

```bash
cd services/voice
uv venv -p 3.11 .venv
VIRTUAL_ENV=.venv uv pip install -e .
```

## Layout

| Path | Responsibility |
|---|---|
| `server.py` | Thin FastAPI entrypoint (`GET /health`, `/voices`, `/samples/*`; `POST /warm`, `/synth`, `/stt`, `/stt/warm`) |
| `config.py` | Paths, env settings (`BILLFLOW_DEMO_VOICES`, `BILLFLOW_IDLE_UNLOAD_S`, `BILLFLOW_OMNI_*`), `Voice` dataclass |
| `engines/tts.py` | `Kokoro`, `OmniVoiceTts`, and `ParlerTts` wrappers |
| `engines/stt.py` | `IndicConformerStt` wrapper (ONNX CPU, CTC) |
| `scripts/tools/` | `freeze_voices.py`, `shorten_refs.py`, `make_samples.py`, `check_amounts.py` |
| `scripts/bench/` | `bench_stt.py`, `bench_stt_indic.py`, `bench_heldout.py`, `bench_parler.py`, `bench_pieces.py` |

## Run

```bash
.venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765
```

| Endpoint | What it does |
|---|---|
| `GET /health` | Lists the engines and whether each one is loaded. |
| `GET /voices?lang=hi` | Lists the production voices for a language, with their licences. |
| `POST /synth` `{text, lang, voice, rate}` | Returns 24 kHz WAV. The text must already be in spoken words: a digit is refused, because the app converts numbers first (`src/voice/spoken.ts`). |
| `GET /samples/manifest.json`, `/samples/<file>.wav` | The listening comparison. |

| `POST /warm` `{lang, voice}` | Loads (and for OmniVoice, compiles) the voice now. The app calls it on start, so the first reply is not a cold start. |

Models load on first use and unload after 10 idle minutes. Recent phrases are cached (128 entries).

### Hackathon demo voices (Telugu, Tamil, Marathi, Bengali)

The owner's chosen voices for these languages come from OmniVoice, whose weights are **CC BY-NC 4.0: non-commercial only**. They are for the hackathon demo, with credit, and never for a commercial release.

```bash
.venv-internal/bin/python scripts/tools/freeze_voices.py     # the owner's chosen samples become cloning references
.venv-internal/bin/python scripts/tools/shorten_refs.py      # short references in the same voices (faster)
.venv/bin/python scripts/tools/shorten_refs.py --check       # Whisper reads them back
BILLFLOW_DEMO_VOICES=1 .venv-internal/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765
```

`.venv-internal` also needs `kokoro`, `fastapi`, `uvicorn` and spaCy's `en_core_web_sm`, so it serves Hindi and English too. Settings: `BILLFLOW_OMNI_STEPS` (default 12) and `BILLFLOW_OMNI_COMPILE` (default 1). See docs/ai/LATENCY_OPTIMIZATION.md for the measurements.

Credit: *Voice: OmniVoice by k2-fsa (CC BY-NC 4.0), used for a non-commercial demo.*

## Listening comparison

1. `npm run test:live -- voice-sentences` writes `samples/sentences.json`: the app's real replies in six languages, already in spoken form.
2. `.venv/bin/python scripts/tools/make_samples.py` makes Kokoro samples plus the Mac's own voices, as the fallback baseline.
3. `.venv-internal/bin/python scripts/tools/make_samples.py omnivoice` makes the OmniVoice samples. These are for internal comparison only: the weights are CC-BY-NC.
4. Start the service and open `http://localhost:5173/#/dev/voices`.

   The page is developer-only. It is on in a dev build; anywhere else, set `localStorage['billflow:dev'] = '1'`.

## Benchmarks

| Command | What it does |
|---|---|
| `.venv/bin/python scripts/bench/bench_stt.py <mlx models…>` | Runs MLX Whisper on the 120-command script (synthetic voices), then `npm run test:live -- stt-intent` scores the intent. |
| `PLAN_MODELS=qwen2.5:3b,qwen3:4b npm run test:live -- plans` | Scores the local LLM planner. |

Results are written to `bench/`. Numbers are from this machine only.

## Licences (production needs a commercial-compatible licence)

| Component | Licence | Production? |
|---|---|---|
| Kokoro-82M | Apache-2.0 | Yes |
| Silero VAD v5 | MIT | Yes (in the browser) |
| onnxruntime-web | MIT | Yes |
| MLX Whisper / Whisper weights | MIT | Yes |
| Qwen3-4B, Qwen2.5-7B | Apache-2.0 | Yes |
| Qwen2.5-3B | **Qwen Research licence (`qwen-research`): not for commercial use** | **No**: benchmark only; it was the app's old default |
| OmniVoice | Code Apache-2.0, **weights CC BY-NC 4.0** | **No**: hackathon demo only (te/ta/mr/bn), behind `BILLFLOW_DEMO_VOICES=1`, credit shown |
| Indic Parler-TTS | Apache-2.0 (model card), gated: auto | Downloaded 2026-12-05; not yet evaluated |
| IndicF5, IndicConformer-600M | MIT (model card), gated: auto | Downloaded 2026-12-05; not yet evaluated. Check the training-data terms before production |

Licences were read from the Hugging Face model cards on 2026-12-04.
