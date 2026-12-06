# BillFlow — Speak. Bill. Done.

**Voice-first billing and udhaar (credit) ledger for Indian shopkeepers.**
Say *“Daal 2 kilo 180, chawal 5 kilo 300”* and the bill builds itself, reads the total back, and puts it on a customer’s khata when you say *“Ramesh ke khate mein daal do.”*

> **No API keys. No accounts. No `.env`. No backend.** One command starts it.

```bash
git clone <repository-url>
cd BIllFlow
docker compose up --build
```

Then open **http://localhost:3000** and tap **Try Demo**.

<p>
  <img src="docs/screenshots/home.png" width="200" alt="Home screen with the large microphone" />
  <img src="docs/screenshots/billing.png" width="200" alt="Billing screen with items and payable amount" />
  <img src="docs/screenshots/confirm-udhaar.png" width="200" alt="Udhaar confirmation showing previous, current and new balance" />
  <img src="docs/screenshots/transactions.png" width="200" alt="Daily summary separating revenue, collections and outstanding" />
</p>

---

## The problem

A kirana owner adds up items on a calculator or in their head, writes udhaar in a paper notebook, and has to remember who owes what. Addition mistakes, forgotten balances and lost pages quietly cost money every week. Billing apps assume you can type in English with a free hand — a busy counter allows neither.

**Target users:** owners of kirana stores, vegetable and fruit vendors, tea stalls, tailors and other small retailers who sell dozens of times a day, give credit to regulars, and are more comfortable *speaking* Hindi, Telugu, Tamil, Marathi or Bengali than typing.

## What it does

| | |
|---|---|
| **Voice billing** | Several items in one sentence. Trailing prices are line totals (`daal 2 kilo 180` → ₹90/kg); explicit rates work too (`90 per kilo`, `90 rupaye kilo`, `₹90/kg`, `kilo ka 90`). |
| **Voice corrections** | `Cheeni hata do` (remove), `Chawal 6 kilo kar do` (quantity, keeps the rate), `Daal ka rate 100 kar do`, `Das rupaye kam karo` / `10 percent discount`, `discount hatao`, `naya bill`, `undo`. The new total is read back after every change. |
| **Digital udhaar** | `Ramesh ke khate mein daal do` shows previous balance, this bill and the new balance, and saves only after you confirm. Balances are always derived from ledger entries. |
| **Repayments** | `Ramesh ne 200 diye` → confirm → balance updated. Overpayments and same-amount repeats within two minutes are flagged; repayments count as cash received, never as sales. |
| **Product memory** | 12 seeded products with remembered rates. `Daal 2 kilo` uses the last confirmed rate; unknown rates trigger “Daal ka rate kya hai?”. Rates are learned only from saved bills, never from doubtful recognition. |
| **Daily summary** | `Aaj kitna bika?` — sales, bill count, cash vs credit sales, repayments, total cash received, total outstanding, and a 7-day chart, all computed from stored records in Asia/Kolkata time. |
| **Reminders** | `Ramesh ko yaad dilao` drafts a polite message in the shop’s language. Edit it, then open WhatsApp or SMS (pre-filled deep links) or copy. Nothing is ever sent automatically. |
| **Manual mode** | Everything works without voice: product search, quantity steppers, rate edits, discount, Cash / Add to Udhaar, customer profiles, payments, reversals. Voice and manual edits share one state. |
| **Safe by design** | Unknown commands never change records. Low-confidence or fuzzy matches are highlighted and must be confirmed before saving. Committed bills/payments are reversed with auditable entries, never deleted. |
| **Assistant voice** | Picks the most natural installed voice for the language (Google, Microsoft “Natural”, Apple “Enhanced” ranked first), with a voice picker, speed control and preview in Settings. Hindi replies are displayed in Hinglish but spoken from Devanagari so Hindi voices pronounce them naturally. “Hear again” replays any reply; say **“help” / “madad”** in any language for what you can say. |
| **Guided demo** | A 9-step walkthrough of clickable commands that run through the *real* parser (clearly labelled as text simulation). |

## Languages

Default is Hindi. Every language’s vocabulary is active at once (people code-mix), and replies use the language chosen in Settings.

| Language | Recognition locale | Tested in unit tests |
|---|---|---|
| Hindi (Devanagari + Hinglish) | `hi-IN` | Full journey, numbers (`do sau pachaas`, `saadhe teen`, `dedh`, `aadha`), all intents |
| Telugu | `te-IN` | Items, remove, balance, payment, credit, summary, reminder |
| Tamil | `ta-IN` | Items, remove, balance, payment |
| Marathi | `mr-IN` | Items, balance, payment, summary |
| Bengali | `bn-IN` | Items, remove, balance (incl. `রমেশের` suffix), payment |
| English (India) | `en-IN` | Items, remove, balance, payment, summary, `two hundred fifty` |

Hindi and English are the most thoroughly covered. Telugu, Tamil, Marathi and Bengali support the phrasings listed in [`src/voice/languages/`](src/voice/languages) and in the tests; other phrasings may not be understood, and the non-Hindi response wording should be reviewed by native speakers before a pilot. This is a deterministic parser, **not** open-ended language understanding.

### Supported voice commands (Hindi examples)

| Intent | Say |
|---|---|
| Add items | `Daal 2 kilo 180, chawal 5 kilo 300` · `aadha kilo cheeni` · `Daal 2 kilo` (remembered rate) |
| Per-unit rate | `Daal 2 kilo 90 per kilo` · `90 rupaye kilo` |
| Remove | `Cheeni hata do` |
| Change quantity / rate | `Chawal 6 kilo kar do` · `Daal ka rate 100 kar do` |
| Discount | `Das rupaye kam karo` · `10 percent discount` · `discount hatao` |
| Clear / undo | `naya bill` · `undo` / `wapas lo` |
| Save | `cash` · `Ramesh ke khate mein daal do` |
| Customers | `naya customer Suresh 98765 01234` |
| Balance / payment | `Ramesh ka kitna baaki hai?` · `Ramesh ne 200 diye` |
| Reports / reminders | `Aaj kitna bika?` · `Ramesh ko yaad dilao` |
| Answers | `haan` / `theek hai` · `nahi` · `pehla` / `doosra` · `per kilo` / `total` |

## Demo walkthrough (no microphone needed)

1. Open http://localhost:3000 → **Try Demo**.
2. In **Guided demo**, tap the steps in order (or type them via **Type a command**):
   `Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140` → **₹665**
   `Cheeni hata do` → **₹620** · `Chawal 6 kilo kar do` → **₹680** · `Das rupaye kam karo` → **₹670**
   `Ramesh ke khate mein daal do` → confirm → Ramesh **₹920**
   `Ramesh ka kitna baaki hai?` → *“Ramesh ka 920 rupaye baaki hai.”*
   `Ramesh ne 200 diye` → confirm → **₹720**
   `Ramesh ko yaad dilao` → editable reminder with WhatsApp/SMS/copy
   `Aaj kitna bika?` → sales **₹670**, cash received **₹200**
3. Refresh the page — everything is still there. **Settings → Reset demo data** restores the sample shop (asks first).

To try real voice, use Chrome or Edge on http://localhost:3000, allow the microphone, and tap the big button.

## Architecture

```
 Microphone ─▶ voice/recognition.ts ─┐                      ┌─▶ voice/synthesis.ts (spoken reply)
 Keyboard / demo chips ──────────────┼─▶ voice/parser.ts ─▶ state/executor.ts ─▶ domain/* (billing, ledger, reports)
 Buttons (manual) ───────────────────┘   (pure, deterministic)  (conversation +          │
                                                                  confirmations)          ▼
                                                                        storage/persistence.ts (versioned localStorage)
```

- **`src/voice/`** — `normalizer` (Unicode NFC, Indic digits → ASCII, `2kg`/`₹180` splitting, punctuation), `numbers` (spoken numbers in six languages, compound folding: `do hazaar paanch sau` = 2500), `matcher` (Indic → Latin transliteration + phonetic keys + Levenshtein, so `चावल` ≈ `chawal` ≈ `chaawal`), `parser` (intents, multi-item segmentation, price-kind detection, customer resolution), `languages/*` (one config file per language: number words, units, keywords, reply templates, reminder text), `recognition`/`synthesis` (Web Speech API wrappers).
- **`src/domain/`** — framework-free financial logic. Money is integer **paise**, quantities integer **milli-units**, rounding is half-up and deterministic. No AI does arithmetic.
- **`src/state/executor.ts`** — applies a parsed command to app data; owns follow-up questions (`need_rate`, `choose_product`, `price_kind`) and confirmations (`confirm_credit`, `confirm_payment`, `create_customer`, `confirm_uncertain`, `confirm_reverse`). Pure function: `(data, context, command) → (data, context, result)`.
- **`src/storage/`** — versioned schema with validation, migrations hook, de-duplication on load, and backup-then-reseed if stored data is corrupted. Bills and their ledger entries are written in one `setItem`, so they persist atomically.
- **UI** — React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide icons. Hash routing so any static server works.

### Design system

Warm and editorial rather than “SaaS dashboard”: **Instrument Serif** (regular weight) for the brand, greetings and titles; **DM Sans** for everything functional, with **tabular numerals on every amount**; **Noto Sans Devanagari / Telugu / Tamil / Bengali** for Indic text. Ivory background, charcoal type, muted emerald for primary actions, amber for credit and warnings. 17px base size, ≥48px touch targets, visible focus rings, AA contrast, `prefers-reduced-motion` respected. All fonts are self-hosted (bundled by Vite from Fontsource packages) — see [`licenses/fonts/`](licenses/fonts).

## Local development

Requires Node 20.19+ (22 or 24 recommended).

```bash
npm install
npm run dev          # http://localhost:5173
```

## Importing a product list

A new shop can bring its price list from Excel (.xlsx, .xls) or CSV, during setup or from **Products → Import**. Any column order works: headings in English and Indian languages are recognised, and you can change each column's match. Before anything is saved, every row is checked and counted (new, update, skipped, problem, empty) with the reason for each problem; products you already have can be kept, updated or added as separate products. Opening stock is recorded as stock movements and prices as price history, so both can be traced. A template is offered on the Import screen. Limits: 5 MB and 10,000 rows per file.

Products get everyday regional names automatically (for rice: chawal, biyyam, arisi …). When a name fits more than one product, the assistant asks which one, with your prices.

## Accounts and cloud backup (optional)

BillFlow runs fully without any keys. To enable accounts, shop isolation and cloud backup with a free Supabase project, create `.env.local`:

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>
SUPABASE_DB_PASSWORD=<database password>   # used only by the migration and test scripts
```

Then apply the schema and run the live isolation checks (they roll back and leave no data):

```bash
npm run db:migrate
npm run test:db
```

`.env.local` is ignored by git and Docker, so the Docker image stays key-free.

## Testing

```bash
npm run lint
npm run typecheck
npm test                         # Vitest unit tests
npx playwright install chromium  # once
npm run test:e2e                 # builds, serves on :4173, runs Playwright
E2E_BASE_URL=http://localhost:3000 npm run test:e2e   # against the Docker container
```

Unit tests cover multi-item parsing, number/unit normalisation, alias and fuzzy matching, quantity/rate updates, discounts, price ambiguity, credit bills, balances, repayments, overpayment, duplicate prevention, reversals, daily totals in IST, invalid inputs, persistence/corruption recovery, unknown commands and all six languages. The primary acceptance test asserts the exact brief values (₹665 → ₹620 → ₹680 → ₹670; Ramesh ₹920 → ₹720; sales ₹670; cash ₹200) at the engine level, and the Playwright suite asserts them again through the UI.

## Browser compatibility

| | Voice input | Spoken replies | Typing / manual |
|---|---|---|---|
| Chrome / Edge (Android, desktop) | ✅ (usually needs internet — the browser sends audio to its speech service) | ✅ if a voice for the language is installed | ✅ |
| Safari (iOS / macOS) | Partial, depends on OS version and language | ✅ | ✅ |
| Firefox | ❌ (no SpeechRecognition) | ✅ | ✅ |

Microphone access requires a **secure context**: `http://localhost` works; any other host needs **HTTPS**. When voice is unavailable, blocked or offline, BillFlow says so plainly and the typed and manual paths keep working. Settings shows what this device supports.

## External dependencies

Runtime: React, React DOM, lucide-react, and Fontsource font packages (bundled at build time). Speech uses the browser’s built-in Web Speech API — no third-party service is called by BillFlow itself. Docker images: `node:24.22.3-alpine3.24` (build only) and `nginx:1.29.8-alpine3.23` (serve).

## Privacy

- All records live in the browser’s localStorage on the device. No server, no account, no analytics.
- BillFlow never records or stores audio. The microphone opens only after a tap, for one utterance.
- In Chrome, speech recognition is processed by the browser vendor’s speech service; that is outside BillFlow’s control and is disclosed in Settings.
- Reminders open WhatsApp/SMS with a pre-filled message; the shopkeeper decides whether to send. Opening the app does not mean a message was delivered.
- Seeded customers and phone numbers are fictional demo data.

## Prototype limitations

- Recognition accuracy depends on the browser, network, accent and shop noise; it has **not** been measured in real shops.
- The parser understands the documented patterns, not arbitrary sentences. Quantity-first multi-item phrases without separators (`2 kilo daal 3 kilo chawal`) may need commas or “aur”.
- Data is per-device; clearing browser data erases it (use **Export JSON**). No sync, backup or multi-user support.
- No GST invoices, inventory, or printing.
- UI chrome is in English; spoken replies, greetings and reminders are localised.

## Roadmap (not implemented)

On-device/offline speech recognition · encrypted cloud backup and multi-device sync · inventory and low-stock alerts · GST-ready invoices and thermal printing · UPI payment reconciliation · more languages (Kannada, Gujarati, Punjabi, Malayalam, Odia) · accuracy studies with real shopkeepers.

## Project structure

```
src/
  voice/        normaliser, numbers, matcher, parser, recognition, synthesis, languages/{hi,te,ta,mr,bn,en}.ts
  domain/       billing, ledger, catalog, reports, reminders
  state/        executor, store, voiceController, router
  storage/      persistence
  screens/      Onboarding, Home, Billing, Customers, Transactions, Settings
  components/   MicButton, AssistantSheet, PendingPanel, ReminderSheet, Nav, …
  data/         seed products/customers, examples, demo steps
tests/          Vitest unit tests
e2e/            Playwright end-to-end tests
docs/           PITCH_DECK.md, DEMO_SCRIPT.md, screenshots/
licenses/fonts/ OFL licences for every bundled font
```

## Licence

Code: MIT ([LICENSE](LICENSE)). Fonts: SIL Open Font License 1.1 ([licenses/fonts](licenses/fonts)).
