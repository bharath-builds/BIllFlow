# BillFlow — Demo Video Script (≈ 2:50)

> **Round 2 video script, kept for the record.** For the Round 3 finale use [`docs/hackathon/FINALE_DEMO.md`](FINALE_DEMO.md), with the pre-stage check in **Settings → Stage readiness**. The lines below still work today; since then: the app also runs with `npm run dev` on http://localhost:5173, "bas" / "ho gaya" now read the total back and ask Cash / UPI before saving, and a local AI and natural voices are optional additions (the claim "no API keys" still holds).

Record on Chrome at `http://localhost:3000` (from `docker compose up --build`), phone-width window or a real Android phone, speaker on. Before recording: open the welcome page and tap **Try Demo** (a fresh sample shop; Settings → Reset demo data now empties the shop instead), language **Hindi**, Spoken replies **on**.

**Honesty rules for the recording:** use the real microphone where it works. If a phrase is misheard, show the correction flow or re-say it — do not cut in a fake result. If you switch to typed or demo-chip input, say so on camera (“this is the text fallback”).

| Time | On screen | Voiceover / what you say to the app |
|---|---|---|
| **0:00–0:20** | Title card, then a kirana counter photo or the onboarding screen | “Small shopkeepers in India still add bills on a calculator and keep udhaar in a paper notebook. Typing in English with busy hands doesn’t work at a counter. BillFlow lets them just speak.” |
| **0:20–0:35** | Onboarding: shop name, tap **हिन्दी**, show Telugu/Tamil/Marathi/Bengali/English, enable mic, **Try Demo** | “Six languages, Hindi by default. No account, no setup — tap Try Demo.” |
| **0:35–1:05** | Home → tap the big mic | Say: **“Daal 2 kilo 180, chawal 5 kilo 300, cheeni 1 kilo 45, tel 1 litre 140.”** Show live transcript, the four items, **₹665**, and the spoken “Chaar items added. Total 665 rupaye.” Point out: “The trailing price is the line total, so daal is ₹90 a kilo.” |
| **1:05–1:30** | Billing screen | Say **“Cheeni hata do”** → ₹620. **“Chawal 6 kilo kar do”** → ₹680 (rate kept at ₹60). **“Das rupaye kam karo”** → ₹670. Each total is read back. |
| **1:30–1:55** | Udhaar confirmation panel | Say **“Ramesh ke khate mein daal do.”** Show Previous ₹250 · Current bill ₹670 · New ₹920. Say **“Haan.”** App: “Ramesh ke khate mein 670 rupaye jode. Total baaki 920 rupaye.” “Nothing is saved until the shopkeeper confirms.” |
| **1:55–2:15** | Customer profile | Say **“Ramesh ka kitna baaki hai?”** → “920 rupaye baaki hai.” Say **“Ramesh ne 200 diye”** → confirmation → **“Haan”** → ₹720. |
| **2:15–2:30** | Reminder sheet, then Transactions | Say **“Ramesh ko yaad dilao”** → editable Hindi message, WhatsApp / SMS / Copy (“it opens WhatsApp — the shopkeeper presses send”). Say **“Aaj kitna bika?”** → sales ₹670, cash received ₹200, outstanding separate. |
| **2:30–2:45** | Assistant sheet text box; Settings capability panel | “No microphone, or no network? Type the same command — this is the text fallback, using the same parser.” Type **“Imran ka kitna baaki hai?”**. “No API keys: speech uses the browser, understanding is our own deterministic parser, and records stay on the phone.” |
| **2:45–2:50** | Wordmark | “BillFlow — Speak. Bill. Done.” |

### Backup plan if live recognition fails
Use the **Guided demo** chips on the home screen; they run the exact same commands through the real parser and are labelled “text simulation”. State this in the voiceover.
