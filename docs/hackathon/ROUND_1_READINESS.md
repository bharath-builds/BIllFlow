# BillFlow: Round 1 readiness report

Audit date: Saturday 12 December 2026 (finale Sunday 13 December). First pass committed as 45ee184; this version adds the pre-freeze fixes (section 5a).

> **Disclosure: the blind evaluation set is no longer untouched.** Its failures were read case by case to find the pre-freeze issues fixed in section 5a. The fixes are general and tested with different sentences (`tests/finale-risks.test.ts`), but the after-fix numbers on this set are no longer independent evidence. A fresh blind set would be needed for that; the human tests (section 6) are now the independent check.
This report gives evidence and risks; it does **not** score us against the judging criteria. Only mentors do that.

## Latest counter checks on 12 December

| Check | Result |
|---|---|
| 285 previously inspected text scenarios, separately with Qwen enabled and disabled | Each run finished 249 correctly, asked for clarification on 27, declined 9 and scored 0 wrong. Two clarifications met the case's acceptance criteria. See `services/voice/bench/r1eval-counter-on.json` and `r1eval-counter-off.json`. |
| Held-out synthetic speech | The local recognisers produced the expected command intent in 80 of 105 engine/utterance pairs. IndicConformer ranged from 9/15 in Hindi and Bengali to 15/15 in Telugu. Whisper reached 8/15 in Hindi and 13/15 in English. These tests score command type. |
| Synthetic English transaction | Whisper and the billing engine handled three items, a spoken quantity correction and a credit confirmation. The bill was ₹250 and Ramesh’s balance went from ₹250 to ₹500. Reproduce with `COUNTER_AUDIO=1 npm run test:live -- counter-audio` on the stage Mac. |
| Browser fallback | In Chromium with browser recognition unavailable, a synthetic microphone recording went through local Whisper and produced “Sugar 2 kilo, 90 rupees.” |
| Human microphone | The builder reported a successful check. The independent tester grid, including timing and exact balances, is still open. |

The following sections record the earlier pre-freeze audit. The newer checks above supersede its status for weak product matches, hesitation words, quarter-kilo quantities and microphone testing.

## 1. Readiness against the four criteria

| Criterion (weight) | What the evidence shows | Readiness | Biggest open risk |
|---|---|---|---|
| **Build depth (50)** | Own rule-based parser for 6 languages, deterministic money engine (integer paise, append-only ledger, reversals with an audit trail), confirmation gates on every money movement, local LLM used only when the parser does not understand and whose answers are checked before use, semantic product search (bge-m3), learned shop vocabulary, 4 shop kinds. 1,250 unit tests, 27 browser tests, 8 database tests, 4 benchmark sets including one written blind (since inspected). | Strong in code and tests | Mentors only see depth if we **show** it: plan the demo around it (section 7) |
| **Live reliability (20)** | Text level: 0 wrong products or money in the three existing benchmark sets (AI off and on); the blind set (since inspected) has 0 wrong-money cases left (section 2). Restart, AI down, AI stalled and failed saves were all checked on behaviour. | **Unverified with real voices** | Chrome speech recognition in a noisy hall, with mentors' accents. No human mic test has been done yet (section 5) |
| **Voice-first flow (15)** | Billing, corrections, cash, UPI, split, udhaar, repayment, reports, reversal and vocabulary teaching all complete by voice alone (section 4). Hands-free mode and barge-in exist. | Strong | Setup, catalogue import, backup, PIN and receipt sharing are touch-only; say so honestly if asked |
| **User fit for voice (15)** | A clear user (kirana and small shops, busy hands, low typing comfort, 6 languages, udhaar culture) and voice-native features (amount-based billing, "ek aur", "nahi 3 kilo", "usne 500 diye"). | Strong on paper | Not validated with real shopkeepers; one real-shop clip would help (section 6) |

## 2. Test results and evidence (all re-run on 12 Dec)

| Suite | Command | Result |
|---|---|---|
| Lint, types, unit tests, build | `npm run check` | 0 lint errors, 0 type errors, **1,250 tests passed** in 51 files, build OK. Two speed tests (`performance`, `retrieval`) time out only when an AI benchmark runs at the same time; alone they pass |
| Browser end-to-end (Playwright) | `npm run test:e2e` | **27 passed, 1 skipped** |
| Database (Supabase, rolled-back transactions) | `npm run test:db` | **8 passed** |
| Financial integrity (new) | `tests/integrity.test.ts` | **45/45 passed** (section 3) |
| Reliability (new) | `tests/reliability.test.ts` | **7/7 passed** (section 3) |
| Pre-freeze risks (new) | `tests/finale-risks.test.ts` | **33/33 passed** (section 5a) |
| Workflows (new) | `tests/workflows.test.ts` | **7/7 passed** (section 4) |
| Existing benchmark "all" (300 sentences), AI off | `SPLIT=all LLM=none npm run test:live -- understanding` | 253 correct, 3 partial, 28 clarify, 16 declined, **0 wrong** |
| Existing "fresh" (150), AI off | `SPLIT=fresh …` | 106 correct, 1 partial, 28 clarify, 15 declined, **0 wrong** |
| Existing "convo" (58), AI off | `SPLIT=convo …` | 54 correct, 1 partial, 1 clarify, 2 declined, **0 wrong** |
| Same three, AI on (qwen3:4b + bge-m3) | `LLM=qwen3:4b SEMANTIC=bge-m3 LABEL=on …` | all 266 / fresh 113 / convo 54 correct, **0 wrong** in each; AI turns p50 2.2–2.6 s, p90 4.0 s (`services/voice/bench/understanding-*-on.json`) |

After the pre-freeze fixes, all three sets were re-run with the AI off (`LABEL=off`) and on (`LABEL=on`): the same correct counts as before, **0 wrong** in each.

> The existing sets were written alongside development, so they are **not** independent. That is why the blind set below exists.

### The blind evaluation set (new, independent)

- **How it was made.** 285 cases were written by a separate agent that saw only the shop's product list and a user-level description of the app (`tests/fixtures/r1eval/AUTHOR_BRIEF.md`), never the parser or any earlier test sentence.
- **Coverage.** 132 Hindi/Hinglish (Latin and Devanagari), 74 English and 79 Telugu cases. **121 are multi-turn conversations.** They cover 19 categories, from fractions and amount-based billing to pending-question interruptions, duplicate confirmations, invalid money and unsupported requests.
- **How it is scored.** Every turn runs through the real assistant. `tests/live/r1eval.livetest.ts` scores each case on what actually changed: bill lines, saved bills, balances and the open question.
- **How it was used.** For the first pass it was not used for tuning; those fixes have their own regression tests with different sentences (`tests/off-script.test.ts`, the "round 1 readiness P0 fixes" block). **For the pre-freeze pass its failures were inspected** (see the disclosure at the top), so the last two rows below are not blind results.

| Run | Correct | Clarify | Declined | Scored wrong | of which wrong product / money | Turn latency p50 / p90 / max |
|---|---|---|---|---|---|---|
| AI off, before fixes (blind) | 223 | 26 | 9 | 27 | 19 / 7 (+1 neither) | 10 / 13 / 25 ms |
| AI off, after first-pass fixes (blind; no semantic search) | 237 | 27 | 9 | 12 | 7 / 4 (+1 neither) | 11 / 15 / 26 ms |
| AI on, after first-pass fixes (blind) | 237 | 25 | 9 | 14 | 9 / 4 (+1 neither) | 18 / 59 / 9,336 ms |
| **AI off, after pre-freeze fixes (inspected)** | **246** | 26 | 9 | **4** | 3 / 0 (+1 neither) | 19 / 30 / 112 ms |
| **AI on, after pre-freeze fixes (inspected)** | **247** | 25 | 9 | **4** | 3 / 0 (+1 neither) | 12 / 17 / 7,266 ms |

**Reconciling the counts.** "Scored wrong" = wrong product + wrong money + cases that were neither. One case (hi-008, a leading "umm") fails its expectation without a wrong product or money, so in every run the total is one more than the two columns added. The earlier text of this report said "9 cases put something on the bill" for the AI-off run; the files (`services/voice/bench/r1eval-off.json`) show **7** wrong-product cases plus the 1 "neither". Corrected here. The first AI-off run was also made without semantic search (`"semantic": null` in its file); the later runs used bge-m3. Files: `r1eval-off.json`, `r1eval-on.json` (first pass), `r1eval-off2.json`, `r1eval-on2.json` (pre-freeze).

**By language (AI off; first pass → pre-freeze, the latter inspected):**

| Language | Cases | Correct | Scored wrong |
|---|---|---|---|
| Hindi | 132 | 107 → 111 | 6 → 2 |
| English | 74 | 67 → 68 | 1 → 0 |
| Telugu | 79 | 63 → 67 | 5 → 2 |

Of the 121 multi-turn cases: 101 correct and 7 scored wrong after the first pass; 106 correct and 2 wrong after the pre-freeze fixes.

**What is still scored wrong (pre-freeze, AI off and on).** All four were read by hand. **None changes money**; each puts a line on the open bill and says it aloud, and three of them also ask "did I hear that right?":
- hi-006: "saath mein" (along with) heard as Tata Salt, with a confirmation question.
- te-023, te-034: Horlicks (not stocked) matched to Harpic, with a confirmation question.
- hi-008: a leading "umm" is taken as a new product, and the app asks its rate.

## 3. Financial integrity and reliability (behaviour, not code presence)

| Property | How it was checked | Result |
|---|---|---|
| Read-only questions never change anything | 25 questions in 3 languages (balance, price, stock, sales, UPI, totals, top debtors, best sellers, last bill), each asked over an open bill; bills, ledger, payments, rates and lines compared before and after | **Pass** (25/25) |
| A named product never changes another line | Set, remove and add on one of three lines; the other two compared | **Pass** |
| Invalid payments cannot corrupt balances | Negative, zero, "minus", no amount, no number, each followed by "haan"; an overpayment of ₹10,000; "nahi" to a payment | **Pass**: balance never below 0, no payment recorded for invalid amounts; ₹10,000 against a ₹250 balance is now **refused** (was: offered ₹250) |
| Repeated confirmations do not duplicate | "haan haan haan" after credit; "haan haan" after a payment; "cash" twice; the same payment said twice | **Pass**: one record each; the repeat is warned about |
| Reversals keep the ledger consistent | Credit bill, then "pichla bill cancel karo" + haan | **Pass**: balance back to the start, bill kept and marked void |
| Failed transactions leave no partial change | Credit to an unknown customer then "nahi"; a stale confirmation after the bill changed; storage full during a save (existing test) | **Pass** |
| Old bills are unchanged by a rate update | Bill saved, rate changed, bills compared | **Pass** |
| Restart | Open bill + credit + payment, saved, reloaded an hour later | **Pass**: all back, open bill included |
| Local AI throws, returns nonsense, or proposes a ₹99,999 payment | Fake AI on an unclear sentence | **Pass**: nothing saved or opened for confirmation |
| Local AI stalls forever and ignores cancel | Fake AI that never answers | **Fixed today**: the turn gave up after 20 s before (longer if the AI ignored cancel); now **10.0 s** (measured) |
| Semantic search stalls | Fake search that never answers | **Fixed pre-freeze**: the 10 s limit now covers search and model together (a 13.6 s turn was seen in the blind run); slowest benchmark turn now 7.3 s |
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
- **Crore not understood.** "Lakshmi ne 50 crore diye" was heard as **₹50**, and the confirmation said ₹50. Lakh and crore now work in all six languages, so a payment far above the balance is now refused (5a-6).
- **కందిపప్పు wrong.** The Telugu everyday name for toor dal matched **chana dal**, behind a "did I hear right?" question. A toor-dal dictionary entry was added. Compound names ending in the same word (పప్పు, dal, oil…) are now compared on their first part, so జీడిపప్పు (cashew) stays unmatched.
- **Hindi "pehle/phir".** "pehle do Maggi" (first, two Maggi) gave 1 Maggi, and one intermediate fix matched Poha. "pehle/phir" are now filler words, and "do" after them is two.
- **Stalled AI.** A stalled local AI held a turn for 20 s or more. The cap is now 10 s, whatever the AI does.

### 5a. Fixed before the freeze (each with tests in `tests/finale-risks.test.ts`, sentences not taken from the blind set)
1. **Price and stock questions never change the bill.** "X kilo kitna", "ghee hai kya", "do you have bread", "బియ్యం కిలో ఎంత", Tamil, Marathi and Bengali forms are answered as questions; with an unclear product nothing is added. "hai na? ek litre de do" (a quantity said) is still an order.
2. **Half cash, half credit.** "aadha cash aadha Sunita ke khate mein", "half cash, half on X's account", "సగం నగదు సగం X ఖాతాలో" make a split of exactly half, behind the usual question. **Also found and fixed (P0-4, silent wrong money, present in 45ee184):** "half in cash and half by UPI" was saved **without a question** as ₹0.50 cash + the rest UPI ("half" was read as the number 0.5); it is now an exact half. "aadha Ramesh ke khate mein" alone (other half unclear) saves nothing.
3. **The AI keeps the heard quantity or amount.** When the parser heard "sava kilo" or "50 ka" but doubted the product, the AI may pick the product only. Also: Telugu "rupayala" ("rupees' worth") is now read as money, not a count.
4. **Requests BillFlow does not do** (songs, films, news, weather, jokes, in six languages) get a plain "I can't do that"; no product is guessed from their words.
5. **"nahi nahi, do"**, "no no, two kg", "కాదు కాదు రెండు" change the quantity of the last line. A plain "nahi" is still cancel.
6. **Absurd repayments are refused.** A payment above both twice the balance and the balance + ₹1,000 is refused with nothing recorded and the question "how much did you receive?". A small overpayment (₹300 against ₹250) still asks "record ₹250?".

### P1: open (none changes money)
1. **Unknown products matched to a sound-alike, behind a "did I hear right?" question.** Horlicks → Harpic, "saath mein" → Tata Salt. The line is on the open bill until the shopkeeper answers.
2. **AI-chosen quantities (AI on only)** remain possible where the parser heard no number; always behind a question.

### P2
- A leading "umm" is taken as a product name, and the app asks its rate.
- బెల్లం (jaggery) asks between Jaggery, Good Day and Good Knight.
- "X ki jagah Y" when Y is not stocked says "didn't understand".
- The low-stock answer needs stock tracking switched on.
- "maggi hai kya, teen packet chahiye" **with a comma** adds 1 Maggi and asks the rate of "chahiye" (the same sentence without the comma gives 3). Present before these fixes; Chrome rarely inserts commas in Hindi.

## 6. Human testing required before the mentor round
1. **The 54-scenario blind sheet with three new testers** (`docs/hackathon/ROUND1_HUMAN_TEST_SHEET.md`), with crowd noise playing and Sunday's mic. Pass bar:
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
| 0:45–2:30 | Fix only what the human tests or the mentors' tries show, **P0 before P1**, each with a test. Candidates if nothing new turns up: P1-1 (sound-alike unknown products) and the P2 comma case | Live reliability is decided by the first five sentences a mentor says |
| 2:30–3:30 | Re-run `npm run check`, `npm run test:e2e`, and the blind set with the AI off and on. Expect 0 silent money errors and no new scored-wrong cases. | Proof that the fixes did not break anything |
| 3:30–4:00 | **Code freeze.** Commit. | No changes in the last hour |
| 4:00–5:00 | Rehearse the demo below twice, with a stranger doing the hand-off | The hand-off is the riskiest minute |

## 8. Mentor demonstration (about 6 minutes, then hand over)

| # | Show | What it proves |
|---|---|---|
| 1 | **The problem in one breath:** a busy kirana counter where both hands are full, udhaar is kept in a notebook, and six languages are spoken. | User fit |
| 2 | **A real bill by voice, Hindi.** Say "do kilo chawal aur aadha kilo cheeni", then "nahi, ek kilo" (cheeni becomes 1 kg), then "pachaas rupaye ka tel" (0.357 l), then "teen maggi", "ek aur" (4), then "bas", then "haan" (₹271 cash). | Custom parser: fractions, amount-based billing, context, corrections |
| 3 | **Udhaar and repayment.** Bill "cheeni 1 kilo", say "Ramesh ke khate mein" + haan (250 → 295), then "Ramesh ka kitna baaki?", then "usne 100 diye" + haan (195). | The money engine: confirmation gates, a ledger, and pronouns that mean the customer just talked about |
| 4 | **Ask, don't guess.** Say "ek kilo kaju" (not stocked), which gets "what is the rate?"; say "800" and it is added. Then say a nonsense amount ("Ramesh ne 50 crore diye"), and the app refuses it and records nothing. | Wrong money is structurally hard |
| 5 | **Local AI and semantic search.** Medical shop: "bukhar ki goli do patta" gets the right shortlist. Then stop Ollama, and the counter still works. | AI is optional, and its answers are checked before use |
| 6 | **Shop vocabulary.** Teach "small rice … sona masoori, yaad rakho", and next time it is billed straight away. | Adaptive vocabulary |
| 7 | **Telugu:** a short bill and a repayment, with an OmniVoice reply. | Six languages are real |
| 8 | **Reload the page mid-bill.** The bill is still there, and so are the saved bills. | Persistence |
| 9 | **Evidence, one screen:** the 285-case set written blind (0 wrong-money cases after fixes; say plainly that we have since inspected it) and Stage readiness. | Build depth is measured, not claimed |
| **Hand-off** | "It's your shop now. Talk to it however you like." Give the mentor the mic. Don't coach. Note their exact words when it misses. | Live reliability, off-script |

**If something fails during the hand-off,** say what the app did. Then show where it asked instead of guessing, or that nothing was saved. Don't explain the failure away.

## 9. Files added or changed in this audit
- **New tests:**
  - `tests/integrity.test.ts`, `tests/reliability.test.ts`, `tests/workflows.test.ts`.
  - The "round 1 readiness P0 fixes" block in `tests/off-script.test.ts`.
  - `tests/finale-risks.test.ts` (pre-freeze fixes).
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
- **Human testing:** `docs/hackathon/ROUND1_HUMAN_TEST_SHEET.md`.
