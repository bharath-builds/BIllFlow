# BillFlow: Scaler HackOS finale demo

The story is a pharmacy that has never used BillFlow. It sets up in two minutes,
imports its own catalogue and bills by voice in Hindi, English and Telugu. It
corrects mistakes by talking and keeps udhaar. The shop teaches the assistant its
own words.

Every line below has been run through the real app logic. Two automated
checks back it up:

- `tests/e2e-workflow.test.ts` runs the whole journey in hi, en and te, plus
  the shop-learning scene, on every test run.
- `tests/live/demo-rehearsal.livetest.ts` runs the AI-assisted lines against
  the real local model. Its last results are in
  `services/voice/bench/demo-rehearsal.json`.

Only lines that passed are in this script. If you change a line, run both
again.

## Before going on stage

1. **Ollama** is running with `qwen3:4b` and `bge-m3` pulled. Run:

   ```bash
   ollama list
   ```

2. **Voice service** is started from `.claude/launch.json` (`billflow-voice`).
   It keeps every voice loaded (`BILLFLOW_IDLE_UNLOAD_S=0`). Telugu, Tamil,
   Marathi and Bengali need `BILLFLOW_DEMO_VOICES=1`.
3. **App** open in Chrome. Settings shows the natural voice as ready for each
   language. The app warms all six voices at start, which takes about 40 s;
   wait for it.
4. **Stage check:** Settings → **Stage readiness** → **Check readiness**, then
   **Warm up voices**. Every row should be green; the panel says what each red
   row means and what still works without it.
5. **Microphone:** use a quiet spot or a headset. Speak at counter pace.
6. **Fresh state:** a new shop, not the demo shop, for scenes 1 to 4.
7. **The catalogue file** `public/demo/medical-store.csv` is on the laptop. It
   has 30 products with English names only, as a pharmacy would type them.
8. **Rehearsal check**, about 1 minute. Both must pass. Run:

   ```bash
   npx vitest run tests/e2e-workflow.test.ts
   ```

   ```bash
   npx vitest run --config vitest.live.config.ts tests/live/demo-rehearsal.livetest.ts
   ```

**Measured speed on the demo laptop (MacBook Air M5, 16 GB)**

| What | Time | Note |
|---|---|---|
| Spoken reply, Hindi | ~0.5 s to first audio | Kokoro |
| Spoken reply, English | ~0.4 s to first audio | Kokoro |
| Spoken reply, Telugu | ~0.8 s to first audio | OmniVoice, demo voice |
| Parser commands | under 5 ms | |
| AI-assisted requests | about 2 s (1.3–3 s) | Qwen3 4B with BGE-M3 search |

## Scene 1: a new shop and a catalogue it has never seen (Hindi), about 60 s

1. Onboarding: shop name "Shree Medicals", language **हिन्दी**.
2. Products → **Import from Excel or CSV** → pick `medical-store.csv`.
   - The columns map themselves.
   - The preview shows **30 new**, no errors.
   - Import.
   - Say on stage: "No setup by us. These are the shop's own names."
3. Billing. Say the lines in the table below.
4. Say on stage: "It has never seen this catalogue. Matching works from the
   shop's own names."

| Say | What happens |
|---|---|
| **"do patta dolo aur ek crocin"** | Dolo ×2 and Crocin ×1 are added. Total ₹85 is read back. |
| **"crocin nahi combiflam"** | Crocin is swapped for Combiflam. |
| **"ek vicks"** | Vicks VapoRub is added. |
| **"saridon nahi, moov"** | Moov is added. Saridon is never added, because it wasn't on the bill. |
| **"ek aur"** | Moov goes to 2. |
| **"vicks hata do"** | Vicks is removed. |
| **"teen electral"** | Electral ×3 is added. Total ₹466. |

## Scene 2: udhaar for a new customer, payment, day's summary (Hindi), about 40 s

| Say | What happens |
|---|---|
| **"Ravi ke khate mein daal do"** | "Ravi naam ka customer nahi hai. Naya customer banayein?" |
| **"haan"** | Ravi is created. The app asks to confirm ₹466 on Ravi's account (previous balance 0). |
| **"haan"** | Saved. Say on stage: "Nothing touches the books without a yes." |
| **"Ravi ka kitna baaki hai"** | "Ravi ka 466 rupaye baaki hai." |
| **"Ravi ne 100 diye"**, then **"haan"** | Balance is ₹366. |
| **"aaj kitna bika"** | ₹466 sales, 1 bill, ₹100 cash received. |

## Scene 3: the same shop in English and Telugu, about 45 s

Switch language in Settings. The same journey gives the same amounts: ₹466 on
credit, ₹100 paid, ₹366 due.

**English:**

- **"two dolo and one crocin"**
- **"not crocin, combiflam"**
- **"one more"**
- **"remove the vicks"**
- **"put it on Ravi's account"**, then **"yes"**, **"yes"**
- **"Ravi paid 100"**, then **"yes"**

**Telugu:**

- **"రెండు dolo ఒక crocin"**
- **"crocin కాదు combiflam"**
- **"ఇంకోటి"**
- **"vicks తీసేయండి"**
- **"రవి ఖాతాలో వేయండి"**, then **"అవును"**, **"అవును"**
- **"రవి 100 కట్టారు"**, then **"అవును"**

Show the credit line on screen when the Telugu voice speaks. It appears in
Settings, under the natural voice, for each demo-voice language:

> Voice: OmniVoice by k2-fsa (CC BY-NC 4.0), used for a non-commercial demo.

## Scene 4: asking by need, and the shop teaching its words, about 45 s

This scene needs the AI model. The model can only choose among products it was
shown, and it never invents a number. When several products fit, it asks
instead of guessing.

| Say | What happens |
|---|---|
| **"bukhar ki goli"** | "Saridon ₹45, Dolo 650 ₹30, Combiflam ₹40 ya Crocin ₹25? Kaun sa?" (about 2 s) |
| **"doosra, hamesha"** | Dolo is added. The app says it will remember this for the shop. |
| **"bukhar ki goli"** | Dolo straight away from the parser, with no question and no model call. |
| **"ek balm"**, then **"doosra, hamesha"** | From now on "balm" means Zandu Balm in this shop. |

Say on stage: "A second shop with the same catalogue has learned nothing.
Learning is per shop."

Other lines that passed rehearsal:

- English: **"something for fever"** asks Combiflam, Saridon or Dolo.
  **"a plaster for a small cut"** asks Crepe Bandage or Cotton Roll.
- Telugu: **"దగ్గు మందు"** (cough medicine) asks Benadryl or Strepsils.
  **"కడుపు నొప్పికి ఏదైనా"** (something for a stomach ache) asks Eno or Pudin
  Hara.

## Scene 5 (optional): the kirana demo shop

Open the welcome page (the plain link) and tap **Try Demo** → Next → Next →
Finish. This opens the sample kirana shop with its catalogue and regular
customers. (Settings → Reset demo data **empties** the shop for scene 1's
import, so don't use it here.) Use the Round 2 sentence: **"Daal 2 kilo 180,
chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140"**, which totals ₹665.

These lines also work there:

- **"kapde dhone wala powder"** → Surf Excel (1 packet, ₹120).
- **"pakode banane wala aata"** → Besan (1 kg, ₹90).
- **"ek litre fortune tel"** → Tel (1 litre, ₹140). The demo shop sells one oil,
  so it is found by "tel"; there is no separate "Fortune oil" product.

All four are checked without the AI model in `tests/demo-scene5.test.ts`.

## If something goes wrong on stage

- **A word is misheard:** say it again, or use the correction ("X nahi, Y").
  Don't cut around it. Showing the correction is part of the story.
- **The model is slow or down:** the app keeps working in basic mode. Every
  line in scenes 1 to 3 works without the model. Only scene 4 needs it.
- **A voice doesn't play:** the reply is still shown on screen. Carry on.
- **There's no microphone:** type the same sentence in the assistant box, and
  say "this is the text fallback, same parser".

## Honest numbers, if asked

Understanding benchmark, 150 sentences per split (25 per language). The table
is with the AI model; the parser alone scores about 81% on both splits.

| | dev | test |
|---|---|---|
| Correct | 87.3% | 88.0% |
| Wrong product | 0 | 0 |
| Wrong amount of money | 0 | 0 |

Per language, out of 25:

| | dev | test |
|---|---|---|
| Hindi | 24 | 25 |
| English | 25 | 25 |
| Telugu | 24 | 25 |

The fixes were written while looking at these sets, so the numbers are
optimistic. A locked set of 108 sentences, written beforehand and not yet run,
is kept for the final measurement. Details are in
`docs/ai/MODEL_EVALUATION.md`.
