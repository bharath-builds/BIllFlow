# BillFlow — Speak. Bill. Done.

[![CI](https://github.com/bharath-builds/BIllFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/bharath-builds/BIllFlow/actions/workflows/ci.yml)
![Tests](https://img.shields.io/badge/unit%20tests-2%2C054%20passing-1e6a51)
![Languages](https://img.shields.io/badge/languages-6-1e6a51)
[![License: MIT](https://img.shields.io/badge/license-MIT-1e6a51)](LICENSE)

**Voice-first billing and udhaar (credit) book for India's neighbourhood shops.** The shopkeeper talks the way they talk to a helper, in Hindi, English, Telugu, Tamil, Marathi or Bengali, and BillFlow builds the bill, keeps the khata and answers questions about the day.

Built for the Scaler × Wispr **"India Runs on Voice"** hackathon.

<p>
  <img src="docs/screenshots/home.png" width="200" alt="Home screen with the microphone" />
  <img src="docs/screenshots/billing.png" width="200" alt="Bill with items and payable amount" />
  <img src="docs/screenshots/confirm-udhaar.png" width="200" alt="Udhaar confirmation: previous balance, this bill, new balance" />
  <img src="docs/screenshots/transactions.png" width="200" alt="Daily summary" />
</p>

## Contents
- [What it does](#what-it-does)
- [Why voice](#why-voice)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [How the AI is kept safe](#how-the-ai-is-kept-safe)
- [Languages](#languages)
- [Tests and results](#tests-and-results)
- [Security and privacy](#security-and-privacy)
- [Repository map](#repository-map)
- [Limitations](#limitations)
- [Team](#team) · [Licence](#licence)

## What it does

One conversation on the demo shop, exactly as the app answers today:

| Shopkeeper says | BillFlow answers |
|---|---|
| "do kilo chawal, ek Maggi aur aadha litre doodh" | "Teen items added. Total 164 rupaye." |
| "nahi, chawal teen kilo" | "Chawal 3 kilo kar diya. Total 224 rupaye." |
| "Ramesh ke khate mein daal do" | "Ramesh ke khate mein 224 rupaye daalein? Pichla baaki 250, naya baaki 474 rupaye." |
| "haan" | "Ramesh ke khate mein 224 rupaye jode. Total baaki 474 rupaye." |
| "usne 100 diye" | "Ramesh se 100 rupaye mile? Baaki bachega 374 rupaye." |
| "ఎవరి బాకీ ఎక్కువ" (whose dues are highest) | "ఎక్కువ బాకీ: Ramesh 250, Sunita 120. మొత్తం బాకీ 370 రూపాయలు." |

- **Billing by voice:** many items in one sentence, fractions (sava, dedh, aadha), amounts ("50 rupaye ki cheeni"), corrections ("hata do", "nahi, teen kilo", "ek aur").
- **Udhaar and payments:** credit, split payments ("100 cash, baaki Ramesh ke khate mein"), repayments, refunds and reversals, each read back before it is saved.
- **Questions:** prices, stock, balances, top debtors, best sellers, daily and weekly sales.
- **Hands-free mode:** after the first tap, the mic reopens after each reply; "mic band karo" ends it.
- **Learns each shop:** its own names for products and its usual units.
- **Four shop profiles:** kirana, medical, clothing and other shops, each with its own vocabulary and demo catalogue.
- **Manual fallback:** everything can also be done by tapping; voice and taps share the same bill.

## Why voice

A busy counter has no free hand for typing and no time for menus. Most small-shop owners are faster and more comfortable speaking their own language than typing English, and udhaar still lives in paper notebooks where balances get forgotten. BillFlow turns what the shopkeeper already says out loud into a bill and a ledger entry.

## Quick start

Requires Node 20.19+ and Chrome.

```bash
npm install
npm run dev
```

Open http://localhost:5173, tap **Try Demo**, and speak or type. This alone is the complete app: billing, udhaar, reports and storage run in the browser with no keys and no server.

### Optional local services

```bash
npm run stage
```

Starts the local AI, natural voices and offline speech, warms them, and prints ✓ or ✗ for each. Full setup on a new Mac: [SETUP.md](SETUP.md).

| Service | Port | Used for | Without it |
|---|---|---|---|
| Ollama: Qwen3 4B, BGE-M3 | 11434 | Sentences the parser cannot read; semantic product search | The parser answers alone, or asks |
| Voice service: Kokoro, OmniVoice | 8765 | Natural voices (OmniVoice for te, ta, mr, bn) | The device's own voice |
| IndicConformer | 8766 | Offline speech recognition for te, ta, mr, bn | Chrome's recognition |
| whisper.cpp | 8080 | Offline speech recognition | Chrome's recognition |

All four listen on `127.0.0.1` only.

## How it works

```mermaid
flowchart LR
  A[Mic] --> B[Speech to text<br/>Chrome · Whisper · IndicConformer]
  B --> C[Parser<br/>6 languages, ~11 ms]
  C -- understood --> E[Executor<br/>asks before money moves]
  C -- unsure --> D[Local AI proposes<br/>Qwen3 4B, JSON only]
  D --> V[Validation<br/>offered ids, spoken numbers]
  V -- valid --> E
  V -- rejected --> C
  E --> F[Money engine<br/>integer paise, append-only ledger]
  F --> G[(Local storage<br/>optional cloud backup)]
```

| Layer | Where | What it does |
|---|---|---|
| Parser | `src/voice/parser.ts` | Deterministic rules: numbers and fractions in six languages, units, several items per sentence, amounts, corrections, pronouns ("usne", "అతను"), customers, payments |
| Executor | `src/state/executor.ts` | Turns an understood sentence into a change, keeps the conversation (which product? what rate? whose account?) and holds every open question |
| Local AI | `src/assistant/` | Called only when the parser does not understand; proposes one structured action that is validated before the executor runs it |
| Money engine | `src/domain/` | Integer paise and milli-units, append-only ledger, reversals, duplicate-bill guard |
| Storage | `src/storage/`, `src/cloud/` | Versioned local storage; optional Supabase backup with row-level security per shop |

**Built by the team:** the six-language parser, conversation and correction engine, hybrid product matching and shop vocabulary learning, AI proposal validation, money engine and ledger. **Existing models and services:** Chrome speech recognition, Whisper, IndicConformer, Qwen3 4B, BGE-M3, Kokoro and OmniVoice.

## How the AI is kept safe

The parser handles most sentences on its own; the local AI is a fallback, and the books come out the same with it on or off for everything the parser understands.

- **It sees only candidates.** A short list of products and customers retrieved from the shop's own data, under short labels.
- **It returns one JSON object.** Ollama JSON mode at temperature 0, checked against a strict schema (`ProposalSchema` in `src/assistant/assist.ts`).
- **It cannot invent.** A product or customer that was not offered rejects the whole proposal, and so does any number that was not spoken in the sentence (`validateProposal`).
- **It never moves money by itself.** At most one money step, always last; the AI never confirms a payment or saves a bill. A product it picks is marked unsure and must be confirmed before the bill can be saved.
- **Code does the maths.** Totals, balances and change are always computed by the money engine in integer paise.
- **It cannot stall the counter.** A turn falls back to the parser after 10 seconds or if the AI is unavailable.
- **Confirmation before saving.** Credit, split payments, repayments, refunds and reversals are read back and saved only after "haan". A cash or UPI bill is saved when the shopkeeper says "cash" or "UPI", and the total is read out.

## Languages

Hindi and English are the most tested, then Telugu. Tamil, Marathi and Bengali handle everyday billing, credit, payments and questions with less phrasing variety. Replies are spoken in the chosen language; the screen text is English. Mixed speech (Hinglish, Telugu with English words) works in every language.

## Tests and results

```bash
npm run check      # lint, types, unit tests, build (also run by CI)
npm run test:e2e   # Playwright, through the real UI
npm run test:db    # live database isolation in rolled-back transactions (needs .env.local)
npm run test:live -- understanding   # benchmarks against the running local services
```

- **2,054 unit tests.** They include 508 development benchmark sentences replayed as regression tests and 240 seeded property checks on the money engine, so they are not all independent evaluations.
- **27 browser tests** and **8 database tests.**

Understanding benchmarks on typed text, latest runs (raw results in [`services/voice/bench/`](services/voice/bench)):

| Set | Fully correct, AI off | Fully correct, AI on | Wrong product | Wrong money |
|---|---|---|---|---|
| 300 development sentences | 253 | 265 | 0 | 0 |
| 150 fresh sentences | 108 | 115 | 0 | 0 |
| 58 multi-turn conversations | 54 | 54 | 0 | 0 |
| 285-case evaluation set (inspected) | 250 | 251 | 0 | 0 |

Every case not counted as fully correct asks a question or does nothing; a question is not a completed transaction. The sentences were written by the team, the 285-case set was inspected during development, and any audio was synthetic. **These are not real-world speech accuracy results.** The [real-world test protocol](docs/REAL_WORLD_TEST_PROTOCOL.md) describes the pilot that would measure that. Method and scoring: [docs/BENCHMARK_RESULTS.md](docs/BENCHMARK_RESULTS.md).

## Security and privacy

- No keys or secrets in the repository or its history. Optional cloud settings come from `.env.local`, which git ignores ([.env.example](.env.example)).
- Data is stored on the device first. Cloud backup starts only after the shopkeeper signs in, with row-level security limited to their own shop.
- Audio is not stored. Chrome's own speech recognition uses the browser vendor's service and needs internet; the local engines keep speech on the computer.
- The PIN lock stops casual access but does not encrypt the data.
- Reminders open WhatsApp or SMS with the text filled in; the shopkeeper presses send.

Details and how to report a problem: [SECURITY.md](SECURITY.md).

## Repository map

```
src/
  voice/           parser, numbers, matcher, normaliser, speech in and out
    languages/     one lexicon per language (hi, en, te, ta, mr, bn) and shared phrase lists
  state/           executor (commands → changes), store, voice controller, router
  domain/          billing, ledger, catalogue, inventory, learning, reports, receipts
  assistant/       local AI: prompt, proposal validation, semantic search, device settings
  storage/         versioned local storage
  cloud/           optional Supabase backup and mapping
  import/          Excel / CSV price-list import
  screens/         React screens
  components/      shared React components
  data/            demo shops and catalogues for each shop type
  types/, utils/   shared types, money and time helpers
tests/             Vitest unit tests; tests/live holds benchmarks against running services
e2e/               Playwright browser tests
services/voice/    Python voice service (TTS and offline STT) and benchmark results in bench/
services/train/    LoRA training experiment for the planner (not used by the app)
supabase/          database migrations
scripts/           stage start-up, whisper, database migration
docs/              documentation index: docs/README.md
```

## Limitations

The full list is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md). The main ones:

- Not yet tested with real shopkeepers or in a real noisy shop.
- Chrome's speech recognition needs internet; offline recognition needs the local engines, which run on a laptop, not a low-end phone.
- The AI may propose a quantity, price, discount or payment amount that was spoken in the sentence. Validation checks that the number was spoken, not which field it belongs to; the executor's confirmations are the safeguard.
- Screen text is English only. No GST invoices or receipt printing yet.
- The OmniVoice voices are licensed for non-commercial use; a commercial build would use the Apache-2.0 voice already wired in ([licences](docs/LICENSES.md)).

## Team

- **G. Bharath** — AI and full-stack engineering
- **M. Loknath** — backend and systems engineering
- **J. Yaswanth** — product design and quality engineering

## Licence

Code: MIT ([LICENSE](LICENSE)). Fonts: SIL OFL 1.1 ([licenses/fonts](licenses/fonts)). Models and voices: [docs/LICENSES.md](docs/LICENSES.md). Contributions: [CONTRIBUTING.md](CONTRIBUTING.md).
