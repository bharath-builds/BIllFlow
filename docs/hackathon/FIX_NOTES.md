# Finale fix notes: what was fixed, where, and how it was checked

Work done on 7 Dec 2026, on top of commit `1e08dec` (`main`). **Nothing is committed yet.** Deployment was left out on purpose: the finale demo runs on the laptop.

Bug numbers (B1–B8) refer to `docs/hackathon/FINALE_READINESS.md` §3.

## Evidence at the end (all run on 7 Dec 2026)

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck` | Clean |
| Unit tests (`npm test`) | **901 passed**, 37 files (was 813 in 33 files at `1e08dec`) |
| Playwright e2e (`npm run test:e2e`) | **17 passed**, 1 skipped (the opt-in screenshot capture) |
| DB tests (`npm run test:db`, live Supabase, every test rolled back) | **8/8 passed** |
| Understanding benchmark, parser only, dev + test (300) | 242 correct · 7 partial · 29 clarify · 22 declined · **0 wrong**: identical to before the fixes |
| Fresh held-out set (150) | 102 correct · 2 partial · 33 clarify · 12 declined · 1 wrong: **identical, case for case, to `1e08dec`** (re-run in a clean worktree) |
| New conversation set (58, written with the fixes, so it is a dev set) | 54 correct · 1 partial · 1 clarify · 2 declined · 0 wrong |
| Locked finale set (108) | **Not run, not opened, not changed** (`git status` shows it untouched) |
| Accessibility sweep (Pixel 7, demo shop, 7 screens) | 0 targets under 44 px, 0 unlabelled controls, 0 images without alt |

The one wrong fresh case ("the brown sweetener instead of sugar" → sugar instead of jaggery) was wrong before too. It was left alone so the held-out set isn't tuned to.

---

## Phase 1: money correctness

| # | What was wrong | Fix | Where | Test |
|---|---|---|---|---|
| B1 | "50 rupaye ka chawal" billed 1 kg at ₹50, and saving changed chawal's catalogue price to ₹50 | An amount before a product means **₹50 worth at the shop's rate** (50 ÷ 60 = 0.833 kg, ₹50). If the product has no rate, the app asks for one. An unknown product becomes 1 piece at that amount. | `src/state/executor.ts` (`resolveItem` amount mode, `amountLine`), `src/voice/parser.ts` (`isAmountLinker`, `LINKER_PER`, `FOR_WORDS`) | `tests/finale-fixes.test.ts` "B1/B2 amount billing" (hi, en, te, ta, mr, bn) |
| B1 | Any line total silently overwrote the catalogue price | A rate worked out from a line total (`rateFrom: 'derived'`) or an amount (`'amount'`) **never** changes a known catalogue price. A rate said on purpose ("100 rupaye kilo") is learned only after a successful save, **and the reply says so** ("Naya rate yaad rakha…"). | `src/domain/catalog.ts` (`rememberRates`), `src/domain/billing.ts`, `src/types/index.ts` (`BillItem.rateFrom`), `executor.ts` (`withRateNews`) | `finale-fixes` "rememberRates…"; `tests/executor.test.ts` "a line total never changes the catalogue rate" |
| B2 | "150 ka tel" became 150 litres (₹21,000) | Same amount rule as B1. Plus a **sanity question** for unusually large lines: over 50 kg/L, 50,000 g/ml, 100 packets/pieces, 20 dozen, or ₹20,000 for a line. These are read back and asked about before they count. | `executor.ts` (`LARGE_LINE`, `isLargeLine`), `src/components/PendingPanel.tsx` | `finale-fixes` "sanity checks" |
| — | Counted goods (packets, pieces) could become fractions: "₹50 ka biscuit" at ₹10 → 5 ✓, but "₹55" → 5.5 packets | A non-whole count of a counted unit asks "how many?" (`need_qty`) | `executor.ts`, `PendingPanel.tsx` | `finale-fixes` B1/B2 group |
| B3 | "sava kilo" → 0.25 kg; "two and a half" → 0.5 | Quarter and half words that come before a number add to it (sava 2 = 2.25, paune 2 = 1.75). English "X and a half/quarter" handled. Hindi "aur" is **not** treated as "and" (it joins items). | `src/voice/numbers.ts` | `finale-fixes` "B3 fractions" |
| B4 | "dobara bolo" / "repeat that" **added 1 kg** | REPEAT is its own intent: it says the last reply again and changes nothing. "ek aur" still adds one. | `src/voice/languages/conversation.ts`, `parser.ts`, `executor.ts` (`lastReply`) | `finale-fixes` "B4 repeat" |
| B5 | Any render error blanked the screen mid-sale | Two `ErrorBoundary`s: around the whole app (reload screen; the books are safe on the phone) and around each screen (resets when you navigate). Global `error` and `unhandledrejection` logging. | `src/components/ErrorBoundary.tsx`, `src/main.tsx`, `src/App.tsx` | Typecheck + e2e (no test throws on purpose) |
| B6 | A failed save (e.g. storage full) stayed in memory with only a toast; a reload lost it | `set()` reports failure. On failure the data, conversation context and last receipt are **rolled back**, and the reply becomes "could not save". Success toasts don't show after a failed save. | `src/state/store.ts` | `tests/save-rollback.test.ts` (storage made to fail: bill stays open, error reply, then saves once space is back) |
| — | "bas", "done", "ho gaya" saved the bill as cash with no question | They now **finish the list** (FINISH_BILL): the total is read back with Cash / UPI / Not-yet buttons, and nothing is saved until one is chosen. "bill kar do", "cash", "UPI" still save directly (an undo exists). | `parser.ts`, `executor.ts` (`finishBill`, `confirm_save`), `PendingPanel.tsx` | `tests/save-phrases.test.ts`, `tests/everyday-phrases.test.ts`, `finale-fixes` "confirmation gate" |
| — | "minus 50" was heard as 50 | Negative amounts are refused, with nothing changed | `conversation.ts` (`saysMinus`), `parser.ts`, `executor.ts` | `finale-fixes` "negative and invalid amounts" |
| B7 | A UPI repayment counted as cash in "Cash in" | Payments carry a method (cash or UPI), chosen by voice ("UPI se diye") or with chips on the customer page. The report splits drawer cash from UPI into the bank. | `src/domain/ledger.ts` (`recordPayment`), `src/domain/reports.ts`, `src/screens/Customers.tsx` (`MethodPicker`), `src/screens/Transactions.tsx` | `finale-fixes` "B7 repayments" |
| B8 | Reversing a paid credit bill, or moving it, left a hidden negative balance | A negative balance is shown as an **advance (you owe)**. A **refund** entry (cash or UPI) hands it back, capped at the advance. The ledger stays append-only. A moved bill keeps its original date. | `ledger.ts` (`refundAdvance`, `advanceOf`, `moveBillToCustomer`), `Customers.tsx` (refund form), `reports.ts` (refunds out of cash) | `finale-fixes` "B8 advances and refunds" |
| — | The new fields must survive cloud backup | `method` on payments and ledger rows and `rate_from` on bill items are mapped both ways. **Migration `0010` adds the columns (additive, not applied: needs your approval).** | `src/cloud/mapping.ts`, `supabase/migrations/0010_payment_method_and_refunds.sql` | `tests/cloud*.test.ts` round trip |

## Phase 2: conversation

| What | Fix | Where | Test |
|---|---|---|---|
| Greetings, thanks, pause, continue, "what did you do?", "show last bill" | New intents with short replies in hi/en/te (ta/mr/bn: key lines translated, the rest English). They don't touch the bill and don't drop a pending question. | `src/voice/languages/conversation.ts`, `src/voice/languages/turns.ts`, `executor.ts` (`KEEPS_QUESTION`) | `finale-fixes` "conversation" |
| "Ramesh ko 500 bhej do", "gaana sunao", "sab delete karo" | Answered plainly as not supported, instead of asking the rate of a product called "Ramesh". "Delete everything" is refused. | `conversation.ts` (`unsupportedKind`), `parser.ts` | `finale-fixes`; `executor.test.ts` (mausam → UNSUPPORTED) |
| Finish words missing in ta/mr/bn/en | போதும், बस इतकंच, আর কিছু লাগবে না, "I'm done" | `src/voice/languages/{ta,mr,bn,en}.ts` | `everyday-phrases.test.ts` |
| BGE-M3 for intents | **Evaluated, not adopted.** From the saved runs: parser alone 66 correct / 10 wrong on dev; with semantic retrieval as an intent step, 70 correct / **11 wrong**. More wrong is not acceptable for money. BGE-M3 stays where it measurably helps: product search inside the hybrid (dev 131 vs 122 correct; test 132 vs 122; 0 wrong both). | `services/voice/bench/understanding-dev-*.json` | — |
| Dataset | `cases.convo.json`: 58 conversational cases, hi/en/te first | `tests/fixtures/understanding/cases.convo.json` | Benchmark above |

## Phase 3: voice reliability

| What | Fix | Where |
|---|---|---|
| Whisper model path pointed into another project | `scripts/start-whisper.sh` looks in `$WHISPER_MODEL`, then `models/whisper/`, then `~/.cache/whisper`, and binds to **127.0.0.1 only**. `models/` is git-ignored. `.claude/launch.json` uses the script. Checked: the server came up in 2 s. On this laptop `models/whisper/` is a symlink to the existing model file; SETUP says how to download it on a fresh machine. |
| No offline voice | When the browser is offline, the mic tries local Whisper automatically. If Whisper isn't running, the user is told plainly, in the shop's language, to type. | `src/state/voiceController.ts` |
| A 1.5 s health check on every mic tap | Health answers cached: 30 s when up, 5 s when down. Reset from the stage check. | `voiceController.ts` (`cachedReachable`, `resetVoiceHealth`) |
| End-of-speech → first-audio latency never measured | Measured in-app from the reply's first sound (natural voice `onplaying`, device voice `onstart`). Median and p95 shown on Metrics. | `src/voice/audioStart.ts`, `src/state/metrics.ts`, `src/screens/Metrics.tsx` |
| Mic errors only in English | Voice error messages in hi/en/te | `turns.ts` (`voiceErrors`), `voiceController.ts` |
| Licences | Inventory written. OmniVoice is CC BY-NC (demo only); the commercial swap is documented. | `docs/LICENSES.md` |

## Phase 5: account, settings, accessibility

| What | Fix | Where |
|---|---|---|
| No password reset | "Forgot password?" on sign-in sends a reset email; the link opens a set-new-password sheet | `src/cloud/sync.ts` (`sendPasswordReset`, `updatePassword`, recovery state), `src/components/PasswordRecovery.tsx`, `src/screens/Onboarding.tsx` |
| Only the shop name was editable | Shop name, owner, address, phone, email and UPI ID, with validation. The UPI ID goes into payment reminders. | `src/components/ShopDetails.tsx`, `src/screens/Settings.tsx`, `src/domain/reminders.ts` (`isValidUpiId`) |
| Small touch targets | All chips now ≥ 44 px (shared `.chip` style). Quantity box, "Open full bill" link, switches (larger hit area) and "Create an account" link fixed. | `src/styles/index.css`, `src/screens/Billing.tsx`, `src/components/CurrentBillCard.tsx`, `src/components/ui.tsx`, `src/components/CloudBackup.tsx` |
| Switch track contrast 1.65:1 | Outlined track for the off state | `ui.tsx` |
| Offline banner didn't say what still works | It now says bills save on the phone, voice needs the local engine, and backup resumes later, in hi/en/te | `src/components/OfflineBanner.tsx` |
| Backup and sign-in could spin forever | Every cloud request times out after 15 s. A failed backup retries by itself after 30 s, and again as soon as the network returns. | `src/cloud/client.ts` (`fetchWithTimeout`), `src/cloud/sync.ts` (`retryLater`) — `tests/cloud-timeout.test.ts` |

Contrast was measured: every text colour token is ≥ 4.71:1 on its background. Reduced motion was already respected in CSS.

## Phase 6: tests

- `e2e/billflow.spec.ts:37`: the stale `getByText('Speak. Bill.')` now finds the level-1 heading "Speak. Bill. Done.". **The landing page was not changed.**
- `e2e/billflow.spec.ts:322`: expected the English mic error. The demo shop is Hindi, and the error is now (correctly) in Hindi, so the test expects the Hindi text.
- `tests/db/isolation.dbtest.ts:79`: shop B said "chawal 2 kilo 150", a line total, which (by the B1 fix) no longer changes the catalogue. It now says "chawal 2 kilo 75 rupaye kilo", so the test still proves each shop keeps its own price.
- New: `tests/finale-fixes.test.ts`, `tests/demo-scene5.test.ts` (5), `tests/cloud-timeout.test.ts` (3), `tests/save-rollback.test.ts` (1), and an e2e test for the stage check.
- Real-world protocol: `docs/REAL_WORLD_TEST_PROTOCOL.md` (**HUMAN REQUIRED**).

## Phase 7: demo

| What | Fix | Where |
|---|---|---|
| Scene 5 lines didn't work | Demo shop gains **Surf Excel** (₹120 a packet) and **Besan** (₹90/kg). "ek litre fortune tel" bills the shop's Tel; there is deliberately no separate Fortune oil, because a second oil would make "tel" ambiguous and break the ₹665 Round 2 sentence. All four lines are checked by a test. | `src/data/products.ts` (`DEMO_EXTRA_SEEDS`), `src/data/seed.ts`, `docs/hackathon/FINALE_DEMO.md`, `tests/demo-scene5.test.ts` |
| No one-tap pre-stage check | **Settings → Stage readiness**: checks storage, mic permission (without prompting), browser speech, natural voice, Indian-language listening, offline Whisper and local AI. Then **Warm up voices**. Checked live: all seven green, six voices warm in 5.6 s. | `src/components/StageCheck.tsx`, `Settings.tsx`, e2e "stage check…" |
| Resettable demo | Already present (Settings → Reset demo data); covered by e2e "reset demo data asks for confirmation" | — |
| Docs | README, SETUP, DEMO_SCRIPT and screenshots updated. New: BENCHMARK_RESULTS, COST_AND_SCALE, LIMITATIONS, JURY_QA, REAL_WORLD_TEST_PROTOCOL. | `docs/` |

---

## Needs you

1. **Approve applying migration 0010** (`npm run db:migrate`). It is additive: new optional columns and one widened check, nothing deleted. Until then, cloud backup fails (and retries every 30 s) as soon as the shop records **any repayment** (every payment now carries cash/UPI), a refund, or an amount-priced line, because those columns don't exist yet. Local billing is unaffected. The demo shop is never uploaded.
2. **Approve a commit** (nothing is committed or pushed).
3. **Real microphone rehearsal**, in a noisy room, and a real-phone check (`docs/REAL_WORLD_TEST_PROTOCOL.md`).
4. **Password reset email**: needs a real inbox to click the link once.

## Found while fixing, left as is (documented)

- **"cheeni 50"** (number after the product, no "ka") means 50 kg, ₹2,250. It is read back aloud but not asked about, because 50 is at the sanity limit, not over it. Changing how a bare number is read would shift many benchmark verdicts, so it is documented in `docs/LIMITATIONS.md` instead. Say "50 ka cheeni" for ₹50 worth.
- **Settings → Reset demo data empties the demo shop.** This is deliberate (scene 1 imports a catalogue into an empty shop) and covered by an e2e test. The scripts now say to use **Try Demo** for the full sample shop.
- **"ruko"** still cancels (as before); "ek minute" / "thoda ruko" pause.
