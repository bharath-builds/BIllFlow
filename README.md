# BillFlow — Speak. Bill. Done.

Voice-first billing and udhaar (credit) book for Indian shops. The shopkeeper talks the way they talk to a helper, in Hindi, English, Telugu, Tamil, Marathi or Bengali, and BillFlow builds the bill, keeps the khata and answers questions about the day:

> "do kilo chawal, ek Maggi aur aadha litre doodh" → "Teen items added. Total 164 rupaye."
> "nahi, chawal teen kilo" → "Chawal 3 kilo kar diya. Total 224 rupaye."
> "Ramesh ke khate mein daal do" → "Ramesh ke khate mein 224 rupaye daalein? Pichla baaki 250, naya baaki 474 rupaye."
> "Ramesh ka kitna baaki hai", then "usne 100 diye" → "Ramesh se 100 rupaye mile? Baaki bachega 150 rupaye."

Nothing involving money is saved without a spoken or tapped "yes".

<p>
  <img src="docs/screenshots/home.png" width="200" alt="Home screen with the microphone" />
  <img src="docs/screenshots/billing.png" width="200" alt="Bill with items and payable amount" />
  <img src="docs/screenshots/confirm-udhaar.png" width="200" alt="Udhaar confirmation: previous, this bill, new balance" />
  <img src="docs/screenshots/transactions.png" width="200" alt="Daily summary" />
</p>

## Why voice

A busy counter has no free hand for typing and no time for menus. Most small-shop owners are faster and more comfortable speaking their own language than typing English. Udhaar is still kept in paper notebooks, so balances get forgotten and pages get lost. BillFlow turns what the shopkeeper already says out loud into a bill and a ledger entry.

## Quick start

Node 20.19+ (22 or 24 recommended) and Chrome.

```bash
npm install
npm run dev
```

Open http://localhost:5173, tap **Try Demo**, and speak or type. This alone is the full app: billing, udhaar, reports and storage all work in the browser, with no keys and no server.

### Everything the finale demo uses

```bash
npm run stage
```

It starts the optional local services, warms the voices and prints a ✓ or ✗ for each. Setup on a new Mac is in [SETUP.md](SETUP.md).

| Service | Port | Used for | Without it |
|---|---|---|---|
| Ollama: qwen3:4b, bge-m3 | 11434 | Sentences the parser can't read; semantic product search | The parser answers alone, or asks |
| Voice service: Kokoro, OmniVoice | 8765 | Natural voices; OmniVoice for te, ta, mr, bn | The device's own voice |
| IndicConformer | 8766 | Speech recognition with no internet (te, ta, mr, bn) | Chrome's recognition |
| whisper.cpp | 8080 | Speech recognition with no internet | Chrome's recognition |

All four listen on `127.0.0.1` only, and nothing leaves the computer except Chrome's own speech recognition, which needs internet.

## How it works

```
 mic ─▶ speech to text ─▶ parser ──understood──▶ executor ─▶ domain (billing, ledger) ─▶ storage
        (Chrome / local)   (rules, 6 languages)     │  asks before any money moves
                              │ unsure                 ▼
                              └─▶ local AI proposes ─▶ checked against the shop's own data
```

1. **Parser** (`src/voice/parser.ts`): deterministic, about 11 ms per sentence. Handles numbers in six languages and fractions (sava, dedh, dhai, aadha), units, several items in one sentence, amounts ("50 rupaye ki cheeni"), corrections ("hata do", "kar do", "nahi nahi, do"), pronouns ("usne", "అతను"), customers and payments.
2. **Executor** (`src/state/executor.ts`): turns an understood sentence into a change, keeps the conversation going (which product? what rate? whose account?), and asks before credit, payments and anything uncertain.
3. **Local AI** (`src/assistant/`): only called when the parser is unsure. It proposes an action; it never produces a number. Each proposal is checked against the shop's catalogue and customers before use, and the turn is abandoned after 10 seconds.
4. **Money engine** (`src/domain/`): integer paise, integer milli-units, an append-only ledger. Saved bills and payments are reversed by new entries, never edited or deleted.
5. **Storage** (`src/storage/`): versioned local storage on the device, with optional cloud backup (Supabase with row-level security per shop).

Each shop can teach it its own words for products, and there are separate vocabularies and demo catalogues for kirana, medical, clothing and other shops.

## Languages

Hindi and English are the most tested, then Telugu. Tamil, Marathi and Bengali handle everyday billing, credit, payments and questions, but less phrasing variety. Replies are spoken in the chosen language; the screen text is English. Mixed speech (Hinglish, Telugu with English words) works in every language.

## Tests and results

```bash
npm run check      # lint, types, unit tests, build
npm run test:e2e   # Playwright, through the real UI
npm run test:db    # live database isolation, rolled back (needs .env.local)
```

- **2,041 unit tests**, including:
  - every development benchmark sentence (508, six languages) replayed as a regression test;
  - 240 seeded property checks on the money engine;
  - money-integrity, reliability and off-script suites.
- **27 browser tests** and **8 database tests**.

Understanding benchmarks (`npm run test:live -- understanding`, results in `services/voice/bench/`), latest runs:

| Set | AI off: correct / wrong | AI on: correct / wrong |
|---|---|---|
| 300 development sentences | 253 / 0 | 266 / 0 |
| 150 fresh sentences | 108 / 0 | 113 / 0 |
| 58 multi-turn conversations | 54 / 0 | 54 / 0 |

Every sentence that isn't counted as correct either asks a question or does nothing. All sentences were written by the team and the audio is synthetic. **None of these results come from real shopkeepers.** The [real-world test protocol](docs/REAL_WORLD_TEST_PROTOCOL.md) describes the pilot that would measure that.

## Security and privacy

- No keys or secrets are in the repository or its history. Cloud backup is optional and reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from `.env.local`, which git ignores (see [.env.example](.env.example)).
- Database: every table has row-level security limited to the user's own shop, and the `test:db` suite checks this against the live database.
- Local services bind to `127.0.0.1`, and the voice service accepts only the app's own pages.
- Audio is never stored. The PIN lock stops casual access but doesn't encrypt the data.
- Reminders open WhatsApp or SMS with the text filled in; the shopkeeper presses send.

## Repository

```
src/
  voice/          parser, numbers, matcher, normaliser, speech in and out
    languages/    one file per language (hi, en, te, ta, mr, bn) + shared phrase lists
  state/          executor (commands → changes), store, voice controller, router
  domain/         billing, ledger, catalogue, inventory, learning, reports, receipts
  assistant/      local AI: prompt, proposal checks, semantic search, device settings
  cloud/          optional Supabase backup and mapping
  import/         Excel / CSV price-list import
  screens/, components/   React UI
  data/           demo shops and products for each shop type
tests/            Vitest unit tests; tests/live = benchmarks against running services
e2e/              Playwright tests
services/voice/   Python voice service: TTS server and speech benchmarks (+ bench/ results)
services/train/   LoRA training experiment for the planner (not used by the app)
supabase/         database migrations
scripts/          stage start-up, whisper, database migration
docs/             see docs/README.md
```

## Limitations

The full list is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md):

- Not yet tested with real shopkeepers or in a real noisy shop.
- Chrome's speech recognition needs internet; offline recognition needs the local engines running.
- The screen text is English only.
- No GST invoices or receipt printing.
- The OmniVoice voices are licensed for non-commercial use only. They're for the demo; a commercial build would use the Apache-2.0 voice already wired in ([licences](docs/LICENSES.md)).

## Licence

Code: MIT ([LICENSE](LICENSE)). Fonts: SIL OFL 1.1 ([licenses/fonts](licenses/fonts)). Models and voices: see [docs/LICENSES.md](docs/LICENSES.md).
