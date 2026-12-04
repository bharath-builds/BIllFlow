# 02 — Product Vision and Scope

## 1. Vision

**Run your entire shop with your voice.**

A shopkeeper behind a busy counter should be able to bill, take money in any mode, keep udhaar, receive stock, note an expense and know how the day went — by speaking in their own language, with the same result as tapping buttons, and with books they can trust.

## 2. Target users

| Persona | Context | What they need first |
|---|---|---|
| **Kirana owner** (primary) | 50–300 bills/day, 30–200 credit customers, Hindi/regional language, one Android phone, patchy internet | Fast billing, accurate udhaar, daily cash total |
| **Fruit/vegetable vendor** | Loose weights, prices change daily, mostly cash/UPI | Fractional quantities, quick rate updates |
| **Small retailer with a helper** | Owner + 1–2 staff on one counter | Staff can bill; only owner can reverse or change rates |
| **Tea stall / tiffin** | Very high frequency, tiny tickets, regulars on monthly credit | Ultra-fast repeat items, monthly khata |

Out of scope for this product line: restaurants with table/KOT workflows, pharmacies with batch/expiry compliance, multi-branch chains. (ThinkFwd's other products cover these.)

## 3. Product principles

1. **Books first, voice second.** Voice is the interface; correctness of money and stock is the product. A wrong total is worse than a slow one.
2. **One engine, three inputs.** Voice, text and taps call the same business services and produce identical records.
3. **AI proposes, the engine decides.** The assistant interprets; deterministic code validates and executes. No model output is ever written to the books unchecked.
4. **Confirm what is consequential, not everything.** Credit, repayments, reversals, rate changes and refunds are confirmed; adding items is not.
5. **Never delete history.** Corrections are new records that reverse old ones.
6. **Works offline, syncs when it can.** The counter never waits for the network.
7. **Start billing in under a minute.** Setup is optional and incremental.
8. **Honest demo.** Demo data lives in a separate, labelled demo shop — never mixed with real books.

## 4. Scope

### In scope (this redesign)

| Module | Includes |
|---|---|
| Home | Daily overview, resume draft, pending items, quick actions |
| Sales & billing | Drafts, items, discounts, cash/UPI/card/credit, partial and split payments, receipts, corrections, cancellations, returns/refunds |
| Customers & credit | Customer records, opening balances, credit ledger, repayments, advances, reminders |
| Inventory & products | Catalogue, aliases, price history, optional stock tracking, purchases-driven stock, adjustments |
| Purchases & expenses | Supplier purchases (cash/credit to supplier — P2), expense categories |
| Reports | Daily summary, date range, sales vs collections vs credit, product-wise sales, gross and net profit (with stated accuracy), outstanding ageing |
| Settings | Shop profile, language, voice, providers, staff (P1), backup/export |
| Assistant | Central conversational layer across all of the above |
| Platform | Local-first storage, sync, auth, tenant isolation, audit, observability |

### Explicitly out of scope (for now)

- GST invoicing and GSTR filing (design leaves room: tax fields on sale items — see doc 07 §Unresolved).
- Payment gateway collection (we *record* UPI payments; we do not *process* them). UPI QR display is P2.
- Supplier credit ledger (accounts payable) — P2.
- Loyalty, e-commerce, delivery, barcode hardware.
- Microservices, Kubernetes, event buses.

## 5. Success metrics

| Metric | Target for pilot |
|---|---|
| Time from install to first saved bill | < 60 s |
| Voice bill accuracy (items, qty, amount correct without correction) | ≥ 90 % on pilot recordings in Hindi |
| Financial integrity incidents (balance or total wrong after commit) | 0 |
| Data loss incidents | 0 |
| Bills/day/shop after 2 weeks | ≥ 30 |
| Share of bills created by voice | ≥ 50 % |
| Offline operation | 100 % of billing, credit, repayment and expense flows |

## 6. What "production-ready" means here

A feature is production-ready only when: it writes through the transaction engine; it is covered by unit tests on the domain and an e2e test on the UI path; it survives refresh and offline; it is reversible through a recorded correction; and it is reachable by voice, text and touch. Anything else is labelled **beta** or **demo** in the UI.

## 7. Assumptions

- Primary device: Android phone, Chrome, 2–4 GB RAM, intermittent 4G.
- One shop per owner account initially; data model supports more.
- Rupee only; Asia/Kolkata business day (configurable cut-off later).
- Most products are sold by weight/volume/piece without barcodes.
- Shopkeepers will accept a confirmation tap/"haan" for credit and payments.

## 8. Risks

| Risk | Mitigation |
|---|---|
| STT accuracy on noisy counters and code-mixed speech | Deterministic parser + uncertainty gate; pluggable premium STT; pilot recordings as test corpus |
| Shopkeepers distrust digital khata | Show previous/this/new balance on every credit action; printable/shareable ledger statements |
| Sync conflicts corrupting balances | Append-only financial records; balances derived, never synced as values (doc 10) |
| Scope creep before finale | P0/P1/P2 gating in doc 12; reliability over feature count |
| Premium provider costs | Optional; deterministic path always works without keys |
