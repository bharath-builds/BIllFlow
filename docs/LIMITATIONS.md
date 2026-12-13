# Known limitations (updated 13 Dec 2026)

Said plainly, so nothing on stage over-promises. Each item says what happens instead, and whether it touches money.

## Not tested with real people yet (HUMAN REQUIRED)

- **No real shopkeeper has used it.** Every accuracy number comes from sentences we wrote, read by synthetic voices. Real counters have noise, accents and interruptions. Protocol: `docs/REAL_WORLD_TEST_PROTOCOL.md`.
- **Real microphone in a noisy hall:** not rehearsed yet.
- **Real Android phone:** not checked since the 6–7 Dec changes.
- **Password reset email:** the code path is built and typechecked, but no one has clicked a real reset link yet.

## Understanding

| Limitation | What happens | Money risk |
|---|---|---|
| "cheeni 50" (a number after the product, no unit or "ka") is read as **50 kg**, not ₹50 | Added as 50 kg, ₹2,250, and said aloud: "Cheeni 50 kilo, 2250 rupaye." Lines **over** 50 kg/L, 100 packets or ₹20,000 are asked about first ("tel 150" → "150 litre Tel, 21000 rupaye? … Sahi hai?"); 50 itself is at the limit, so it is not. Say "50 ka cheeni" or "50 rupaye ki cheeni" for ₹50 worth | **Yes, if nobody hears the read-back before saving.** The line is visible and can be removed or corrected by voice |
| A product name the shop doesn't sell ("mirchi" alone) | "Samajh nahi aaya", nothing added | None |
| An ambiguous name ("tel" in a shop that sells three oils) | Asks which one, with prices | None |
| "aadha kilo" with no product and no earlier line | Declined, nothing changed | None |
| Tamil, Marathi, Bengali | Lower parser accuracy than hi/en/te on indirect and multi-part sentences (0 wrong). All replies, including reports, prices and insights, are now in the language itself | None: unclear lines ask or decline |
| "the brown sweetener instead of sugar", "cheeni ki jagah gud" | The product after "instead of" / before "ki jagah" is never added. If nothing else is recognised it says it didn't understand (with local AI on, the model may name jaggery) | None |
| "ek aur kurkure" for a product the shop does not stock | Asks Kurkure's rate (fixed 12 Dec; it used to add one to the last line) | None |
| A credit sale for a name that is not a customer yet, in one sentence ("give Priya 2 kg rice on credit") | "The bill is empty"; nothing changes | None. Bill first, then "Priya ke khate mein" |
| "add kurkure" (no quantity, product not stocked) | Parser does not understand; the local AI is asked if on | None. "2 kurkure" or "ek aur kurkure" asks the rate |
| Open conversation | Greetings, thanks, repeat, pause, "what did you do", last bill, and unsupported requests are handled. Anything else gets "not understood" | None |

## Voice

- **Chrome speech needs internet** and sends audio to Google. Offline, the app uses local Whisper if it is running; otherwise it says to type. The stage check shows which is available.
- **First reply after a cold start** can take seconds (models loading). Use **Settings → Stage readiness → Warm up voices** before going on stage (measured: 5.6 s for all six languages when the service was already running).
- **OmniVoice (te, ta, mr, bn voices) is non-commercial.** Demo only, credited.

## Money and records

- **The local AI may propose a spoken number** (quantity, price, discount, payment amount or a new product's price). Validation rejects any number that was not said, but does not check which field a spoken number belongs to; the executor's read-back and confirmations are the safeguard.
- **A cash or UPI bill saves on "cash" or "UPI"** without a separate "haan"; the total is read out as it saves. Credit, split, repayment, refund and reversal always ask first.
- **Split payments are two-way** (e.g. cash + udhaar). Three-way splits aren't supported.
- **Refunds hand back an advance only** (a negative balance). A refund larger than the advance is refused.
- **Two browser tabs on the same shop overwrite each other** (last save wins). Use one tab.
- **A catalogue rate is learned only when said as a rate** ("100 rupaye kilo"). A line total ("2 kilo 200") bills correctly but never changes the catalogue. This is deliberate.

## Cloud and accounts

- **Cloud migrations must be applied in order** (`npm run db:migrate`). If one is missing, backup of the newer record types fails and retries every 30 s. The books stay safe on the device, and the demo shop is never uploaded.
- **The UPI ID** in shop details is kept on the device only (not yet in the cloud schema).
- **No public deployment.** The finale demo runs on the laptop.
- **The PIN lock** stops casual access; it does not encrypt the data (the app says so).

## Not built

GST invoices · thermal printing · three-way split · customer merge · a translated interface (the screen text is English; spoken replies, reminders and key messages are localised) · bulk CSV export of bills.
