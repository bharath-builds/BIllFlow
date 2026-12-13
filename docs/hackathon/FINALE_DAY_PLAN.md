# Finale day plan: Sunday 13 December 2026

Written 12 Dec 2026. Covers where BillFlow stands, what was fixed today, what is still open, and how to use every hour on Sunday. It's built around the published judging criteria.

---

## 1. Are we ready?

**Yes for the core product, with one unproven risk: a real microphone in a noisy hall.** Every automated check passes, and the money logic has never produced a wrong amount in any benchmark. But the speech side has only been tested with synthetic voices and typed input. Tonight's rehearsal (section 5) is the one thing that must happen before Sunday.

| Check (12 Dec) | Result |
|---|---|
| Lint, typecheck | Pass |
| Unit tests | **1,114 pass**, 47 files (was 1,024 this morning) |
| Browser tests (Playwright, phone size) | **27 pass**, 1 skipped (opt-in screenshots) |
| Benchmark, 300 sentences, 6 languages | **252** correct with the AI off, **266** with it on; **0 wrong** either way |
| Held-out 150 sentences | **106** correct with the AI off, **113** with it on; **0 wrong** (was 1) |
| 58 multi-turn conversations | 54 correct, **0 wrong** with the AI off and on |
| Manual tests for tonight | `docs/hackathon/ROUND1_MANUAL_TESTS.md` (real mic, noise, all six languages, a stranger test) |
| Real app in the browser | Demo shop → price question, "how much is that", top debtors, voice rate change, all checked by hand |

---

## 2. Gaps found today, and fixed

Round 1 is scored mostly on **build depth (50%)** and **live reliability (20%)**, and mentors will "use it themselves, off-script". So I tested BillFlow the way a first-time user talks, not with the demo script. Several everyday sentences **changed the bill with no question asked**. All of these are fixed now, and each one is covered by `tests/off-script.test.ts` (36 tests).

| What someone says | Before | Now |
|---|---|---|
| "what is the price of milk", "doodh ka rate kya hai", "cheeni kitne ki hai", "బియ్యం ధర ఎంత" | **Added the item to the bill** | Says the rate; the bill isn't touched. For a product already on the bill, it reads that line. With a quantity ("do kilo cheeni kitne ki"), it says what that would cost |
| "how much is that" | **Added 1 more of the last item** | Says the total |
| "what is it" (or any sentence with "that"/"it") | Added 1 more of the last item | Changes nothing. "add it again", "same again" and "one more" still work |
| "change dal to 1 kg" while "Did you mean Milk?" is open | **Added 2 L milk** | Changes dal to 1 kg |
| "add one more maggi" while being asked Maggi's rate | **Added 1 kg rice** | Asks Maggi's rate again |
| "I want three soaps", "I need 2 kg rice", "can I get 1 kg sugar" | "What is the rate for *Want*?" | Bills the items |
| "give Ramesh 2 kg rice on credit" | "The bill is empty" | Bills the rice, then asks before putting it on Ramesh's udhaar |
| "who owes me the most", "sabse zyada udhaar kiska hai", "ఎవరు ఎక్కువ బాకీ" | Offered to create a customer called "Who Most Money" | Lists the top 3 balances and the total outstanding |
| "which product sells the most", "sabse zyada kya bikta hai" | Not understood | Lists the 3 best sellers over the last 30 days |
| "stock of rice", "chawal kitna bacha hai" | **Added rice to the bill** | Says the stock, or says plainly that stock isn't tracked for that product |
| "low stock items", "kya khatam ho raha hai" | Not understood | Lists the tracked products at or below their minimum |
| "chawal ka rate 70 kar do", "set price of rice to 70" (not on the bill) | "Rice is not on the bill" | Asks "Change Rice from 60 to 70 a kilo?" with a confirm card. On yes, it updates the catalogue and the price history; past bills are unchanged |
| "show me Ramesh history" | Not understood | Ramesh's balance |

**Files changed:**
- `src/voice/parser.ts`: price, stock and insight questions; the weak "that/it" guard; customer names taken out before reading credit items.
- `src/state/executor.ts`: the answers; the new rate-change confirmation; the "Did you mean" and rate-question guards.
- `src/voice/languages/insights.ts` (new): the phrase lists, kept out of the keyword groups so that no new parser stop words are created.
- `src/voice/languages/turns.ts`: replies in hi/en/te; ta/mr/bn fall back to English, as elsewhere in that file.
- `src/voice/languages/en.ts`: "how much is that", "history", "I want / need / can I get".
- `src/types/index.ts`: the `PRICE_QUERY` and `INSIGHT` intents and the `confirm_rate` question.
- `src/components/PendingPanel.tsx`: the "Change the saved rate?" card.
- `tests/off-script.test.ts` (new).

## 2b. Second pass (evening): every language, Hindi first

I sent off-script sentences in all six languages through the real parser and executor (about 160 sentences, plus 45 Hindi counter sentences). The aim was that **whatever a mentor says, in any of the six languages, they get the right answer or a safe question, never a wrong change.** Everything found is fixed and covered by `tests/off-script.test.ts` (89 tests) and `tests/assistant.test.ts`.

| What someone says | Before | Now |
|---|---|---|
| "add half a kilo of dal" | **₹0.50 a kilo, and the rate was saved** | Dal 0.5 kg, ₹45 |
| "paanch sau ka note diya" | Offered to create a customer called "Note" | "₹276 wapas dijiye. Cash bill save karein?" |
| "ek aur kurkure" (not stocked) | **Added 1 to the last line** | Asks Kurkure's rate |
| "teen nahi do" | Kept 3 | Sets 2 |
| "ek kilo cheeni aur" (sugar already on the bill) | **Set sugar to 1 kg** | Adds 1 kg |
| "ek dozen ande" | Asked the rate for *onion* | 12 eggs |
| "mujhe do kilo aata chahiye", "hume…", "मुझे…" | "Mujhe ka rate kya hai?" | Atta 2 kg |
| "bill dikhao", "kya kya liya" | Not understood | Reads every line and the total |
| "is hafte ki bikri", "sales this week", "ఈ వారం అమ్మకాలు" | Not understood | The 7-day report |
| ta "சுனிதா நூறு ரூபாய் குடுத்தாங்க" | **Added an item called "Sunita" at ₹100** | Payment from Sunita (asks first) |
| ta "எண்ணெய் விலை என்ன" | **Changed the oil line** | Says the rate |
| mr "तेलाचा भाव काय", bn "তেলের দাম কত", "tel kitne rupaye" | Not understood | Says the rate |
| mr "रमेशच्या खात्यावर टाका" | Offered to create a customer "रमेशच्या" | Ramesh's udhaar (asks first) |
| ta "ஜிபே", "போன்பே"; hi "गुगल पे"; bn "ফোনপে" | Not understood | Saves as UPI |
| ta "அதை எடுத்துடுங்க", bn "ওটা বাদ দিন", hi "use hata do" | "— not on the bill" | Removes the line just added |
| mr "चुकलं, काढा" (nothing named) | "— not on the bill" | "Which item should I remove?" |
| Clear bill in ta/mr/bn, "bill saaf karo" | Not understood | Clears the bill |
| bn "দশ টাকা কম করুন" | Not understood | ₹10 discount |
| te "…కూడా", mr "…पण", ta "…ும்" (meaning "also") | "Did you mean…?" | Adds the item |
| "the brown sweetener instead of sugar" | **Added sugar** (the one wrong in the held-out set) | Sugar is never added |
| "Ramesh ne -100 diye" with the local AI on | **The AI recorded ₹100** (the parser had refused it) | A negative amount never reaches the AI |
| Every reply in Tamil, Marathi and Bengali | Reports, summaries, prices and insights were in English | All in the language itself |

The demo kirana now also stocks eggs, bread, Maggi, Parle-G, ghee and curd: the first things a visitor asks for.

**Benchmarks after this pass:**

| Set | Local AI off | Local AI on (qwen3:4b + bge-m3) |
|---|---|---|
| 300 sentences, 6 languages | **252** correct (was 242), 0 wrong | **266** correct, 0 wrong |
| 150 held-out sentences | **106** correct (was 102), **0 wrong** (was 1) | **113** correct, 0 wrong |
| 58 multi-turn conversations | 54 correct, 0 wrong | 54 correct, **0 wrong** (was 1 wrong money) |

---

## 3. Still open (honest list)

| Gap | What happens | Risk | What to do |
|---|---|---|---|
| **Real microphone, noisy room** | Never measured | **High.** This is the live-reliability score | Tonight's rehearsal (section 5). Bring a headset mic on Sunday (the mail lists "headphones with a mic") |
| "add kurkure" with no quantity, for a product the shop doesn't stock | The parser doesn't understand it; with local AI on, the model is asked | Low, nothing changes | Say "2 kurkure" and it asks the rate. Could be a sprint task (section 6) |
| Credit sale for a customer who doesn't exist yet, in one sentence ("give Priya 2 kg rice on credit") | "The bill is empty" | Low, nothing changes | Two steps: bill it, then "Priya ke khate mein". Sprint task #2 |
| "2 kg rice on Ramesh account" (no "'s", no "put it on") | Adds the rice but doesn't start the udhaar | Low | Say "Ramesh ke khate mein" or "put it on Ramesh's account" |
| Clothing shop: "saree price 1100" | Offers to change the saved saree rate (asks first) | Low | "saree 1100" bills one saree at ₹1,100 |
| Live-transcription work (`src/voice/liveTranscription.ts` and others) | Present and passing all tests, but **not committed** | None | Commit tonight after the rehearsal |
| Market-size figure on the deck | "~60 million: needs verification" | Medium in Round 2 | Replace it tonight with one sourced figure, or remove it. Don't quote an unsourced number to investors |

---

## 4. How each criterion is won

### Round 1: mentors, everybody (100 points)

| Criterion | Weight | What earns it | Show this |
|---|---|---|---|
| **Build depth**: logic, data and fallbacks beyond the APIs | **50%** | Proof that the intelligence is ours, not an API call | The parser is deterministic (under 5 ms), and the AI only *proposes* while code computes integer paise. Append-only ledger. Confirmation gates. Amount billing ("50 ka cheeni"). Three STT engines with fallback (Chrome → Whisper offline → IndicConformer for Telugu). Shop-taught vocabulary. Benchmark: 0 wrong money in 508 sentences. **Open Settings → Stage readiness and Voice metrics; they're evidence on screen** |
| **Live reliability**: mentors use it themselves | 20% | It doesn't break when someone else talks to it | Hand over the laptop. Today's fixes target exactly this. If it doesn't understand, it says so and changes nothing. That's a feature: say it |
| **Voice-first flow** | 15% | The whole task runs on voice | Bill → correct → udhaar → "haan" → payment → "aaj kitna bika", all without touching the screen. Hands-free conversation mode |
| **User fit for voice** | 15% | A clear user, a real pain point, why voice wins | The shopkeeper's hands are busy weighing and packing; they don't type English; udhaar lives in a notebook. Voice is the only input that fits the counter |

**The 30-second hand-over to a mentor (a structure, not a script):**
1. Who it's for, in one sentence (a kirana owner, Hindi first).
2. "Talk to it the way a customer orders. Hindi, English, Telugu or a mix."
3. Point at the "Try" chips only if they freeze. Otherwise stay quiet and let them drive.
4. When it asks a question ("which oil?", "sahi hai?"), say: "It asks instead of guessing when money is involved."
5. Finish with the money-safety line: AI proposes, code computes, nothing is saved without a "haan".

**Good off-script things to invite** (all verified today): "doodh kitne ka hai", "who owes me the most", "best sellers this month", "chawal ka rate 70 kar do", "Ramesh ne 200 UPI se diye", "pichla bill cancel karo", "dobara bolo", "kaise hua?".

### Round 2: jury, top 15 (four criteria, 25% each)

The jury is investors and operators (Nexus, PeakXV, Together Fund, Cars24, The Product Folks, Microsoft, Scaler). Build the 5–7 minutes as four equal blocks, one for each criterion:

1. **Problem and market:** one shopkeeper, one rush-hour moment, the notebook. Then *one* sourced market number and the first segment (owner-run kirana in Hindi and Telugu towns that already give udhaar and take UPI). Don't stack unverified TAM figures.
2. **Competitive edge and adoption:** don't claim to be first (Dukaan AI and Pilloo AI exist; `docs/hackathon/JURY_QA.md`). The edge is:
   - money correctness by design (0 wrong money);
   - "haan" gates on every udhaar;
   - ₹0 per use (local models, on-device data);
   - Indian-language depth (Telugu IndicConformer, code-mixing);
   - the vocabulary each shop teaches, which is the moat: it gets better per shop and doesn't transfer to a competitor.

   For adoption: the UPI-QR habit is already there; this is "speak instead of the notebook".
3. **Technical depth:** a 60-second live demo (the scene 1–2 flow from `docs/hackathon/FINALE_DEMO.md`) plus one architecture sentence: parser → optional local LLM proposes → executor validates → ledger. Then the benchmark slide.
4. **Risks and challenges** (investors reward naming these yourselves):
   - speech in noise (headset; the read-back plus "sahi hai?" before money);
   - no real-shop testing yet (the protocol in `docs/REAL_WORLD_TEST_PROTOCOL.md`; the first 10 shops are the next step);
   - OmniVoice is non-commercial (the Apache Parler replacement is already wired);
   - distribution cost (FMCG distributors, UPI-QR installers).

**Special awards to aim at:** Best Use of Voice (corrections, "haan" gates, hands-free, six languages) and Best UX (the confirm cards, spoken read-backs, the phone layout). Say these phrases out loud to the jury.

---

## 5. Tonight (12 Dec): must-do, in order

1. **Real-mic rehearsal, about 45 min.** Run `npm run stage` (starts Ollama, both voice services and the app, and warms the Telugu OmniVoice), then Settings → Stage readiness → all green → Warm up voices. Play crowd or market noise from a phone at normal volume. Say 20 off-script sentences each in Hindi and English, and 10 in Telugu, with the laptop mic and then the headset. Note every miss. **Decide which mic to use on Sunday from this, not by guess.**
2. Commit the uncommitted work, including today's fixes (they're separate from the live-transcription changes, so two commits). Push only once you're happy.
3. **Phone check:** open the app on a phone over the LAN (`billflow-dev`, `--host`). A mentor may ask to see it on a phone.
4. Fix or remove the market-size line in the deck.
5. **Pack:**
   - laptop and charger, plus an extension board if you have one;
   - government photo ID (a digital copy works);
   - the event ticket;
   - headset with a mic;
   - phone hotspot as Wi-Fi backup.

   Pre-download everything: Ollama models, HF models with `HF_HUB_OFFLINE=1`, `npm` installs. The venue Wi-Fi isn't to be trusted.
6. Sleep. Check-in is **8:30–8:45 AM, Registration Area, Gate 6** (Gate 7 if driving).

---

## 6. Sunday: the 5-hour build sprint

The rule: **freeze the code 60 minutes before evaluation.** After the freeze, only rehearse.

| Time in sprint | Do |
|---|---|
| 0:00–0:20 | Set up at the desk: power, every service, Stage readiness all green, warm voices. Run `npx vitest run tests/off-script.test.ts tests/e2e-workflow.test.ts` |
| 0:20–0:45 | **Get mentor feedback early.** Ask a mentor to use it for 3 minutes, off-script. Write down every miss. This decides the next two hours |
| 0:45–3:00 | Fix what the mentors hit, smallest first. Each fix gets a test in `tests/off-script.test.ts`, then rerun `SPLIT=all LLM=none npm run test:live -- understanding` (must stay at 0 wrong). If no feedback arrives, take sprint tasks 1–3 below |
| 3:00–4:00 | Final full check: `npm run check`, then `npx playwright test`. Commit. **Code freeze** |
| 4:00–5:00 | Rehearse the mentor hand-over and the 5–7 minute jury run, twice each, at the desk with noise around. Time it |

**Pre-chosen sprint tasks**, ranked by score impact for effort. Each is small and testable:
1. ~~"ek aur maggi"~~ Done 12 Dec (asks the new item's rate).
2. A credit sale for a new name in one sentence: offer to create the customer, keeping the items (`parser`, the credit branch, and `askCreate`).
3. "add kurkure" with no quantity, for a product not stocked: treat an explicit "add <unknown word>" as one item and ask its rate.
4. ~~Tamil, Marathi and Bengali replies~~ Done 12 Dec.

**Don't** start anything new on the day: no new screens, no deploy, no new models. Emergent credits are optional; BillFlow doesn't need them, and the ₹0 stack is part of the pitch.

---

## 7. On-the-day failure plan

| If… | Then |
|---|---|
| Venue Wi-Fi drops | Chrome speech stops. Settings → speech engine → Whisper (local), or use the phone hotspot. Billing itself is offline-safe |
| The hall is too noisy | Headset. Shorter sentences. Tap-to-talk instead of hands-free |
| Ollama is slow or down | The parser handles everything in the demo script; the app says when the AI is off. Don't restart services mid-demo |
| A wrong line appears | Correct it by voice ("cheeni hata do", "2 kilo kar do"). It shows the corrections feature; say so calmly |
| A mentor asks for something not built (GST invoice, printing, stock by voice for untracked items) | "Not built yet." Point to `docs/LIMITATIONS.md`. Never fake it |
