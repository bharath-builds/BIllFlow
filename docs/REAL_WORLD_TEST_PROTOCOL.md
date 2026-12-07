# Real-world test protocol: HUMAN REQUIRED

**Nothing in this file has been done yet.** Every accuracy number in the repo comes from sentences we wrote, read by synthetic voices. This protocol is how to get the first real numbers. It needs people, phones and shops: it cannot be automated.

Record results in a copy of the sheet at the end. Do not edit the benchmark files with real-world results; keep them separate.

## A. Before the finale (about 1 hour, the team only)

### A1. Real microphone, noisy room (HUMAN REQUIRED)

1. Laptop, Chrome, `npm run dev`; voice service, Whisper and Ollama running. Settings → **Stage readiness**: all rows green, then **Warm up voices**.
2. Play shop noise at counter level: a recording of a market or a fan near the mic, or a busy room.
3. Two speakers (not the developer), each says the 12 sentences below once in Hindi and once in their other language (English or Telugu). Say each at normal counter speed, from about an arm's length.
4. For each sentence write: what the screen heard, the verdict (correct / partial / clarify / declined / **wrong**), and seconds from the end of speaking to the first sound of the reply (the Metrics screen shows "End of speech → first audio" median and p95).

Sentences (Hindi; translate naturally for the other language, don't read word for word):

1. Daal 2 kilo 180, chawal 5 kilo 300
2. 50 rupaye ki cheeni
3. sava kilo atta
4. cheeni hata do
5. chawal 6 kilo kar do
6. dobara bolo
7. bas ho gaya → then tap **Cash**
8. Ramesh ke khate mein daal do → haan
9. Ramesh ne 200 UPI se diye → haan
10. Ramesh ka kitna baaki hai?
11. kapde dhone wala powder
12. aaj kitna bika?

**Pass:** 0 wrong money; at least 10 of 12 correct or clarify per speaker; p95 first audio under 3 s.

### A2. Real Android phone (HUMAN REQUIRED)

The mic on a phone needs HTTPS or localhost, so for the finale **demo on the laptop**. On a phone, check only the typed and manual paths: Try Demo, add a bill by buttons, udhaar, payment, refund, the reports screen. Note anything cut off or hard to tap.

### A3. Password reset (HUMAN REQUIRED, needs a real inbox)

On a build with Supabase keys: sign in → "Forgot password?" → open the email → set a new password → sign in with it. Write down whether each step worked.

## B. After the finale: 5–10 shop sessions

### Who

Owners or counter staff of kirana stores, medical stores or vegetable stalls. Mix of Hindi, Telugu and English speakers; at least two who rarely type on a phone. **Ask for consent first**; don't record faces or customers. Audio recordings only with explicit permission, deleted after transcription.

### Each session (about 30 minutes)

1. **Set up (5 min):** they enter their shop name and 10 of their own products with prices. Time it. Note every place they hesitate.
2. **Free billing (10 min):** they bill 5 of their real recent sales by voice, the way they would say them to a helper. Don't suggest phrasings. Log every sentence exactly as said, and what the app did.
3. **Same 5 sales by hand (5 min):** using the buttons. Time both.
4. **Udhaar and payment (5 min):** one regular customer's credit, then a part payment.
5. **Interview (5 min):** "What would stop you using this tomorrow?", "What did it get wrong that mattered?", "Would you trust it with udhaar?"

### What to measure

| Measure | How |
|---|---|
| Sentences understood | Verdicts per sentence, as in the benchmark (correct / partial / clarify / declined / wrong) |
| **Wrong money** | Any bill or balance that would have been wrong if saved. **Target: 0.** Investigate every one. |
| Time per bill | Voice vs buttons, from the first word to the save |
| Corrections needed | Count of "nahi, …" or edits per bill |
| Phrases we don't handle | Exact words, for the dev set (never the locked finale set) |

### Rules

- Never change a test sentence after seeing the result.
- Report the bad sessions too.
- Real sentences go into a new file (`tests/fixtures/understanding/cases.field.json`), kept apart from the dev, test, fresh and finale sets.

## Result sheet (copy per session)

| # | Said (exact) | Language | Heard as | App did | Verdict | Wrong money? | Seconds to reply |
|---|---|---|---|---|---|---|---|
| 1 | | | | | | | |
