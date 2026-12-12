# BillFlow: Round 1 readiness report

Audit date: Saturday 12 December 2026 (finale Sunday 13 December). Scope: the current working tree, uncommitted.
This report gives evidence and risks; it does **not** score us against the judging criteria. Only mentors do that.

## 1. Readiness against the four criteria

| Criterion (weight) | What the evidence shows | Readiness | Biggest open risk |
|---|---|---|---|
| **Build depth (50)** | Own rule-based parser for 6 languages, deterministic money engine (integer paise, append-only ledger, reversals with an audit trail), confirmation gates on every money movement, local LLM used only when the parser does not understand and whose answers are checked before use, semantic product search (bge-m3), learned shop vocabulary, 4 shop kinds. 1,215 unit tests, 27 browser tests, 8 database tests, 4 benchmark sets including a blind one. | Strong in code and tests | Mentors only see depth if we **show** it: plan the demo around it (section 7) |
| **Live reliability (20)** | Text level: 0 wrong products or money in the three existing benchmark sets (AI off and on); the blind set has no silent money error left after today's fixes (section 2). Restart, AI down, AI stalled and failed saves were all checked on behaviour. | **Unverified with real voices** | Chrome speech recognition in a noisy hall, with mentors' accents. No human mic test has been done yet (section 5) |
| **Voice-first flow (15)** | Billing, corrections, cash, UPI, split, udhaar, repayment, reports, reversal and vocabulary teaching all complete by voice alone (section 4). Hands-free mode and barge-in exist. | Strong | Setup, catalogue import, backup, PIN and receipt sharing are touch-only; say so honestly if asked |
| **User fit for voice (15)** | A clear user (kirana and small shops, busy hands, low typing comfort, 6 languages, udhaar culture) and voice-native features (amount-based billing, "ek aur", "nahi 3 kilo", "usne 500 diye"). | Strong on paper | Not validated with real shopkeepers; one real-shop clip would help (section 6) |

## 2. Test results and evidence (all re-run on 12 Dec)

| Suite | Command | Result |
|---|---|---|
| Lint, types, unit tests, build | `npm run check` | 0 lint errors, 0 type errors, **1,215 tests passed** in 50 files, build OK. Two speed tests (`performance`, `retrieval`) time out only when an AI benchmark runs at the same time; alone they pass |
| Browser end-to-end (Playwright) | `npm run test:e2e` | **27 passed, 1 skipped** |
| Database (Supabase, rolled-back transactions) | `npm run test:db` | **8 passed** |
| Financial integrity (new) | `tests/integrity.test.ts` | **45/45 passed** (section 3) |
| Reliability (new) | `tests/reliability.test.ts` | **6/6 passed** (section 3) |
| Workflows (new) | `tests/workflows.test.ts` | **7/7 passed** (section 4) |
| Existing benchmark "all" (300 sentences), AI off | `SPLIT=all LLM=none npm run test:live -- understanding` | 253 correct, 3 partial, 28 clarify, 16 declined, **0 wrong** |
| Existing "fresh" (150), AI off | `SPLIT=fresh …` | 106 correct, 1 partial, 28 clarify, 15 declined, **0 wrong** |
| Existing "convo" (58), AI off | `SPLIT=convo …` | 54 correct, 1 partial, 1 clarify, 2 declined, **0 wrong** |
| Same three, AI on (qwen3:4b + bge-m3) | `LLM=qwen3:4b SEMANTIC=bge-m3 LABEL=r1llm …` | all 266 / fresh 113 / convo 54 correct, **0 wrong** in each; AI turns p50 2.2–2.3 s, p90 3.5–4.4 s (`services/voice/bench/understanding-*-r1llm.json`) |

> The existing sets were written alongside development, so they are **not** independent. That is why the blind set below exists.

### The blind evaluation set (new, independent)

- **How it was made.** 285 cases were written by a separate agent that saw only the shop's product list and a user-level description of the app (`tests/fixtures/r1eval/AUTHOR_BRIEF.md`), never the parser or any earlier test sentence.
- **Coverage.** 132 Hindi/Hinglish (Latin and Devanagari), 74 English and 79 Telugu cases. **121 are multi-turn conversations.** They cover 19 categories, from fractions and amount-based billing to pending-question interruptions, duplicate confirmations, invalid money and unsupported requests.
- **How it is scored.** Every turn runs through the real assistant. `tests/live/r1eval.livetest.ts` scores each case on what actually changed: bill lines, saved bills, balances and the open question.
- **How it was used.** The set was not used for tuning. Today's fixes have their own regression tests with different sentences (`tests/off-script.test.ts`, the "round 1 readiness P0 fixes" block).

| Run | Correct | Clarify | Declined | Scored wrong | of which wrong product / money | Turn latency p50 / p90 / max |
|---|---|---|---|---|---|---|
| AI off, before fixes | 223 | 26 | 9 | 27 | 19 / 7 | 10 / 13 / 25 ms |
| **AI off, after fixes** | **237** | 27 | 9 | **12** | 7 / 4 | 11 / 15 / 26 ms |
| **AI on, after fixes** | **237** | 25 | 9 | **14** | 9 / 4 | 18 / 59 / 9,336 ms |

**By language (AI off, after fixes):**

| Language | Cases | Correct | Scored wrong |
|---|---|---|---|
| Hindi | 132 | 107 | 6 |
| English | 74 | 67 | 1 |
| Telugu | 79 | 63 | 5 |

Of the 121 multi-turn cases, 101 were correct and 7 were scored wrong.

**What "scored wrong" means after the fixes.** Every one of the 12 was read by hand. Two kinds remain, and **neither saves money or changes a balance without a spoken "yes" to a question that states the amount**:
- **9 cases put something on the open bill that the tester did not mean.** The bill is shown, the amount is said aloud, and nothing is saved.
- **4 cases record a payment only after an explicit confirmation of the exact amount.** In three of them a customer "pays" crores. The app offers to record only the balance, and the evaluation's author expected a refusal; this is a design choice to decide (P1-5). In the fourth, "half cash, half on Imran's account", the whole bill goes to the account, and the question says so.

## 3. Financial integrity and reliability (behaviour, not code presence)

| Property | How it was checked | Result |
|---|---|---|
| Read-only questions never change anything | 25 questions in 3 languages (balance, price, stock, sales, UPI, totals, top debtors, best sellers, last bill), each asked over an open bill; bills, ledger, payments, rates and lines compared before and after | **Pass** (25/25) |
| A named product never changes another line | Set, remove and add on one of three lines; the other two compared | **Pass** |
| Invalid payments cannot corrupt balances | Negative, zero, "minus", no amount, no number, each followed by "haan"; an overpayment of ₹10,000; "nahi" to a payment | **Pass**: balance never below 0, no payment recorded for invalid amounts |
| Repeated confirmations do not duplicate | "haan haan haan" after credit; "haan haan" after a payment; "cash" twice; the same payment said twice | **Pass**: one record each; the repeat is warned about |
| Reversals keep the ledger consistent | Credit bill, then "pichla bill cancel karo" + haan | **Pass**: balance back to the start, bill kept and marked void |
| Failed transactions leave no partial change | Credit to an unknown customer then "nahi"; a stale confirmation after the bill changed; storage full during a save (existing test) | **Pass** |
| Old bills are unchanged by a rate update | Bill saved, rate changed, bills compared | **Pass** |
| Restart | Open bill + credit + payment, saved, reloaded an hour later | **Pass**: all back, open bill included |
| Local AI throws, returns nonsense, or proposes a ₹99,999 payment | Fake AI on an unclear sentence | **Pass**: nothing saved or opened for confirmation |
| Local AI stalls forever and ignores cancel | Fake AI that never answers | **Fixed today**: the turn gave up after 20 s before (longer if the AI ignored cancel); now **10.0 s** (measured) |
| Money lines never reach the AI | Payment, credit and total lines with a harmful fake AI | **Pass**: 0 AI calls |
| Speech fallbacks | Existing tests: natural voice down / slow / failing mid-reply; Whisper not running (falls back within 1.5 s); Indic speech service error | **Pass** (existing tests) |
| Offline behaviour, venue network | Not testable from here | **Unverified**: drill F02 in the human sheet |

## 4. Voice-first workflow audit

| Workflow | Voice only? | Evidence |
|---|---|---|
| 1 Grocery billing | Yes | `workflows.test.ts` 1: "do kilo chawal, ek kilo cheeni aur aadha litre tel" … "bas" → "haan" → ₹277 cash bill |
| 2 Corrections | Yes | "nahi 2 kilo", "maggi hata do", "ek aur", "X ki jagah Y" (when Y is stocked) |
| 3 Cash and UPI | Yes | "500 ka note diya" says the change; "paid by phonepe"; "100 cash baaki UPI" |
| 4 Credit and repayment | Yes | Existing and new customers (creates after a question); Telugu repayment; "usne 500 diye" uses the customer just talked about |
| 5 Business reports | Yes | Today's sales, UPI, total udhaar, top debtors, best sellers. Low stock needs stock tracking switched on first (touch) |
| 6 Shop vocabulary learning | Yes | "small rice … sona masoori, yaad rakho" (`learning.test.ts`); never learns from unclear speech or a cancel |
| 7 Medical, clothing, stationery | Yes | "do patta dolo", "shirt XL", "jeans 32 number", "teen meter cotton", "five pens and two notebooks" |
| Cancel or undo a saved bill | Yes | "pichla bill cancel karo" + haan |

**Still touch-only:**
- starting the mic (one tap; hands-free mode then keeps listening);
- onboarding and choosing the shop kind;
- catalogue import (CSV or photo) and editing a product's details;
- switching stock tracking on;
- backup and restore, PIN, and language and voice settings;
- sharing a receipt or an udhaar reminder on WhatsApp (voice can draft the reminder; sending needs a tap).

## 5. Issues

### P0: silent wrong product or wrong money (all found today are fixed)
| # | Found by | What happened | Fix and regression test |
|---|---|---|---|
| P0-1 | Blind set en-043 | "250 cash and put the rest on Murugan" **saved the whole ₹450 as cash**; Murugan's ₹200 udhaar was lost | A customer named after "rest/baaki" means their account; any "part paid, rest unclear" sentence is never saved as a full bill. Test: "100 cash and the rest on Sunita" / "…on Zubair" |
| P0-2 | Blind set te-038 | Telugu "oka Amul butter rendu bread" billed **2 butter, 1 bread** (₹161 instead of ₹148) | "oka" at the start of an item is "one". Test: "oka bread rendu maggi" |
| P0-3 | Blind set te-031 | Telugu "ముందు రెండు మ్యాగీ" ("first, two Maggi") **added 2 kg garlic (₹400)** | "ముందు" is a filler word. Test: "ముందు మూడు పార్లే జి ఇవ్వండి" |

### P1: fixed today
- **Crore not understood.** "Lakshmi ne 50 crore diye" was heard as **₹50**, and the confirmation said ₹50. Lakh and crore now work in all six languages, so an overpayment now offers only the balance.
- **కందిపప్పు wrong.** The Telugu everyday name for toor dal matched **chana dal**, behind a "did I hear right?" question. A toor-dal dictionary entry was added. Compound names ending in the same word (పప్పు, dal, oil…) are now compared on their first part, so జీడిపప్పు (cashew) stays unmatched.
- **Hindi "pehle/phir".** "pehle do Maggi" (first, two Maggi) gave 1 Maggi, and one intermediate fix matched Poha. "pehle/phir" are now filler words, and "do" after them is two.
- **Stalled AI.** A stalled local AI held a turn for 20 s or more. The cap is now 10 s, whatever the AI does.

### P1: open (none saves money without a "yes" to a question that states the amount)
1. **Questions that add to the bill.** "కందిపప్పు కిలో ఎంత" (a price question) and "ghee hai na abhi godown mein" (a stock question) add the item to the open bill.
2. **Unknown products matched to a sound-alike, behind a "did I hear right?" question.** Examples: Horlicks → Harpic, "పాట పెట్టండి" (play a song) → battery, "saath mein" → Tata Salt.
3. **Half and half to an account.** "aadha cash aadha Imran ke khate mein" puts the whole bill on the account. The question says "360 to Imran's account".
4. **"nahi nahi, do".** After "teen packet doodh" it replies "cancelled" but leaves 3. "nahi, do" alone and "teen nahi do" work.
5. **Absurd amounts.** "50 crore" now offers to record the whole balance, and the blind set's author expected a refusal. Product decision: refuse amounts far above the balance, or keep the offer.
6. **AI-chosen quantities (AI on only).** "sava kilo cheeni tol do" → 1 kg, and "padi rupayala shampoo" → 1 packet instead of 5. Both come with a "did I hear right?" question.

### P2
- A leading "umm" is taken as a product name, and the app asks its rate.
- బెల్లం (jaggery) asks between Jaggery, Good Day and Good Knight.
- "X ki jagah Y" when Y is not stocked says "didn't understand".
- The low-stock answer needs stock tracking switched on.
- Telugu price questions of the form "X కిలో ఎంత" aren't recognised (the cause of P1-1).

## 6. Human testing required before the mentor round
1. **The 54-scenario blind sheet with three new testers** (`docs/ROUND1_HUMAN_TEST_SHEET.md`), with crowd noise playing and Sunday's mic. Pass bar:
   - 0 P0;
   - Hindi ≥ 90% done;
   - Telugu and English ≥ 80% done;
   - slowest turn ≤ 3 s with the AI warm.
2. **The stranger test (X01) at least three times.** It's the closest thing to the mentor round.
3. **Failure drills F01–F03:** AI stopped, Wi-Fi off, reload mid-bill.
4. **Phone check:** the same five Hindi lines on a phone in Chrome.
5. **Record what failed with the exact words.** Fix only P0s on Sunday morning.

## 7. Five-hour sprint priorities (Sunday)
| Time | Do | Why |
|---|---|---|
| 0:00–0:45 | Run `npm run stage`, warm the voices, and run Stage readiness. Show a mentor the app and ask what they would try. | Catch venue problems (network, mic, noise) first |
| 0:45–2:30 | Fix only what the human tests or the mentors' tries show, **P0 before P1**, each with a test. Candidates if nothing new turns up: P1-1 (questions adding to the bill) and P1-4 ("nahi nahi, do") | Live reliability is decided by the first five sentences a mentor says |
| 2:30–3:30 | Re-run `npm run check`, `npm run test:e2e`, and the blind set with the AI off and on. Expect 0 silent money errors and no new scored-wrong cases. | Proof that the fixes did not break anything |
| 3:30–4:00 | **Code freeze.** Commit. | No changes in the last hour |
| 4:00–5:00 | Rehearse the demo below twice, with a stranger doing the hand-off | The hand-off is the riskiest minute |

## 8. Mentor demonstration (about 6 minutes, then hand over)

| # | Show | What it proves |
|---|---|---|
| 1 | **The problem in one breath:** a busy kirana counter where both hands are full, udhaar is kept in a notebook, and six languages are spoken. | User fit |
| 2 | **A real bill by voice, Hindi.** Say "do kilo chawal aur aadha kilo cheeni", then "nahi, ek kilo" (cheeni becomes 1 kg), then "pachaas rupaye ka tel" (0.357 l), then "teen maggi", "ek aur" (4), then "bas", then "haan" (₹271 cash). | Custom parser: fractions, amount-based billing, context, corrections |
| 3 | **Udhaar and repayment.** Bill "cheeni 1 kilo", say "Ramesh ke khate mein" + haan (250 → 295), then "Ramesh ka kitna baaki?", then "usne 100 diye" + haan (195). | The money engine: confirmation gates, a ledger, and pronouns that mean the customer just talked about |
| 4 | **Ask, don't guess.** Say "ek kilo kaju" (not stocked), which gets "what is the rate?"; say "800" and it is added. Then say a nonsense amount ("Ramesh ne 50 crore diye"), and the app offers only the balance, behind a question. | Wrong money is structurally hard |
| 5 | **Local AI and semantic search.** Medical shop: "bukhar ki goli do patta" gets the right shortlist. Then stop Ollama, and the counter still works. | AI is optional, and its answers are checked before use |
| 6 | **Shop vocabulary.** Teach "small rice … sona masoori, yaad rakho", and next time it is billed straight away. | Adaptive vocabulary |
| 7 | **Telugu:** a short bill and a repayment, with an OmniVoice reply. | Six languages are real |
| 8 | **Reload the page mid-bill.** The bill is still there, and so are the saved bills. | Persistence |
| 9 | **Evidence, one screen:** the blind set (285 cases, 0 silent money errors after fixes) and Stage readiness. | Build depth is measured, not claimed |
| **Hand-off** | "It's your shop now. Talk to it however you like." Give the mentor the mic. Don't coach. Note their exact words when it misses. | Live reliability, off-script |

**If something fails during the hand-off,** say what the app did. Then show where it asked instead of guessing, or that nothing was saved. Don't explain the failure away.

## 9. Files added or changed in this audit
- **New tests:**
  - `tests/integrity.test.ts`, `tests/reliability.test.ts`, `tests/workflows.test.ts`.
  - The "round 1 readiness P0 fixes" block in `tests/off-script.test.ts`.
- **Blind evaluation:**
  - `tests/fixtures/r1eval/AUTHOR_BRIEF.md` and `tests/fixtures/r1eval/cases.json`;
  - `tests/live/r1eval.livetest.ts`;
  - results in `services/voice/bench/r1eval-off.json` and `services/voice/bench/r1eval-on.json`.
- **Fixes:**
  - `src/voice/finaleParse.ts` and `src/voice/parser.ts`: split payments;
  - `src/voice/numbers.ts`: "oka" and "do" after "pehle/phir";
  - the six language files: lakh and crore, and Telugu and Hindi filler words;
  - `src/domain/aliases.ts`: toor dal;
  - `src/voice/matcher.ts`: compound names;
  - `src/assistant/assist.ts`: the 10 s AI cap.
- **Human testing:** `docs/ROUND1_HUMAN_TEST_SHEET.md`.
