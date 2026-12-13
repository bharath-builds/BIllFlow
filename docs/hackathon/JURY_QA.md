# Jury Q&A: short, true answers

For the finale. Each answer points at evidence in the repo. If a question goes beyond what we've measured, say so.

**Is this a real product or a mock-up?**
Real. Bills, udhaar, payments, refunds and reports are stored and recalculated from an append-only ledger. 2,029 unit tests, 27 browser tests and 8 live database isolation tests (12 Dec evening). The unit tests include 508 benchmark sentences replayed as regression tests (never a wrong product or wrong money) and 240 seeded property checks on the money engine (`tests/benchmark-corpus.test.ts`, `tests/money-properties.test.ts`). Nothing on screen is faked; the guided demo chips are labelled "text simulation".

**How accurate is it?**
On 300 sentences we wrote in six languages, the parser alone gets 80.7% exactly right and **0 wrong**; the rest it asks about or declines. With the local AI it was 86.7–88% (5–6 Dec). On a held-out set, 68% right, 1 wrong product, 0 wrong money. **These are not real-shop numbers**: no shopkeeper has tested it yet (`docs/BENCHMARK_RESULTS.md`).

**Can the AI make a mistake with money?**
The AI never does arithmetic and never saves anything. It proposes; deterministic code computes integer paise and checks. Udhaar, payments, refunds and reversals all need a spoken or tapped "yes". Large or unusual lines are read back and asked about. Tests: `tests/assistant.test.ts`, `tests/finale-fixes.test.ts`.

**What if the shopkeeper says "₹50 ka cheeni"?**
₹50 worth at the shop's rate: 1.111 kg at ₹45/kg. It never changes the catalogue price. A rate is only learned when said as a rate ("100 rupaye kilo"), after the save, and the app says so out loud.

**What does it cost to run?**
₹0 for the demo: open-source models on the laptop, data on the device, optional free-tier backup. The core billing runs on the shop's own phone, so it doesn't need a server per shop. We have **not** load-tested a shared AI/voice server, so we don't quote a per-shop server cost (`docs/COST_AND_SCALE.md`).

**Does it work offline?**
Billing, udhaar and reports: yes, tested with the network off. Voice offline: only with the local Whisper engine running; otherwise the app says to type. Chrome's own speech needs internet.

**Which languages?**
Hindi, English and Telugu are the strongest. Tamil, Marathi and Bengali work for common phrasings with lower accuracy, and their replies are partly English. Hinglish code-mixing works (36/36 in the benchmark).

**Why not just use Khatabook or Vyapar?**
Their public docs show no voice billing. Voice billing apps do exist (e.g. Dukaan AI, Pilloo AI), so **we don't claim to be first**. What we show: spoken corrections, a spoken "haan" before any udhaar, deterministic money, local AI with no per-use cost, Telugu and Tamil voices, and vocabulary each shop teaches.

**Can it answer questions about the shop?**
Yes, from the books, without changing anything: the rate of a product ("doodh kitne ka hai"), who owes the most, the best sellers over 30 days, stock and low stock for tracked products, and today's/this week's sales. The saved rate can be changed by voice ("chawal ka rate 70 kar do"), and it asks first. Tests: `tests/off-script.test.ts`.

**What happens when it doesn't understand?**
It says so and changes nothing, or asks a specific question ("which oil?", "how many packets?"). Unsupported requests ("Ramesh ko 500 bhej do", "gaana sunao") get a plain "I can't do that here".

**Is customer data safe?**
On the device by default. With cloud backup, every row is limited to its own shop by Postgres row-level security, checked by 8 live tests that try to cross shops. The AI services listen only on the laptop (127.0.0.1). The PIN lock is honest: it stops casual access but doesn't encrypt.

**Licences?**
All open. One exception: the OmniVoice voice weights (Telugu, Tamil, Marathi, Bengali in the demo) are non-commercial. They are credited and demo-only, and the Apache-2.0 replacement is already wired in (`docs/LICENSES.md`).

**What's not done?**
Real shopkeeper testing, a public deployment, GST invoices, printing, a translated interface, three-way splits (`docs/LIMITATIONS.md`).

**What would you do next?**
Five to ten real shop sessions with the protocol in `docs/REAL_WORLD_TEST_PROTOCOL.md`; fix what they show; then a phone-first deployment of the basic mode.
