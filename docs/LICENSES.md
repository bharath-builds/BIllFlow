# Licence inventory: models, voices and runtime pieces

Everything BillFlow runs is open-source or open-weight and runs on the shop's own computer or phone. **One piece is demo-only**: the OmniVoice voice weights (CC BY-NC 4.0). They must be swapped out before any paid or commercial release, and the swap already exists in the code.

"Recorded in" says where this repo already states the licence. **Re-check every model card before a commercial release**: licences on model hubs can change.

| Piece | Used for | Licence | Commercial use | Recorded in |
|---|---|---|---|---|
| BillFlow code | the app | MIT | yes | `LICENSE` |
| DM Sans, Instrument Serif, Noto Sans (Devanagari, Telugu, Tamil, Bengali) | fonts | SIL OFL 1.1 | yes | `licenses/fonts/` |
| React, Vite, Tailwind, lucide-react, zod, supabase-js | runtime and UI libraries | MIT / ISC | yes | `package.json` (npm metadata) |
| SheetJS (xlsx 0.20.3, from the SheetJS CDN) | product import from Excel | Apache-2.0 | yes | `package.json` |
| onnxruntime-web | in-browser voice activity detection | MIT | yes | `package.json` |
| Silero VAD v5 (`public/models/silero-vad`) | detecting speech and barge-in | MIT | yes | `src/voice/vad.ts` |
| Whisper large-v3-turbo (ggml q5_0) via whisper.cpp | offline speech recognition | MIT (model and whisper.cpp) | yes | `scripts/start-whisper.sh` (re-check the card) |
| AI4Bharat IndicConformer 600M multilingual | speech recognition for hi, te, ta, mr, bn | MIT (per its model card) | yes, after re-checking the card | `services/voice/server.py` |
| Kokoro-82M | natural voice, Hindi and English | Apache-2.0 | yes | `services/voice/server.py` |
| AI4Bharat Indic Parler-TTS | natural voice, all Indian languages (the commercial fallback for OmniVoice) | Apache-2.0 | yes | `services/voice/server.py`, `parler_worker.py` |
| **OmniVoice (k2-fsa)** | **natural voice for te, ta, mr, bn in the demo** | **CC BY-NC 4.0** | **no: demo only, credited** | `services/voice/server.py` (`OMNI_CREDIT`) |
| Qwen3-4B via Ollama | optional local AI for unfamiliar sentences | Apache-2.0 | yes | `docs/ai/` (re-check the card) |
| BGE-M3 via Ollama | optional semantic product search | MIT | yes | `docs/ai/` (re-check the card) |
| Browser speech recognition / device voices | fallback when the local services are off | Browser vendor terms | part of the browser | — |

## Demo vs commercial

- **Demo (finale):** `billflow-voice` runs with `BILLFLOW_DEMO_VOICES=1` from `.venv-internal`, so Telugu, Tamil, Marathi and Bengali use the OmniVoice voice the owner chose. It is credited in the voice service's response (`OMNI_CREDIT`).
- **Commercial:** run the voice service without `BILLFLOW_DEMO_VOICES`. Hindi and English keep Kokoro (Apache-2.0); the other languages use Indic Parler-TTS (Apache-2.0), or the device's own voice when the service is off. Nothing else changes.
- **No other piece in this list is restricted to non-commercial use**, as far as the repo's records show. The rows marked "re-check" need one look at the model card before launch.
