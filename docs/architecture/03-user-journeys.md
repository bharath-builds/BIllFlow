# 03 — User Journeys

All journeys are **[PROPOSED]** unless marked. Each step names what the user does, what the system does, and how voice/text/touch all reach it.

## 1. Complete journey

```mermaid
flowchart TD
  A[Open app] --> B{Shop on this device?}
  B -- No --> W[Welcome]
  W --> L[Choose language]
  L --> M{Real shop or demo?}
  M -- Demo --> D[Open separate<br/>labelled demo shop] --> H
  M -- My shop --> S[Shop setup:<br/>voice or form<br/>name only required]
  S --> P{Add products now?}
  P -- Later --> G
  P -- Yes --> PA[Speak or pick<br/>common items + rates] --> G
  G[Guided first bill<br/>with real catalogue] --> H
  B -- Yes --> R[Restore shop context:<br/>local DB, settings, draft,<br/>pending actions] --> SY[Background sync if online] --> H
  H[Home: today's overview<br/>+ resume draft + pending] --> X{What next?}
  X --> BL[Sell / bill]
  X --> CU[Customers & udhaar]
  X --> IN[Products & stock]
  X --> PE[Purchases & expenses]
  X --> RP[Reports]
  X --> ST[Settings]
  BL & CU & IN & PE & RP & ST --> AS((Assistant layer:<br/>voice · text · touch))
  AS --> H
```

## 2. First-time user

```mermaid
sequenceDiagram
  actor U as Shopkeeper
  participant App
  participant Engine as Transaction engine
  participant DB as Local DB
  U->>App: Opens app first time
  App->>U: Welcome + "Bolkar bill banao" (one screen)
  U->>App: Picks language (tap or speaks "Hindi")
  App->>U: "Apni dukaan ka naam batayein" + text field
  U->>App: "Sharma General Store"
  App->>Engine: createShop(name, lang)
  Engine->>DB: shop, owner membership, preferences, audit
  App->>U: Mic permission (optional, explain why)
  App->>U: "Kuch saamaan ke rate abhi batayenge?" [Abhi / Baad mein]
  alt Abhi
    U->>App: "Chawal 60 kilo, daal 120 kilo, doodh 30 packet"
    App->>Engine: createProduct ×3 (confirmed list)
  end
  App->>U: Guided first bill: "Boliye: chawal 2 kilo"
  U->>App: "chawal 2 kilo"
  App->>Engine: addBillItem → draft
  App->>U: "Chawal 2 kilo 120 rupaye. Cash ya UPI?"
  U->>App: "Cash"
  App->>Engine: confirmSale(cash)
  App->>U: Receipt preview → Home
```

Rules:
- **Only shop name and language are required.** Everything else is skippable and reachable later from Home's setup checklist.
- Unknown product in the first bill → the system asks the rate once and creates the product (explicitly, with user consent), not silently.
- Demo is a **separate shop record** flagged `is_demo = true`, switchable from Settings, with a persistent "Demo" badge. Real books never contain seed data.
- Existing prototype users (localStorage data present) get a one-time migration choice: "Keep this data as my shop" or "This was a demo — start fresh" (see doc 10 §Migration).

## 3. Returning user

1. App opens → local DB read (no network wait) → shop context restored: preferences, language, open draft, unconfirmed pending actions, last screen.
2. If a pending financial confirmation survived (e.g., app killed mid-credit confirm), Home shows it as a card: "Ramesh ka ₹620 udhaar confirm karna baaki hai" — [Confirm] [Discard]. Pending actions expire after 30 minutes and are never auto-executed.
3. Home shows today: sales, cash in drawer (cash sales + cash repayments − cash expenses), UPI received, new credit given, collections, outstanding, low-stock count.
4. Background sync runs; a small status dot shows synced / pending N / offline.

## 4. Daily operating loop

| Time | Typical actions | Module |
|---|---|---|
| Opening | Check yesterday's summary, record opening cash (P1), receive supplier stock | Home, Purchases |
| Through the day | Bills (cash/UPI/credit), repayments, occasional return, quick expense ("chai 40") | Sales, Customers, Expenses |
| Price changes | "Aaj se tamatar 40 kilo" | Products |
| Closing | "Aaj ka hisaab" → day summary; cash count vs expected (P1); send reminders | Reports, Customers |

## 5. Journey: assistant everywhere

The mic is available on every screen. The assistant receives a **context snapshot** (doc 08) so the same words resolve differently by screen:

| Screen | Utterance | Resolved as |
|---|---|---|
| Billing with draft | "2 aur" | Increase last item qty by 2 |
| Customer profile (Ramesh) | "500 diye" | recordRepayment(Ramesh, ₹500) → confirm |
| Products | "rate 45 kar do" (product selected) | updateProductPrice → confirm |
| Home | "Ramesh ka kitna baaki" | getOutstandingBalance(Ramesh) |
| Any | "ruko" / "cancel" | Cancel current pending action |

## 6. Failure journeys

| Situation | Experience |
|---|---|
| Mic blocked / unsupported | Text box and buttons; one-line explanation; never blocks billing |
| Offline | Everything works; sync badge shows pending count; STT falls back to on-device/browser or text |
| STT mishears | Uncertain lines highlighted; must confirm before save; "nahi, teen kilo" corrects |
| Customer not found | "Ramesh nahi mile. Naya customer banaun?" with closest matches offered |
| App killed mid-transaction | Draft and pending action restored from local DB; committed transactions are atomic so there is no half-saved bill |
| Two devices edit offline | Financial records merge (append-only); product/customer edits resolve by rule (doc 10) |
| Storage full | Hard error banner, sync-and-compact prompt; never silently stops saving |
