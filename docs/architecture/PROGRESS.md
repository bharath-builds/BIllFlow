# BillFlow V2 — progress and handoff

Last updated: 5 Dec 2026 (evening). Branch: `architecture-redesign`. The plan and the detail of what each phase built are in [13-v2-implementation-plan.md](13-v2-implementation-plan.md) (§12 Phase 2 … §19 Phase 9).

## Status by phase

| Phase | What | Status |
|---|---|---|
| 1 | Audit, architecture docs 01–13 | Done, pushed |
| 2 | Accounts, multi-tenant shops, onboarding (Welcome → Account → Language → Shop), cloud backup | Done, pushed |
| 2b | Products page (add, edit, remove by archiving) | Done, pushed |
| 3 | Product fields and codes, Excel/CSV import engine and screens, template, price history, stock movements, catalogue setup step | Done, pushed |
| 4 | Retrieval L1–L3, shared names always ask, regional name generation with collision rules; accuracy measured; L4 evaluated and not built | Done, pushed |
| 5 | Learning names, nicknames and units from explicit confirmations; ranking by sales; "What your assistant knows" screen; AppData v3; migration 0007 | Done, pushed (95e35c0) |
| 6 | State machine, read-only tools, optional Ollama (validated proposals), product creation by voice | Done, pushed (95e35c0) |
| 7 | whisper.cpp provider with vocabulary prompt and 1.5 s fallback; speech benchmark (synthetic voices). Parler-TTS not run (needs a download — owner to approve) | Done except Parler-TTS, pushed |
| 8 | Guided first real bill, UPI bills (migration 0008), stock warning, receipt (print / WhatsApp) | Done, pushed (95e35c0) |
| 9 | Polish, honesty fixes, e2e for new flows, 5k-product performance, bundle check | Done, pushed (95e35c0) |
| AI-A | Provider interfaces, turn ids, cancellation (stale replies dropped, never reverse a commit) | Done, pushed (95e35c0) |
| AI-B | Spoken numbers in six languages (`voice/spoken.ts`), wired into every spoken reply | Done, pushed (95e35c0) |
| AI-C | Silero VAD in the browser, conversation mode, barge-in gated by an on-device self-hearing test; MLX Whisper STT benchmark | Done, pushed; IndicConformer downloaded 2026-12-05, not yet evaluated |
| AI-D/E | zod plan validation, multi-step plans (money step last, one only), credit confirmations bound to a bill fingerprint; parser fixes found by the 120-command script (87 → 120/120) | Done, pushed (95e35c0) |
| AI-LLM | Qwen2.5 3B / 7B vs Qwen3 4B measured; default is now Qwen3 4B (Apache-2.0; Qwen2.5-3B is research-only) | Done, pushed (95e35c0) |
| AI-G | Local TTS service, owner-chosen voices (blind listening): Kokoro `hf_alpha` (hi), `bf_emma` (en); OmniVoice female for te/ta/mr/bn as a **hackathon-only demo voice** with credit (CC BY-NC). Natural-voice player: pieces made while earlier ones play, warm-up on app start, 128-phrase cache, device-voice fallback (6 s / failure). OmniVoice sped up 8–21 s → ~1 s (12 steps, short reference, `torch.compile`) | Done 2026-12-05, pushed. First audio in the browser: 350–390 ms (hi/en), 0.94–1.47 s (te/ta/mr/bn). Four amounts flagged by Whisper wait for the owner's listening |
| Fix 2026-12-05 | Typed commands: "remove maggi" failed for items not in the catalogue ("— is not on the bill"); "total" / "total kitna hua" / "what is the total" were not understood. Now: remove finds the line by name on the bill; new `BILL_TOTAL` command (does not cancel a pending question); "total" also understood in te/ta/mr/bn | Done, pushed; verified in the browser |
| Finale | Scaler HackOS finale hardening, Hindi → English → Telugu first: hybrid BGE-M3 retrieval, model `choose` action (asks between 2–4 offered products), short p1/c1 labels, symptom glossary, shop learning ("doosra, hamesha" / "yaad rakho"), parser fixes, save-bill / balance / credit phrases in all six languages, assistant-sheet typing focus fix. Demo script `docs/hackathon/FINALE_DEMO.md`, catalogue `public/demo/medical-store.csv`, e2e journey `tests/e2e-workflow.test.ts`, live rehearsal `tests/live/demo-rehearsal.livetest.ts` | Done, pushed (fd460fa, 6036003) |
| Setup | `SETUP.md`: clone and run like the demo; exact voice packages `services/voice/requirements-demo.txt`; OmniVoice reference clips now in git | Done, pushed (73d2392) |
| AI-F, H, I | Session memory; streaming LLM; whole-path latency harness | Not started (the sentence TTS queue is done in AI-G) |
| Gap fill | Strategy-doc P0 list (split payment, spoken reports, same-name customers, corrections, sync badge, restore, PIN, PWA, pilot metrics); migration 0009 applied | Done, pushed (10320c7) |
| Landing | New landing page: full-bleed hero photo, live "Try it" box on the real engine (hi/en/te), how it works, features, languages with live replies, trust, closing banner with the counter photo | Done, pushed (ea9ccc7, 14b6a21) |
| Demo flow | Plain link opens the landing page first (before the PIN lock); Try Demo walks language → shop details → products, all prefilled, then a fresh demo shop with no bills; Reset demo empties the demo shop | Done, pushed (0c7e403) |
| Fix | "Hard to hear — Correct / Remove" asked for every spoken item (browser confidence is modest for Indian speech). Now only below 0.3, or low with a loose product match | Done, pushed (0cae590); not yet tried on a real mic |
| Mobile | Page no longer scrolls sideways on phones (single-column grids now shrink, `overflow-x: clip`); Guided demo is a stepper (progress, "Up next" card, list folds on phones); assistant sheet redesigned (grab handle, chat bubbles, listening card with Cancel / Done speaking, one input bar, safe-area padding) | Done, pushed (4ab179e); checked at 360 px, recheck on the phone |

## Next session: start here

All work is pushed to `origin/architecture-redesign` (last commit 4ab179e, 5 Dec 2026). Untracked on purpose: `launch-film/` (220 MB of videos, owner's decision). Since 10320c7 ("push everything"), `services/voice/bench/parler-wav/` and the scratch livetests `tests/live/extra-words.livetest.ts` and `tests/live/probe.livetest.ts` are in git.

How the demo starts now: open the plain link → landing page → Try Demo → three prefilled setup screens (Hindi; Sharma Kirana Store, owner Rajesh Sharma; 12 products and Ramesh ₹250 / Sunita ₹120 / Imran) → the shop with no bills. Every Try Demo starts a fresh demo shop, so no reset is needed before a rehearsal. Settings → Reset demo leaves it completely empty (no products either) until the next Try Demo.

To run: `billflow-local` (app, port 5174, no cloud) and `billflow-voice` launch configs, plus `ollama serve`. Then Settings → Local AI: turn on the language model and the natural voice, wait ~40 s for warm-up. Full steps for a fresh machine: `SETUP.md`.

Still to do before the finale:
1. Rehearse scenes 1–4 of `docs/hackathon/FINALE_DEMO.md` in the browser with the **real microphone** (speech recognition on stage is untested). Start with Try Demo on the landing page. Check that "Hard to hear — Correct / Remove" now appears only for genuinely unclear words.
2. Run the **locked finale set** `tests/fixtures/understanding/cases.finale.json` (108 cases) once only, at the final evaluation: `SPLIT=finale LLM=qwen3:4b SEMANTIC=bge-m3 LABEL=final npx vitest run --config vitest.live.config.ts tests/live/understanding.livetest.ts` (results go to `services/voice/bench/understanding-finale-final.json`).
3. Recheck the app on the phone (`http://<Mac's address>:5174/`): the first phone test found the sideways-scroll bug and the cramped assistant sheet, both fixed in 4ab179e but not yet seen on the phone.
4. Tamil, Marathi and Bengali are basic (18–20 of 25); polish only after hi/en/te are confirmed on stage.

Understanding benchmark (150 sentences per split): parser alone 81.3%; with the model dev 87.3%, test 88.0%; 0 wrong products, 0 wrong money; hi/en/te 24–25 of 25 each. AI path ~2 s (1.3–3 s), occasionally fails, falling back to basic mode. Details: `docs/ai/MODEL_EVALUATION.md`.

## Strategy gap fill (5 Dec 2026, after the "Bill by Voice v2" strategy review; pushed as 10320c7)

Built against the strategy doc's P0 list, Hindi → English → Telugu first:
- **Split payment**: "305 ka bill, 100 cash mila, baaki udhaar", "100 paid in cash, rest on Ramesh account", "100 నగదు ఇచ్చారు, మిగతా రమేష్ ఖాతాలో", "100 cash, baaki UPI". Shows `₹total = ₹paid + ₹due`, asks before saving, refuses more than the bill, checks a spoken total against the bill. Touch: Billing → Split. `Bill.split` (cash/UPI/udhaar parts, always = total); reversal takes only the udhaar part off.
- **Spoken report questions**: cash / UPI / new udhaar / repayments / bills / sales for today, yesterday, this week, this month, and total outstanding. Says "no record" instead of a number when empty. Daily summary now lists cash, UPI, new udhaar and repayments.
- **Same-name customers**: "Ramesh" with Ramesh and Ramesh Kumar asks which (note, last 4 phone digits, balance); answer by tap, surname, note or "pehla/doosra". Customer `note` field.
- **Fixing a saved bill**: "pichla bill cancel karo" / "cancel the last bill" (asks first, reason kept); reversal reasons in Transactions; "Wrong customer" moves udhaar to the right customer (old bill reversed, new bill linked by `correctionOf`).
- **Trust**: sync status badge (never says backed up when only on the phone), Restore from a JSON backup, owner PIN lock (hash on device, not encryption), microphone/privacy section (browser speech in Chrome goes to Google; whisper keeps it local).
- **Installable app**: manifest, icons, offline service worker (production build only).
- **Pilot metrics** (`#/metrics`, device-only): correct voice transactions per day (north star), voice share, clarification rate, not-understood rate, bill time and voice reply time (median, slowest 5%), against the pilot targets.
- New code: `src/voice/finaleParse.ts`, `src/voice/languages/finale.ts` (hi/en/te words and replies; ta/mr/bn replies fall back to English), `src/state/metrics.ts`, `src/state/pin.ts`, `src/screens/Metrics.tsx`, `src/components/{SyncBadge,PinLock}.tsx`, `public/{sw.js,manifest.webmanifest,icons/}`, migration `0009_split_bills_and_corrections.sql`.
- Checks: 487 unit tests (24 new in `tests/finale.test.ts`), 15 e2e (1 new), lint/typecheck/build clean; browser-checked split, report answer, same-name choice, metrics, PIN, mobile layout.
- **Migration 0009 is applied to Supabase** (5 Dec 2026). Checked in a rolled-back transaction: new columns present, a split that does not add up and an udhaar part without a customer are rejected, and the split cannot change after saving. `npm run test:db` passes 8/8.

## Checks on 5 Dec 2026 (landing, demo flow, mobile)

| Check | Result |
|---|---|
| `npm run lint`, typecheck, `npm run build` | Clean / OK |
| `npm test` | 488 pass |
| `npx playwright test` | 16 pass, 1 skipped (README screenshots); new journey: landing first, Try Demo prefilled twice, reset empties |
| `npm run test:db` | 8 pass (after migration 0009) |
| Browser pane | Landing at 1440 and 375 px; Try-it box runs hi/en/te scripts end to end; demo setup screens; every screen at 360 px has no sideways overflow; assistant sheet, listening card and udhaar confirm panel on a phone width |

## Deploy review (5 Dec 2026, nothing changed yet)

Blockers before a public deploy:
1. **HTTPS**: nginx serves plain HTTP on 3000; browsers allow the microphone only on HTTPS (or localhost). Put TLS in front.
2. **Docker build has no cloud**: the Supabase keys are build-time (`VITE_*`) and come from `.env.local`, which `.dockerignore` excludes; the Dockerfile has no build args. A Docker deploy runs local-only (no sign-in, no backup). `.env.example` still says no variables are needed.
3. **Docker context ~5 GB**: `.dockerignore` does not exclude `services/` (4.8 GB) or `launch-film/` (211 MB).

Also: natural voices and the local model point at `localhost` (the phone itself), so a deployed site uses device voices (often no Telugu voice) and no AI; Supabase needs the deployed domain in its redirect URLs, has a low built-in email rate and pauses free projects after a week idle; local-only shops live in ~5 MB of browser storage; Chrome speech goes to Google and needs internet (no Firefox, unreliable iPhone Safari); the service worker's cache name never changes (old files kept forever) and it caches any navigation response, errors included; first voice-detector use downloads ~16 MB; nginx's per-location headers drop `Referrer-Policy`, and there is no HSTS or CSP; the PIN is a device-side check, not encryption.

## Checks on 5 Dec 2026 (finale hardening)

| Check | Result |
|---|---|
| `npm test` | 463 pass |
| `tests/e2e-workflow.test.ts` | Finale journey in hi/en/te: ₹466 credit, ₹100 paid, ₹366 due; shop learning |
| `tests/live/demo-rehearsal.livetest.ts` | Pass against Qwen3 4B; results in `services/voice/bench/demo-rehearsal.json` |
| Browser | Typed save-bill phrases and the assistant-sheet typing fix verified |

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
- OmniVoice (te/ta/mr/bn) is demo-only (CC BY-NC) and always credited in Settings.
- Never add the phrase 'naam pe daal' to a language file: it makes "daal" a keyword and breaks the lentil product.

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
