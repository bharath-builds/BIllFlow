# BillFlow — Pitch Deck (8 slides)

Text-first content for the PDF deck. Every slide carries its message in real text. Implemented features and future plans are kept separate; no market research, revenue, adoption or accuracy figures are claimed beyond what is stated as an estimate.

---

## Slide 1 — BillFlow

**Speak. Bill. Done.**

A voice-first billing app and udhaar ledger for India’s small shopkeepers.
Say the items, hear the total, put it on the customer’s khata — in Hindi, Telugu, Tamil, Marathi, Bengali or English.

---

## Slide 2 — The problem

- **Manual billing:** totals are added on a calculator or in the head, at every sale, dozens of times a day.
- **Forgotten credit:** udhaar lives in a paper notebook — pages get lost, entries get skipped at rush hour.
- **Calculation errors:** small mistakes in addition and balances quietly cost money every week.
- **Typing barrier:** existing apps expect English typing with a free hand. Shopkeepers are weighing, packing and handing change.

---

## Slide 3 — The solution

- **Voice-first billing:** “Daal 2 kilo 180, chawal 5 kilo 300” → a full bill in one sentence, total read aloud.
- **Corrections by voice:** “Cheeni hata do”, “Chawal 6 kilo kar do”, “Das rupaye kam karo”.
- **Digital udhaar:** “Ramesh ke khate mein daal do” → confirm → saved with a ledger entry. “Ramesh ka kitna baaki hai?” → instant answer.
- **Spoken confirmations:** every total, balance and payment is read back before money moves.
- **Product memory:** the shop’s usual rates are remembered, so “Daal 2 kilo” is enough.

---

## Slide 4 — Target market

- **Broad potential market:** India has an estimated ~60 million small retail and micro businesses (kirana stores, vendors, tea stalls, tailors). *This figure is a commonly cited estimate and needs verification against current government/industry data.*
- **Initial target segment:** owner-operated kirana and grocery stores in Hindi- and Telugu-speaking towns that already extend credit to regular customers and use a smartphone for UPI/WhatsApp.
- **Why them first:** high billing frequency, real udhaar pain, and the languages our parser covers most thoroughly today.

---

## Slide 5 — Working prototype (implemented today)

- Multi-item voice billing with line-total vs per-unit-rate detection and clarifying questions when ambiguous.
- Voice and manual corrections on one shared bill; undo for draft changes; auditable reversals for saved bills/payments.
- Udhaar ledger: confirmations showing previous/current/new balance; repayments with overpayment and duplicate protection.
- Daily summary (sales, cash vs credit, repayments, cash received, outstanding) and 7-day chart from stored records, in IST.
- Editable WhatsApp/SMS reminders (deep links, never auto-sent).
- Six languages in a deterministic parser; 150+ unit tests and 8 end-to-end tests; runs with `docker compose up --build`, no keys.

---

## Slide 6 — Technology and dependencies

- **Speech in:** browser Web Speech API (SpeechRecognition). **Speech out:** browser SpeechSynthesis.
- **Understanding:** our own deterministic multilingual parser — number words, units, fuzzy product/customer matching, transliteration across scripts. No LLM; no AI arithmetic.
- **Money:** integer paise, deterministic rounding, balances derived from ledger entries.
- **Storage:** versioned local storage on the device. **Delivery:** static bundle served by nginx in Docker.
- **If voice services become unavailable, unsupported or expensive:** the full product still works through typed commands and manual billing (same parser, same state). Recognition sits behind a small interface (`voice/recognition.ts`), so it can be swapped for an on-device engine or a paid provider without touching billing, ledger or UI.

---

## Slide 7 — Launch strategy

1. **Pilot with 10–20 local kirana shops** — install on the owner’s phone, sit at the counter, observe real use.
2. **Gather feedback** on misheard words, missing phrasings and confusing screens; measure (for the first time) recognition accuracy and time per bill.
3. **Improve regional-language accuracy** from pilot transcripts, with native-speaker review of every language pack.
4. **Partner with local retailer associations** and wholesalers who already meet shopkeepers weekly.
5. **Expand through referrals** — shopkeepers trust other shopkeepers.

---

## Slide 8 — Vision and roadmap (future — not yet built)

- Offline, on-device speech recognition for noisy shops with poor network.
- Encrypted cloud backup and multi-device sync (owner + helper).
- Inventory and low-stock alerts built on the same voice commands.
- More regional languages: Kannada, Gujarati, Punjabi, Malayalam, Odia.

**Vision:** any shopkeeper who can speak can keep accurate accounts — no typing, no English, no notebook.
