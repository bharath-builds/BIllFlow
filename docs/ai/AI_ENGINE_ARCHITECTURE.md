# AI engine architecture

Status as of 2026-12-04. **Built** means it is in the code and tested. **Proposed** means it is designed, not built.

## Principle

The deterministic parser and the executor are the product. The local AI layer is optional. It is only asked when the parser does not understand. It never moves money by itself, and the books come out identical with it on or off (`tests/live/ollama.livetest.ts`).

## Pipeline (built)

```
speech ─► VAD (Silero, browser) ─► STT (browser / whisper.cpp) ─► text
text ─► parser ─┬─ understood ─► executor ─► reply ─► spoken words ─► voice
                └─ UNKNOWN, nothing pending, local AI on
                      ─► retrieve ≤5 products, ≤3 customers
                      ─► LLM (Ollama, Qwen3 4B) proposes a plan as JSON
                      ─► zod shape check ─► grounding check ─► executor, step by step
```

| Part | File | Status |
|---|---|---|
| Provider interfaces (STT, LLM, TTS, VAD) | `src/ai/providers.ts` | Built |
| Turns and cancellation | `src/ai/turns.ts`, `state/store.ts`, `state/voiceController.ts` | Built |
| Parser (six languages) | `src/voice/parser.ts`, `voice/languages/*` | Built; 120/120 on the recording script |
| Planner (zod + grounding + multi-step) | `src/assistant/assist.ts` | Built |
| Bound confirmations | `src/state/executor.ts`, `domain/billing.ts` (`draftFingerprint`) | Built |
| Spoken numbers | `src/voice/spoken.ts` | Built |
| Silero VAD, conversation mode, barge-in | `src/voice/vad.ts`, `voice/bargeIn.ts` | Built; barge-in gated by an on-device self-test |
| Local TTS service | `services/voice/server.py` | Built (Kokoro); **not wired into the app until the owner approves a voice** |
| Streaming LLM, sentence-level TTS queue | — | Proposed (Phase H) |
| Session memory and summaries | — | Proposed (Phase F) |

## What the LLM may do

It may do one of the following, or a plan of two or three of them:

- `add_items`
- `check_balance`
- `record_payment`
- `credit_bill`
- `create_product`
- `none`

It may not:

- save a cash or UPI bill. Those need the shopkeeper's own words or a tap.
- confirm anything.
- delete anything.
- see a shop id.

Every id must come from the retrieved lists, and every number must have been said in the sentence. Otherwise the whole plan is rejected and the parser's answer stands.
