# Round 1 manual tests (do these tonight, 12 Dec)

The automated side is done: 1,114 unit tests, 27 browser tests, and benchmarks across 508 sentences with **0 wrong and 0 wrong money**, with the local AI both off and on. Software can't prove three things: **your microphone, your speakers, and a stranger's voice.** Those three decide the live-reliability score (20%), so they're what you test by hand.

**Rule for every test:** each sentence must end in one of three ways:
- ✅ **right**: it did what was meant;
- 🟡 **asked**: it asked a question, or said "didn't understand" and changed nothing;
- ❌ **wrong**: it changed the bill or the books the wrong way.

One ❌ that involves money is a stop-everything bug: write down the exact sentence and send it to me. 🟡 is acceptable. Judges see a safe app.

---

## 0. Setup (10 min)

1. In a terminal: `npm run stage`. It starts Ollama, both voice services and the app, warms the Hindi, English and **Telugu OmniVoice** voices and loads the local AI. Wait until the status shows four ✓. If Telugu speaks in the Mac's own voice ("Geetha"), the voice service isn't running: run `npm run stage` again.
2. Open BillFlow → **Try Demo** → Kirana.
3. **Settings → Stage check → Stage readiness**: everything green. Press **Warm up voices**.
4. **Voices (set automatically on every Try Demo and every time the app opens):** Hindi = Google हिन्दी (Chrome's own voice), English = the browser's English voice, Telugu/Tamil/Marathi/Bengali = OmniVoice. **Listening** is the same for all six: Chrome's recognition, as for Hindi.
5. Put a phone next to the laptop playing **market or crowd noise** (search "Indian market ambience") at normal talking volume. Every test below runs with this noise on.

---

## 1. Microphone decision (15 min)

Say the same 10 Hindi sentences from section 2 twice: once into the **laptop mic** from 40 cm, once into the **headset mic**.

| Mic | ✅ | 🟡 | ❌ |
|---|---|---|---|
| Laptop | | | |
| Headset | | | |

**Use whichever wins on Sunday.** If they're close, use the headset: a mentor's voice will be farther from the laptop than yours.

---

## 2. Every language, real voice (40 min)

Press the mic, say the line, check the screen. Do the Hindi list in full. Mentors will mostly speak Hindi. Start each language from a fresh demo shop (Settings → Reset demo data), and switch the language first.

### Hindi (do all 20)

| # | Say | Expected |
|---|---|---|
| 1 | bhaiya do kilo chawal aur ek kilo daal dena | Chawal 2 kg + Daal 1 kg, total ₹210 |
| 2 | ek packet maggi bhi | Maggi added, ₹14 |
| 3 | kitna hua | Says the total, changes nothing |
| 4 | bill dikhao | Reads every line, then the total |
| 5 | daal hata do | Daal removed |
| 6 | chawal teen kilo kar do | Chawal → 3 kg |
| 7 | teen nahi do | Chawal → 2 kg |
| 8 | ek kilo cheeni aur | Adds sugar, then "ek kilo cheeni aur" again adds 1 more kg |
| 9 | cheeni ka rate kya hai | Says ₹45/kg, **bill unchanged** |
| 10 | paanch sau ka note diya | "… ₹X wapas dijiye. Cash bill save karein?" → say **haan** → saved |
| 11 | mujhe do kilo aata chahiye | Atta 2 kg |
| 12 | ek dozen ande | Anda 12, not onion |
| 13 | Ramesh ke khate mein likh do | Asks to confirm with old and new balance → **haan** |
| 14 | Ramesh ka kitna baaki hai | Balance |
| 15 | Ramesh ne 100 rupaye diye | Asks first → **haan** → balance down by 100 |
| 15b | रमेश को कितना देना है → then उसने मेरे को 100 दिया | Ramesh's balance, then "Ramesh se 100 rupaye mile?" (never "naya customer") |
| 16 | sabse zyada udhaar kiska hai · also try "kiska baaki zyada hai" | Top 3 debtors (names first), then the total |
| 17 | kaunsa saaman sabse zyada bikta hai | Best sellers |
| 18 | is hafte ki bikri | Last 7 days' sales |
| 19 | cheeni ka rate 50 kar do | "45 se 50 kar doon?" card → **haan** |
| 20 | pichla bill cancel karo | Asks first → **haan** → bill cancelled |

### English (10)

| Say | Expected |
|---|---|
| two kg rice and one litre oil | 2 lines |
| add half a kilo of dal | Dal 0.5 kg, ₹45 (not "50 paise a kilo") |
| sugar worth 50 rupees | ₹50 of sugar |
| how much is that | Total, nothing added |
| remove oil | Removed |
| what's the price of milk | ₹60/litre, bill unchanged |
| who owes me the most | Top debtors |
| sales this week | 7-day sales |
| sunita paid 50 → yes | Payment recorded after "yes" |
| paid by gpay | Saved as UPI |

### Telugu (8)

| Say | Expected |
|---|---|
| రెండు కిలో బియ్యం ఒక కిలో చక్కెర | 2 lines |
| అర కిలో పప్పు కూడా | Dal 0.5 kg added (no "did you mean") |
| చక్కెర తీసేయండి | Sugar removed |
| మొత్తం ఎంత | Total |
| బియ్యం ధర ఎంత | ₹60/kg, bill unchanged |
| రమేష్ ఖాతాలో వేయండి → అవును | Credit after confirm |
| ఈ వారం అమ్మకాలు | Week's sales |
| ఎవరి బాకీ ఎక్కువ · అందరికన్నా బాకీ ఎవరిది ఎక్కువ ఉంది | Top debtors by name, not just the total |

### Tamil, Marathi, Bengali (6 each)

If you don't speak these, ask a friend who does, or **type** the lines in the text box (that tests everything except the microphone). The replies now come back in the same language, not English.

| Tamil | Marathi | Bengali | Expected |
|---|---|---|---|
| ரெண்டு கிலோ அரிசி | दोन किलो तांदूळ | দুই কেজি চাল | Rice 2 kg (repeat this before each row below that needs a bill) |
| எண்ணெய் விலை என்ன | तेलाचा भाव काय | তেলের দাম কত | Rate, bill unchanged |
| அதை எடுத்துடுங்க | ते काढा | ওটা বাদ দিন | Removes the line just added |
| ரமேஷ் கணக்குல போடுங்க → ஆமா | रमेशच्या खात्यावर टाका → हो | রমেশের খাতায় লিখুন → হ্যাঁ | On **Ramesh**, not a new customer |
| சுனிதா நூறு ரூபாய் குடுத்தாங்க | सुनीताने शंभर रुपये दिले | সুনীতা একশো টাকা দিয়েছে | Payment from Sunita (asks first) |
| ஜிபே | यूपीआय | ফোনপে | Bill saved as UPI |

**Record:** ✅ / 🟡 / ❌ count per language. Note the exact words of every ❌.

---

## 3. The stranger test (15 min). The most important one.

Give the laptop to someone who has **never seen BillFlow**: a sibling, a parent, a friend. Tell them only: *"You run a kirana. A customer is ordering. Talk to it."* Don't help. Watch for 5 minutes.

This is exactly what mentors will do. Note:
- the first thing they said;
- every time it went 🟡 or ❌;
- the moment they got stuck.

Do it twice with two different people if you can, one speaking Hindi.

---

## 4. Hands-free flow (5 min). The voice-first criterion (15%).

Turn on conversation mode and **don't touch the keyboard or mouse**:

bill 3 items → change one → remove one → "Ramesh ke khate mein" → "haan" → "Ramesh ne 100 diye" → "haan" → "aaj kitna bika" → "dobara bolo".

✅ if the whole loop finished by voice. Time it; under 60 seconds is a strong number to quote.

---

## 5. Money safety (5 min). Say these out loud to a mentor.

| Say | Must happen |
|---|---|
| Ramesh ne -100 diye | Refuses; nothing recorded |
| (bill open) Ramesh ke khate mein → **nahi** | Nothing saved |
| Ramesh ne 5000 diye (he owes 250) | Offers only 250 |
| the brown sweetener instead of sugar | Sugar **not** added |
| undo, right after any change | The change is reversed |

---

## 6. Failure drills (10 min)

| Do this | Expected |
|---|---|
| Stop `ollama` mid-demo, then keep billing | Everything in section 2 still works; only odd sentences get "didn't understand" |
| Turn Wi-Fi off | Billing still works with the offline speech engine; Stage readiness shows what's offline |
| Speak while the app is talking | It stops talking and listens |
| Speakers at the volume you'll use in the hall | The reply is audible 1.5 m away |

---

## 7. Phone (5 min)

Start `billflow-dev` and open the LAN address on your phone. Do lines 1–5 of the Hindi list. Check that nothing is cut off on the small screen.

---

## What to send me

For each section: the ✅ / 🟡 / ❌ counts, plus **the exact words of every ❌ and every 🟡 that surprised you.** I'll fix them during tomorrow's sprint, or tonight if any is a money ❌.
