# BillFlow: Round 3 finale readiness audit

Audit date: 7 Dec 2026, at commit `1e08dec` on `main`. Nothing in the product was changed by this audit.

> **Update, 7 Dec 2026 (later the same day): the fixes are in.** Phases 1, 2, 3, 5, 6 and 7 are done; deployment (phase 4) was dropped, since the finale demo runs on the laptop. The audit below is kept as it was, for the record. **What changed, file by file, with test evidence: [`docs/hackathon/FIX_NOTES.md`](FIX_NOTES.md).** Nothing is committed yet.

## 0. Status after the fixes

| Check | Before (audit) | After |
|---|---|---|
| Unit tests | 813 / 33 files | **901 / 37 files, all pass** |
| Playwright e2e | 15/16 (stale locator) | **17 passed**, 1 skipped (opt-in screenshots) |
| DB isolation tests (live, rolled back) | 8/8 | **8/8** (one test updated: see FIX_NOTES §Phase 6) |
| Benchmark dev + test, parser only | 242 correct, 0 wrong | **242 correct, 0 wrong** (unchanged) |
| Fresh held-out set, parser only | not re-run since 6 Dec | **102 correct, 1 wrong product, 0 wrong money**: identical, case by case, to `1e08dec` |
| AI rehearsal with real qwen3 (`demo-rehearsal.livetest.ts`) | pass | **pass** |
| Accessibility sweep (demo shop, 7 screens) | small targets | **0 issues** |
| Locked finale set (108) | not run | **not run, untouched** |

| Bug / gap | Now |
|---|---|
| B1 amount billing + silent price change | **FIXED**: ₹X worth at the shop rate; derived rates never touch the catalogue |
| B2 "150 ka tel" | **FIXED**, plus a read-back question for lines over 50 kg/L, 100 packets or ₹20,000 |
| B3 sava / "and a half" | **FIXED** |
| B4 "dobara bolo" changed the bill | **FIXED**: repeats the last reply |
| B5 no crash guard | **FIXED**: app and screen error boundaries |
| B6 failed save kept in memory | **FIXED**: rolled back with a clear message |
| B7 UPI repayments counted as cash | **FIXED**: cash/UPI on every payment; reports split them |
| B8 hidden negative balance | **FIXED**: shown as an advance; refunds recorded (cloud needs migration 0010) |
| "bas / done" saved without asking | **FIXED**: reads the total, asks Cash / UPI / Not yet |
| Greetings, thanks, pause, explain, last bill, unsupported requests | **DONE** (hi/en/te full; ta/mr/bn key lines) |
| Whisper path tied to another project; no offline voice fallback | **FIXED**: `scripts/start-whisper.sh`; offline → Whisper automatically |
| Uncached health check per mic tap | **FIXED**: cached 30 s / 5 s |
| End-of-speech → first-audio latency | **MEASURED in-app** (Metrics screen); no real-mic figures yet |
| Voice errors English-only; offline banner silent about voice | **FIXED** (hi/en/te) |
| Licence inventory | **DONE**: `docs/LICENSES.md` |
| Password reset; only the shop name editable | **DONE**: reset flow; owner, address, phone, email, UPI ID |
| Sync and sign-in could hang | **FIXED**: 15 s timeout on every cloud call, auto-retry |
| Touch targets, switch contrast | **FIXED** |
| Stale e2e locator | **FIXED** (test only; landing page unchanged) |
| Scene 5 (Surf, Besan, Fortune) | **FIXED**: Surf Excel and Besan in the demo shop; "fortune tel" bills Tel; script now starts from Try Demo |
| One-tap stage check and warm-up | **DONE**: Settings → Stage readiness (all 7 green live; 6 voices warm in 5.6 s) |
| README, SETUP, screenshots, demo script | **UPDATED** |
| Benchmark, cost and scale, limitations, jury Q&A, real-world protocol docs | **WRITTEN** (`docs/`) |

**Still open, needs you:** apply migration 0010 (approval); commit (approval); real-mic rehearsal in noise; a real-phone check; one real password-reset email; real shopkeeper sessions (`docs/REAL_WORLD_TEST_PROTOCOL.md`). **Known limitation to watch on stage:** "cheeni 50" means 50 kg (read back, not asked); say "50 ka cheeni" for ₹50 worth (`docs/LIMITATIONS.md`).

**Status key:**
- **VERIFIED**: tested this session, or covered by a passing test that is named.
- **IMPLEMENTED**: code exists, but no test covers it.
- **PARTIAL**: works, with gaps.
- **MISSING**: not built.
- **BROKEN**: fails.
- **HUMAN**: needs real people or devices.
- **N/A**: outside the MVP.

**Evidence sources:**
- **[me]**: run or reproduced by me in this session.
- **[audit]**: found by a code-reading auditor, with a probe script or named test where given.

All money bugs below were reproduced live in the app, not only read from code.

---

## 1. Readiness assessment

| | |
|---|---|
| **Overall** | **A strong, honest MVP, not yet finale-ready.** The core product works end to end and is safe with money in all the tested flows. But four everyday spoken phrases produce wrong money or quantities with no question asked, and the app has no crash guard. All of these are 1–4 h fixes. |
| **Strongest areas** | Financial engine (integer paise, append-only ledger, confirmation gates, AI cannot move money); Hinglish; corrections; learning per shop; offline billing; shop isolation in the database. |
| **Weakest areas** | Amount-phrased items ("50 ka X"); some number words; public deployment; speech has only been tested with synthetic voices; stale README and docs. |

### Module completion

| Module | Status | Comment |
|---|---|---|
| Onboarding, shop and catalogue | ~90% | Only the shop name can be edited after setup |
| Billing (voice + manual) | ~85% | Amount-based billing is broken (P0) |
| Payments: cash, UPI, credit, split | ~85% | Repayments record no cash/UPI method; split is two-way only |
| Udhaar ledger | ~90% | Negative balance after reversing a bill the customer already paid |
| Reports | ~90% | "Cash in" counts UPI repayments as cash |
| Conversational intelligence | ~80% | No spoken repeat/pause/greeting; a few unsupported requests get odd replies |
| Multilingual | hi/en/te ~90%, ta/mr/bn ~65% | |
| UI/UX | ~90% | Polished; a few small touch targets |
| Reliability | ~75% | No error boundary; a failed save is not rolled back; sync has no timeout or retry |
| Offline and security | ~85% | RLS verified live; offline billing verified |
| Deployment | ~25% | No public URL, no HTTPS, AI tied to the laptop |
| Docs | ~60% | README, SETUP, PITCH_DECK.md, .env.example and screenshots describe Round 2 |

---

## 2. Evidence run in this session [me]

| Check | Result |
|---|---|
| `npm run check` (lint, typecheck, unit tests, build) | Pass. **813/813 unit tests**, 33 files |
| Playwright e2e | **15/16 pass**. The one failure is `e2e/billflow.spec.ts:37`: a stale locator `getByText('Speak. Bill.')`, because the hero now splits that text into spans. The app is fine. |
| `npm run test:db` (live Supabase, rolled back) | **8/8 pass**. Covers tenant isolation, cross-shop reads and writes blocked, anon gets nothing, and amounts are immutable after save. |
| Pre-stage rehearsal (`tests/e2e-workflow.test.ts` + `demo-rehearsal.livetest.ts`) | Pass (4/4, 1/1) |
| Understanding benchmark, parser only, 300 sentences | 242 correct, 7 partial, 29 clarify, 22 declined, **0 wrong**, 0 wrong product, 0 wrong money (80.7%) |
| Same, dev set with AI (qwen3:4b + bge-m3) [audit] | 130/150 correct (86.7%), 0 wrong; model p50 1.25 s, p90 1.65 s |
| Voice round trip | Kokoro hi → IndicConformer: exact. OmniVoice te → IndicConformer: exact. Whisper (local, offline) hi: exact; en: "Ramish" for Ramesh. |
| Latency | IndicConformer cold 8.5 s, warm 60–90 ms. Whisper ~0.55 s. Telugu TTS cold 7.9 s, warm 1.5 s. Hindi TTS 4 s first call. |
| Offline, production build (Playwright, scratch script) | The service worker controls the page. The app reloads with no network. An udhaar bill saved offline survives a reload. |
| Live browser demo | ₹665 bill; udhaar ₹250 → ₹915 after "haan"; payment → ₹815; "aaj kitna bika" correct; typed Telugu bill correct |
| Phone 375 px / tablet 768 px | No horizontal scroll; layouts clean |
| Console | No errors online. Offline, only expected `ERR_INTERNET_DISCONNECTED` fetches. |
| Accessibility scan (phone) | Most targets are 43–44 px. Small: "Open full bill" (21 px tall), switches (34 px), bill quantity box (31 px wide). 2 `prefers-reduced-motion` rules. No text under 11.5 px. |

---

## 3. Critical bugs (reproduced live) [me]

| # | Bug | What happened | Pri |
|---|---|---|---|
| B1 | **Amount-based billing** | "50 rupaye ka chawal" (₹60/kg) gives **1 kg × ₹50/kg**. After saving, **the catalogue price of chawal becomes ₹50**: the next "ek kilo chawal" bills ₹50. Cause: quantity defaults to 1 and the price is read as a line total (`executor.ts:171-182`), then `rememberRates` (`catalog.ts:18`) writes the derived rate back with no question. | P0 |
| B2 | **"X ka item" read as quantity** | "150 ka tel" gives **150 litres, ₹21,000**, with no question. [audit] "dhai sau ka tel" gives 250 L, ₹35,000. A following "bas" saves cash with no confirmation. | P0 |
| B3 | **Fraction words** | "sava kilo cheeni" gives **0.25 kg** (should be 1.25). [audit] "two and a half kg rice" gives 0.5 kg. | P0 |
| B4 | **"Repeat" changes the bill** | "dobara bolo" **adds 1 kg to the last item**. [audit] "repeat that" and "same as last time" do the same (`references.ts` MORE/SAME lists). | P0 |
| B5 | **No crash guard** | No `ErrorBoundary`, `componentDidCatch` or `unhandledrejection` handler anywhere in `src/`. Any render error blanks the screen mid-sale. | P0 |
| B6 | **Failed save not rolled back** [audit] | If `saveData` fails (storage full), the change stays in memory with only a toast. Reloading loses it. | P1 |
| B7 | **Repayment method** [audit] | `Payment` has no cash/UPI field, so "Ramesh ne 100 UPI se diye" is counted as cash in "Cash in". | P1 |
| B8 | **Negative balance after reversal or move** [audit] | Reversing a credit bill after the customer paid against it, or moving it to another customer, leaves a hidden negative balance with no refund record. | P1 |

---

## 4. Section-by-section status

### 1. Product completeness

| Item | Status | Evidence |
|---|---|---|
| Registration / authentication | PARTIAL | Supabase email sign-up and sign-in (`Onboarding.tsx:281`, `CloudBackup.tsx`). **No password reset** [me: no `resetPasswordForEmail`]. Phone OTP honestly marked "not available yet" (paid SMS). |
| New-user onboarding | VERIFIED | e2e `billflow.spec.ts:69`, `:338` |
| Language selection / switching | PARTIAL | Voice language switch works. **UI text is English only** in every language. No test for the Settings switch. |
| Shop creation / configuration | PARTIAL | **Only the shop name can be edited after setup** [me: `Settings.tsx:112-124`]. No UPI ID or GSTIN on receipts. |
| Catalogue management | VERIFIED | `catalog.test.ts` |
| Excel / CSV import | VERIFIED | `import.test.ts` (5k rows, duplicates), e2e `:135` |
| Customers | PARTIAL | Add, phone, note. A customer's name cannot be edited; no archive or merge. |
| Voice + manual billing | VERIFIED (typed) / HUMAN (real mic) | e2e `:187`, `:231`; [me] live demo |
| Cash / UPI / credit / split | VERIFIED | `finale.test.ts` split (8 tests), e2e `:274`, `firstbill.spec.ts:34` |
| Udhaar + repayments | VERIFIED, with B7/B8 | `ledger.test.ts`; [me] live |
| History + receipts | VERIFIED | `firstbill.test.ts`, e2e |
| Correction / reversal | VERIFIED, with B8 | `finale.test.ts` "fixing a saved bill" |
| Reports / analytics | VERIFIED, with B7 | `finale.test.ts` spoken reports; [me] live |
| Settings | VERIFIED | e2e `firstbill.spec.ts:91` |
| Export / backup / restore | PARTIAL | JSON export/restore tested (`finale.test.ts:234`). Cloud backup has no cloud-vs-local check. No CSV export of bills. |
| No placeholders / broken buttons | VERIFIED | Only 2 honest "not available yet" notes; no TODOs |
| Shopkeeper can use it alone | PARTIAL | Works without the local services in basic mode, but there's no public link and no HTTPS (see §12) |

### 2. Conversational intelligence

| Item | Status | Evidence |
|---|---|---|
| Natural instructions | VERIFIED | Benchmark 80.7% parser / 86.7% with AI, 0 wrong |
| "bill kardo", "bas itna hi", etc. | VERIFIED hi/en/te; IMPLEMENTED ta/mr/bn | `everyday-phrases.test.ts`. Misses [audit]: mr "bas itkach"; ta "போதும்" and en "done" are read as CONFIRM. |
| Intent registry | PARTIAL | 28 intents (`types/index.ts:240`). No intent for show-last-bill, repeat, greeting, pause/continue, explain. |
| Seed phrase dataset | VERIFIED | `tests/fixtures/understanding/` (450 sentences, 6 languages) |
| Semantic recognition of unseen sentences | PARTIAL | BGE-M3 retrieves **products**. Unseen intents go to Qwen3. No intent-level retrieval. |
| Incomplete instructions | VERIFIED | Pending need_rate / choose_product |
| References to earlier items | PARTIAL | "ek aur" works. "woh wala" and "last bill dikhao" are not understood. **B4.** |
| Several instructions in one sentence | VERIFIED | Bench "compound" 39/48 |
| Corrections / change of mind | VERIFIED | "chawal nahi daal", "nahi nahi 3 kilo" |
| Greetings / help | PARTIAL | "hello" gives help. "namaste" and "shukriya" are not understood. |
| Repeat / explain / pause / stop / continue | PARTIAL | stop/ruko cancel. **Spoken repeat is broken (B4).** Replay exists only as a button. |
| Confirmations / rejections in context | VERIFIED | `executor.test.ts`, everyday-phrases |
| Learning verified phrases / shop vocabulary | VERIFIED | `learning.test.ts`; DB test "learned in shop A unknown in shop B" |
| Product / customer aliases | VERIFIED | `aliases.ts`, `learning.test.ts` |
| Clarification when ambiguous | VERIFIED | choose_product / choose_customer |
| Unsupported requests | PARTIAL | [audit] "Ramesh ko 500 bhej do" asks the rate of a product "Ramesh"; "mujhe ek gaana sunao" asks the rate of "Mujhe" |
| No silent failures | **BROKEN** | B1–B4 are silent |
| No unauthorized financial actions | VERIFIED | `assistant.test.ts` ("still asks before money moves", "rejects a number not said", "two money steps"). Cash/UPI save without a yes by design (undo exists). |

### 3. Multilingual voice

| Item | Status | Evidence |
|---|---|---|
| Hindi / English / Telugu end to end | VERIFIED (text + synthetic voice) / HUMAN (real voice) | Dev with AI: hi 24/25, en 24/25, te 25/25. [me] round trips exact |
| Tamil / Marathi / Bengali | PARTIAL | 64% / 60% / 70% parser-only |
| Hinglish | VERIFIED | Bench code-mixed 36/36 |
| Telugu-English mixing | IMPLEMENTED | "rice rendu kilo" works; no dedicated test |
| Native script / romanized | VERIFIED | everyday-phrases, `repair.test.ts` |
| Spoken numbers | **BROKEN (some)** | B3 |
| Quantity / unit / currency | **BROKEN** | B1, B2 |
| Natural voice replies | VERIFIED | `naturalVoice.test.ts`; [me] |
| Consistent reply language | By design | Replies use the shop language. Mic error messages are English only. |
| Background noise / accents | HUMAN | All speech tests are synthetic, one voice per language |
| Mic permission | VERIFIED | e2e `:311` no mic or speech, falls back to typing |
| Listening / processing / speaking states | IMPLEMENTED | `voiceController.ts`, no unit test |
| Interruption / self-hearing | IMPLEMENTED | `bargeIn.ts`, mic closed while speaking; untested on devices |
| Voice failure recovery / manual fallback | VERIFIED | `indicStt.test.ts`, `naturalVoice.test.ts`, typed path |
| **Offline Hindi/English speech** | PARTIAL | Default is Chrome speech, which sends audio to Google and **needs internet**. [me] Whisper works offline (0.55 s) but is off by default, and its launch config points to a model in another project folder. |
| End-to-end voice latency | MISSING | Only the pieces are measured; mic → first audio is never timed |
| Model licences | PARTIAL | OmniVoice (live Telugu voice) is **CC BY-NC**, labelled demo-only in Settings. IndicConformer is marked "not yet evaluated" in `services/voice/README.md:77`. `licenses/` holds fonts only. |

### 4. Billing intelligence

| Item | Status | Evidence |
|---|---|---|
| Multiple products, identification, aliases, packaged/loose, units | VERIFIED | [audit] probe p1; `parser.test.ts`, `matcher.test.ts` |
| Semantic product matching | VERIFIED (AI on) | `hybrid.test.ts` |
| Fractions (dedh, dhai, aadha, 250 g) | VERIFIED; **"sava" BROKEN (B3)** | |
| Quantity-based billing | VERIFIED | |
| **Amount-based billing** | **BROKEN (B1, B2)** | |
| Unit price vs line total | VERIFIED | `executor.test.ts` asks when ambiguous |
| Add / remove / modify / discount | VERIFIED | `billing.test.ts` |
| Review bill / read back total | VERIFIED | "total kitna hua" |
| Recover draft after reload | VERIFIED | `persistence.test.ts`, e2e `:297` |
| Reject unknown products | VERIFIED | Asks the rate, adds nothing |
| Implausible quantity / amount guard | **MISSING** | 150 L or 5000 kg accepted without a question |
| Duplicate prevention | VERIFIED | "confirming twice does not double-record" |
| Confirm before saving | VERIFIED (credit, split, payment, reversal); cash/UPI by design | |

### 5. Financial integrity

| Item | Status | Evidence |
|---|---|---|
| Deterministic integer paise, no float errors | VERIFIED | `billing.ts:33-39`; probe `rupeesToPaise(0.1+0.2)` = 30 |
| Total = paid + outstanding (split) | VERIFIED | `ledger.ts:166`; reconciliation probe |
| Cash / UPI bills | VERIFIED | `ledger.test.ts` |
| Partial payments | VERIFIED | |
| Cash + UPI + udhaar on one bill | PARTIAL | Split is two-way only |
| Credit to the right customer; same-name customers | VERIFIED | probe p5; `finale.test.ts` |
| Repayments reduce balance and are not counted as sales | VERIFIED | `ledger.test.ts` |
| Repayment cash vs UPI | **BROKEN (B7)** | |
| Cancellation reverses effects | VERIFIED | `ledger.test.ts`; probe |
| Wrong-customer move | PARTIAL (B8) | |
| Overpayment / invalid amounts | PARTIAL | 0 rejected, overpay capped after a yes. "minus 50" is heard as 50 (still asks). |
| Duplicate transactions | VERIFIED | `executor.test.ts`; cloud upsert on (shop_id, id) |
| Atomic operations | PARTIAL (B6) | |
| Audit history | VERIFIED | Append-only ledger, `voidedAt`, `reversesId`, `priceHistory` |
| Daily reconciliation | PARTIAL (B7) | |
| AI cannot change money without validation | VERIFIED | `assist.ts:109-160`, `assistant.test.ts` |
| No confirmation bypass by voice | VERIFIED | "…daal do haan" in one sentence still asks; a yes after the bill changes confirms nothing |
| **Silent catalogue price change** | **BROKEN (B1)** | |

### 6. UI/UX

| Item | Status | Evidence |
|---|---|---|
| Consistent design system, typography, colour | VERIFIED [me visual] | Tokens and fonts consistent across 6 screens |
| Landing, onboarding, voice-first billing, navigation | VERIFIED | Screenshots at 375 / 768 / desktop |
| Mobile / tablet / desktop | VERIFIED | No horizontal scroll at 375 or 768 |
| Touch targets | PARTIAL | See §2 scan |
| Contrast / reduced motion | IMPLEMENTED | 2 reduced-motion rules; contrast not measured |
| Listening / processing / speaking indicators | VERIFIED [me] | "Speaking…" plus waveform seen |
| Empty / loading / error / success / offline / confirm states | IMPLEMENTED | Offline banner appears after a 4 s delay; it does not say voice is unavailable offline |
| Indian-shopkeeper feel, no generic SaaS look | VERIFIED [me] | Rupee-first, khata language, the shop's own words |
| Error state for crashes | **MISSING (B5)** | |
| UI language | PARTIAL | English-only interface text |
| UI UX Pro Max skill | Available | Found at `~/Downloads/ui-ux-pro-max-skill-main`. Its top rules (accessibility, 44 px targets, reduced motion, no horizontal scroll) were checked above. A fuller pass is listed as P1 below. |

### 7. Performance and reliability

| Item | Status | Evidence |
|---|---|---|
| STT / intent / AI / TTS latency | PARTIAL | Pieces measured (§2, `LATENCY_OPTIMIZATION.md`). Only bill time and the voice answer latency are recorded in-app (`metrics.ts`). |
| End-to-end transaction time | IMPLEMENTED | `metrics.ts` billMs; no test |
| Unnecessary calls | PARTIAL | Each mic tap runs an uncached 1.5 s health check (`voiceController.ts:124,140`) |
| Model loading | PARTIAL | Cold starts of ~8 s; no warm-everything button |
| Initial load | VERIFIED | Main chunk 840 kB / 244 kB gzip; wasm lazy-loaded. **nginx does not gzip `application/wasm`** [me: `nginx.conf:9`] |
| AI unavailable | VERIFIED | `assistant.test.ts:123` |
| Network disconnect | VERIFIED [me] | Offline test |
| STT failure | VERIFIED | `indicStt.test.ts` fallback |
| DB failure | PARTIAL | Badge shows "Not backed up yet". No timeout on supabase calls, no automatic retry. |
| Stale responses | VERIFIED | `turns.test.ts` |
| Concurrent conflicts | PARTIAL | Two tabs overwrite each other's localStorage (last write wins) |
| No crashes | **MISSING (B5)** | |
| Console errors | VERIFIED [me] | None online |
| Indefinite loading | PARTIAL | Sync and sign-in can spin forever |

### 8. Persistence, offline and security

| Item | Status | Evidence |
|---|---|---|
| Local persistence / reload / draft recovery | VERIFIED | `persistence.test.ts`; [me] offline reload |
| Shop isolation / RLS / access policies | VERIFIED | **[me] `test:db` 8/8 live**; RLS on all 14 tables |
| Secure auth | IMPLEMENTED | Supabase email/password |
| PIN with honest limits | VERIFIED | The UI says it "does not encrypt them" |
| No exposed secrets | VERIFIED [audit] | 0 key-like strings in tracked files or `dist/` |
| Input validation / unauthorized ops | IMPLEMENTED | `isValidData`, DB checks, RLS |
| Local save reliability | PARTIAL (B6) | |
| Offline access / offline billing vs voice | VERIFIED / PARTIAL | [me] Offline works. The banner doesn't say voice needs internet. |
| Sync after reconnect / duplicate-free / status | IMPLEMENTED | Upsert on ids; `online` event triggers sync. Every reload re-uploads all rows. |
| Cloud backup verification | MISSING | |
| JSON export / restore | VERIFIED | `finale.test.ts:234` |
| Privacy disclosure | IMPLEMENTED | Settings says Chrome speech goes to Google; not shown at first mic use |
| Installable PWA | IMPLEMENTED | Manifest + SW; needs HTTPS off localhost |

### 9. Testing and benchmarks

| Item | Status | Evidence |
|---|---|---|
| Unit / e2e / lint / types / build | VERIFIED | §2 (e2e: 1 stale locator) |
| Critical journeys, onboarding, multilingual, multi-turn | VERIFIED | e2e + `e2e-workflow.test.ts` |
| Unfamiliar / ambiguous / unsupported | PARTIAL | Bench covers them; B1–B4 found by probes, not tests |
| Financial edge cases | PARTIAL | No tests for B1, B6, B7, B8 |
| Offline / reconnect | VERIFIED [me] | Scratch Playwright test, not yet in the repo |
| Android devices / real voices / noise | **HUMAN** | Never done |
| Independent held-out benchmark | PARTIAL | `cases.fresh.json` was run 6 Dec, before later parser changes. **Locked `cases.finale.json` (108) is not yet run (by design: once, at the end).** |

Measured results to quote:

| Metric | Measured | Basis |
|---|---|---|
| Understanding accuracy (parser only) | 80.7% | 300 synthetic-text sentences, 6 languages |
| Understanding accuracy (with local AI) | 86.7% dev; 88.0% test (5 Dec) | 150 sentences each |
| Hindi / English / Telugu | 24–25 of 25 each | Dev |
| Wrong product / wrong money | 0 / 0 on the benchmark | **But B1–B3 show real phrasings outside it that go wrong** |
| Clarification rate | 29/300 (9.7%) parser only | |
| Code-mixed Hinglish | 36/36 | |
| Speech recognition | Synthetic only: IndicConformer te/ta/mr/bn 19/17/18/14 of 20 | No human recordings |
| Latency | Parser < 5 ms; AI turn p50 1.25 s; Hindi first audio ~0.4–0.5 s (warm); STT warm 60–90 ms | M5 Mac only |
| Voice vs manual usage | In-app metrics screen exists | **No real usage data yet** |

None of these are real-world accuracy. They come from synthetic text and synthetic voices.

### 10. Real-world validation: **HUMAN** (nothing done yet)

No shopkeeper tests, recordings or feedback exist. The items needing people are: a test protocol, 5–10 shop sessions, a phrase log, timing (manual vs voice) and an issues log. Materials can be prepared (P1, S); the sessions themselves need you.

### 11. Competition and USP (web research, 7 Dec 2026)

- **Voice billing already exists. Do not claim "first" or "only".**
  - Pilloo AI was launched in AP in Feb 2026 and covered as "India's first voice-based billing".
  - Dukaan AI offers multi-item voice billing in hi/mr/gu/bn/en, ₹199 per 28 days.
  - HisaabNow, Total Bill and BillZap also list voice billing.
- **No voice entry in the big ledger and billing apps' public docs:** Khatabook (voice is reminder calls only), OkCredit, Vyapar, myBillBook, Swipe. Paytm Soundbox and BharatPe AI answer payment questions; they don't bill.
- **Defensible differentiators, worded carefully:**
  1. A full voice loop with spoken corrections and a spoken "haan" before any udhaar. We found no competitor that documents voice corrections.
  2. Money correctness by design: deterministic maths, a validator, AI that only proposes. Show the test suite.
  3. Local AI with no per-use cloud cost. Don't say "fully offline" until Hindi/English speech runs offline by default.
  4. Telugu and Tamil voice plus Hinglish. Dukaan lists no Telugu or Tamil.
  5. Per-shop learned vocabulary.
- **Why voice in India (cited):** 98% of Indian internet users consume Indic-language content and about 1 in 5 use voice commands (IAMAI–Kantar 2024). 24.8% of households owe credit to local shops (CMIE/CEDA 2022). Kiranas hold ~91% of mass grocery (Redseer, Jan 2026).

### 12. Deployment and production

| Item | Status | Evidence |
|---|---|---|
| Public deployment | **MISSING** | No URL anywhere |
| HTTPS (mic and PWA on phones) | **MISSING** | `nginx.conf:2` plain HTTP; the dev server is plain HTTP on LAN, so **the phone mic is blocked** |
| AI reachable from user devices | BROKEN (by design) | `device.ts:49-52` uses localhost |
| No dependency on the developer machine | BROKEN | whisper model path is in another project folder (`.claude/launch.json`); 3 Python venvs |
| Environment config | PARTIAL / stale | `.env.example` still says "no variables needed"; Dockerfile has no Supabase build args |
| DB migrations | IMPLEMENTED | 0001–0009 applied to the dev project; [me] RLS verified live |
| Production auth / voice / backup | PARTIAL / MISSING / untested | Free Supabase pauses after 7 idle days |
| Fresh user on a separate device | HUMAN | |
| Infrastructure / cost / scaling docs | PARTIAL / MISSING / PARTIAL | |
| Licences | PARTIAL | OmniVoice NC; IndicConformer not evaluated; `xlsx` from the SheetJS CDN; no NOTICE file |
| Local demo fallback | VERIFIED | Typed and manual paths work with nothing running |
| Round 2 Docker requirement | PARTIAL | `docker compose up --build` gives the key-free build. `.dockerignore` lets ~5 GB (`services/`, `launch-film/`) into the context. |

### 13. Finale demonstration

| Item | Status | Evidence |
|---|---|---|
| End-to-end flow, multilingual, corrections, vocabulary, split + udhaar, reports, error recovery | VERIFIED (typed) | `e2e-workflow.test.ts`, rehearsal test, [me] live |
| New shop setup demo | PARTIAL | With Supabase keys (`billflow-dev`) a new shop needs email sign-up on stage. Use `billflow-local`. |
| Clean, resettable demo shop | VERIFIED | Try Demo is fresh every time |
| Script scene 5 | **BROKEN** | [me] Reset empties all products. Surf, Besan and Fortune aren't in the demo catalogue. |
| Local AI on for the demo | **Manual step** | [me] AI switch is off in this browser; it is per-browser |
| Backup scenarios | IMPLEMENTED | Typed fallback, guided chips |
| Recorded demo | PARTIAL | Films dated 4 Dec, before the 6–7 Dec UI and voice changes |
| Architecture diagrams | IMPLEMENTED | mermaid in `docs/architecture/06,08,10,14`, `docs/ai/*` |
| Verified benchmarks | VERIFIED | §9 |
| Screenshots | **Stale** | `docs/screenshots` dated 28 Nov |
| Jury Q&A / limitations / roadmap | PARTIAL | "Honest numbers" in FINALE_DEMO; README limitations and roadmap are stale |
| Stage hazards | Noted | Venue Wi-Fi (Chrome speech), ~8 s cold starts, hands-free mic in a noisy hall |

### 14. Docs and code quality

| Item | Status | Evidence |
|---|---|---|
| README | **Stale** | Says "No accounts / no backend / no sync"; Round 2 screenshots |
| Install (SETUP.md) | PARTIAL | Clones the old `architecture-redesign` branch, expects "463 tests", omits the IndicConformer service |
| Deployment instructions | PARTIAL | Blockers listed, no runbook |
| Architecture / voice pipeline docs | PARTIAL | PROGRESS stops at 5 Dec. VOICE_ENGINE says IndicConformer is "not wired in" (it is) |
| Intent / financial safety / benchmark methodology docs | IMPLEMENTED | `INTENT_ROUTING.md`, `05-business-logic.md`, `MODEL_EVALUATION.md` |
| Adaptive learning doc | PARTIAL | No dedicated doc |
| `docs/hackathon/PITCH_DECK.md`, `DEMO_SCRIPT.md` | **Stale** | Round 2 claims ("No LLM", "150+ tests") |
| Debug logs | VERIFIED | None in `src/` |
| Unused code | DONE | `src/ai/providers.ts` and 12 never-called functions removed (12 Dec) |
| Uncommitted changes | Listed | `services/voice/bench/demo-rehearsal.json` modified. Untracked: the PDF, `pitch-deck/`, launch-film outputs, `understanding-all-run.json`, `understanding-dev-audit.json`, and this file. |

---

## 5. Prioritised roadmap

Effort: S < 1 h, M 1–4 h, L > 4 h. "You" means a decision or action only you can take.

### P0: before the finale

| # | Task | Effort |
|---|---|---|
| 1 | **Fix amount-based billing (B1, B2).** "₹X ka item" should mean quantity = X ÷ known rate. Never overwrite a catalogue price from a derived rate without asking. Add regression tests. | M |
| 2 | **Fix "sava" and English fractions (B3)**, with tests | S–M |
| 3 | **Sanity question for implausible lines** (e.g. > 25 kg/L or line > ₹5,000 from one phrase) | S |
| 4 | **Make "dobara bolo" / "repeat" replay the last reply (B4)**; keep "ek aur" as +1 | S |
| 5 | **Error boundary + global error handler (B5)**: the books stay safe, with a "Reload" screen | S |
| 6 | **Roll back a failed save (B6)**, and block further billing with a clear message | M |
| 7 | **Offline Hindi/English speech**: portable Whisper model path, plus automatic fallback to Whisper when offline | M |
| 8 | **One-tap stage check**: Ollama + models, voice, STT and Whisper status; warm every language; AI switch state | M |
| 9 | **Phone mic over HTTPS on LAN** (free local certificate) | S–M |
| 10 | Fix the stale e2e locator; fix FINALE_DEMO scene 5 | S |
| 11 | Re-run the fresh held-out set after the fixes; run the locked finale set once at the end | S |
| 12 | **You:** rehearse with a real mic in a noisy room, and on a real Android phone | HUMAN |

### P1: should do

| # | Task | Effort |
|---|---|---|
| 13 | Repayment cash/UPI method (B7) | M |
| 14 | Negative balance after reversal or move: show it as advance or refund due (B8) | M |
| 15 | Graceful unsupported requests ("Ramesh ko 500 bhej do", songs); greetings ("namaste", "shukriya") | M |
| 16 | Edit shop details (owner, address, phone, UPI ID) in Settings | S |
| 17 | Password reset | S |
| 18 | Sync: timeouts, retry, persist the "pushed" map | M |
| 19 | Offline banner says voice needs internet (unless Whisper is on); mic error messages in the shop language | S |
| 20 | nginx gzip for wasm; `.dockerignore` excludes `services/` and `launch-film/` | S |
| 21 | README, SETUP, `.env.example` and screenshots brought to the current product | M |
| 22 | Licence NOTICE for models; check IndicConformer terms | S |
| 23 | Measure end-to-end voice latency (mic → first audio) in-app | M |
| 24 | User-testing protocol and observation sheet for shop visits | S |
| 25 | Touch targets: "Open full bill", switches, quantity box | S |
| 26 | **You: public deployment.** Static host with HTTPS (free tier) + Supabase keys, so judges can open it on their phones. Basic mode only: browser speech, device voice, parser. Needs an account you create. | M + you |

### P2: after the finale

Three-way split; customer rename and merge; translated UI (L); Tamil, Marathi and Bengali accuracy (L); intent-level semantic retrieval; two-tab conflict handling; cloud backup verification; refactor `executor.ts` and `Landing.tsx`; operating-cost and scaling docs; a commercial Telugu voice replacing OmniVoice.

---

## 6. Recommended finale-ready release scope

**P0 items 1–11.** About **1.5–2 days of work**, all free and local, with no architecture change. They fix every wrong-money path found, stop crashes from blanking the screen, take Wi-Fi out of the demo, make the phone mic work, and give a one-tap pre-stage check.

**Then, if time allows:** P1 items 13, 14, 16, 19, 21 and 25.

**Needs you:** item 12 (real mic and phone), item 26 (whether to host a public link), and real shopkeeper sessions (§10).

Acceptance target, from the checklist: a new shopkeeper opens the app, sets up a shop, speaks naturally, bills, takes payments and udhaar, corrects mistakes, reads reports and comes back the next day with data intact. Today that holds on the laptop, except where B1–B5 bite. Item 26 is what makes it hold on the shopkeeper's own phone.
