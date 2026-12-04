# BillFlow V2 — progress and handoff

Last updated: 5 Dec 2026. Branch: `architecture-redesign`. The plan and the detail of what each phase built are in [13-v2-implementation-plan.md](13-v2-implementation-plan.md) (§12 Phase 2 … §19 Phase 9).

## Status by phase

| Phase | What | Status |
|---|---|---|
| 1 | Audit, architecture docs 01–13 | Done, pushed |
| 2 | Accounts, multi-tenant shops, onboarding (Welcome → Account → Language → Shop), cloud backup | Done, pushed |
| 2b | Products page (add, edit, remove by archiving) | Done, pushed |
| 3 | Product fields and codes, Excel/CSV import engine and screens, template, price history, stock movements, catalogue setup step | Done, pushed |
| 4 | Retrieval L1–L3, shared names always ask, regional name generation with collision rules; accuracy measured; L4 evaluated and not built | Done, pushed |
| 5 | Learning names, nicknames and units from explicit confirmations; ranking by sales; "What your assistant knows" screen; AppData v3; migration 0007 | Done, **not committed** |
| 6 | State machine, read-only tools, optional Ollama (validated proposals), product creation by voice | Done, **not committed** |
| 7 | whisper.cpp provider with vocabulary prompt and 1.5 s fallback; speech benchmark (synthetic voices). Parler-TTS not run (needs a download — owner to approve) | Done except Parler-TTS, **not committed** |
| 8 | Guided first real bill, UPI bills (migration 0008), stock warning, receipt (print / WhatsApp) | Done, **not committed** |
| 9 | Polish, honesty fixes, e2e for new flows, 5k-product performance, bundle check | Done, **not committed** |
| AI-A | Provider interfaces, turn ids, cancellation (stale replies dropped, never reverse a commit) | Done, **not committed** |
| AI-B | Spoken numbers in six languages (`voice/spoken.ts`), wired into every spoken reply | Done, **not committed** |
| AI-C | Silero VAD in the browser, conversation mode, barge-in gated by an on-device self-hearing test; MLX Whisper STT benchmark | Done, **not committed**; IndicConformer downloaded 2026-12-05, not yet evaluated |
| AI-D/E | zod plan validation, multi-step plans (money step last, one only), credit confirmations bound to a bill fingerprint; parser fixes found by the 120-command script (87 → 120/120) | Done, **not committed** |
| AI-LLM | Qwen2.5 3B / 7B vs Qwen3 4B measured; default is now Qwen3 4B (Apache-2.0; Qwen2.5-3B is research-only) | Done, **not committed** |
| AI-G | Local TTS service, owner-chosen voices (blind listening): Kokoro `hf_alpha` (hi), `bf_emma` (en); OmniVoice female for te/ta/mr/bn as a **hackathon-only demo voice** with credit (CC BY-NC). Natural-voice player: pieces made while earlier ones play, warm-up on app start, 128-phrase cache, device-voice fallback (6 s / failure). OmniVoice sped up 8–21 s → ~1 s (12 steps, short reference, `torch.compile`) | Done 2026-12-05, **not committed**. First audio in the browser: 350–390 ms (hi/en), 0.94–1.47 s (te/ta/mr/bn). Four amounts flagged by Whisper wait for the owner's listening |
| Fix 2026-12-05 | Typed commands: "remove maggi" failed for items not in the catalogue ("— is not on the bill"); "total" / "total kitna hua" / "what is the total" were not understood. Now: remove finds the line by name on the bill; new `BILL_TOTAL` command (does not cancel a pending question); "total" also understood in te/ta/mr/bn | Done, **not committed**; verified in the browser |
| AI-F, H, I | Session memory; streaming LLM; whole-path latency harness | Not started (the sentence TTS queue is done in AI-G) |

## Checks on 5 Dec 2026 (after the natural voice and typed-command fixes)

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Clean |
| `npm test` | 424 pass |
| `npm run test:e2e` | 14 pass, 1 skipped (README screenshots) |
| `npm run build` | OK |
| Browser pane | Natural voice in all six languages; typed "total" and "remove …" verified |

## Checks at the end of Phase 9

| Check | Command | Result |
|---|---|---|
| Lint, typecheck | `npm run lint`, `npm run typecheck` | Clean |
| Unit tests | `npm test` | 249 pass |
| End-to-end (built without Supabase keys) | `npm run test:e2e` | 14 pass |
| Live database isolation (rolled back) | `npm run test:db` | 8 pass |
| Local model and speech (needs Ollama / whisper-server) | `npm run test:live` | Pass; numbers in plan §16–§17 |
| Build | `npm run build` | OK; main chunk 224 kB gzip (+16 kB since Phase 4) |
| Supabase migrations | `npm run db:migrate` | 0001–0008 applied |
| Browser pane (no-cloud dev server `billflow-local`) | manual | New product by voice → first-bill guide → UPI bill → receipt; Settings sections; no console errors |

Retrieval accuracy (synthetic, typed, 300 utterances): still 288 right first time (96%), 12 after a confirmation, 0 wrong, 40/40 shared names asked. On synthetic *speech* wrong products do appear (up to 1–2 in 10 for Telugu/Tamil), see plan §17.

AI and voice docs: [docs/ai/](../ai/) (the 12 requested documents). Raw benchmark output: `services/voice/bench/`.

## Where things are

- Data model: `src/types/index.ts` (AppData v3 adds `learned`; PendingAction states `confirm_customer`, `confirm_learn`, `create_product`). Local migrations in `src/storage/persistence.ts`.
- Learning: `src/domain/learning.ts`; screen `src/components/AssistantKnowledge.tsx`.
- Assistant: `src/assistant/` (`assist.ts` LLM fallback and validation, `llm.ts` Ollama, `tools.ts`, `productCreation.ts`, `device.ts` per-device settings); screen `src/components/LocalAiSettings.tsx`.
- Speech in: `src/voice/whisper.ts`, `src/voice/vad.ts`, `src/voice/bargeIn.ts`; speech out: `src/voice/naturalVoice.ts` (natural voice), `src/voice/synthesis.ts` (device voice), `src/voice/spoken.ts` (numbers as words); orchestration `src/state/voiceController.ts`.
- Voice service: `services/voice/` (`server.py`; `freeze_voices.py` and `shorten_refs.py` for the demo voices; README has the run commands). Launch config `billflow-voice` runs it with demo voices on.
- First bill and receipts: `src/components/FirstBill.tsx`, `src/domain/receipt.ts`, `src/components/ReceiptSheet.tsx`.
- Retrieval: `src/voice/parser.ts`; executor `src/state/executor.ts`.
- Cloud: `src/cloud/`, `supabase/migrations/` (0007 learned items, 0008 UPI bills).
- Tests: `tests/learning.test.ts`, `tests/assistant.test.ts`, `tests/firstbill.test.ts`, `tests/performance.test.ts`, `tests/retrieval.test.ts`, fixtures in `tests/fixtures/`, live tests in `tests/live/`, `e2e/firstbill.spec.ts`.

## Rules carried forward

- Money in integer paise, quantities in integer milli-units; corrections are new records (reversals, movements, price history), never edits or deletes.
- Each shop's data is separate (local key per shop; RLS through `is_member()` in Supabase). The demo shop is never uploaded.
- Credentials only in `.env.local` (git- and docker-ignored). Database tests run in a rolled-back transaction; no test accounts are created through the hosted sign-up page.
- Nothing shown as working unless it works (reading a photo of a price list is labelled "not available yet").
- The local LLM may only propose; ids must come from the candidate lists and every number must have been said. Money moves only through the normal confirmations.
- Ask before new downloads (models, PyTorch).
- Ask before committing or pushing (unless the owner says to).

## Open items for the owner

1. Supabase dashboard: turn off "Confirm email" if wanted (Authentication → Sign In / Providers → Email). This lets anyone sign up with an address they don't own.
2. Listen to the four flagged demo-voice amounts (`services/voice/samples/out/check/`) and say whether they are right.
3. The natural voice is a per-browser setting: switch it on in Settings → Local AI in the browser used for the demo.
4. Hugging Face login is done (2026-12-05); Indic Parler-TTS, IndicF5 and IndicConformer are downloaded. Next: evaluate IndicF5 (MIT) as a commercial voice for te/ta/mr/bn.
5. Change the database password (it was pasted in chat) and update `SUPABASE_DB_PASSWORD` in `.env.local`.

## Known gaps

- GST is stored per product but not added to bills.
- Import rows are not stored in the database; the per-row report is a downloadable CSV.
- The speech benchmark uses synthesised voices; repeat it with recorded shopkeeper speech.
- supabase-js is in the main chunk; it could be loaded only for signed-in shops.
- Choosing by conversation context ("the same as last time") is not built.
- The real email sign-up round trip is not covered by automated tests.
- OmniVoice (te/ta/mr/bn voice) is non-commercial: a commercial release has no neural voice for those languages yet.
- The welcome screen's language sample still uses the device voice.
- Known parser misfires from the 120-command script: "imran ka kitna chadha hua hai", "Sunita ji ka purana kitna chal raha hai", "jo bhi sasta ho woh dal do" add an item instead of asking.
