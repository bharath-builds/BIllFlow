# Final checklist: both rounds

Tick each box as you go. If anything fails, write down **the exact words you said and what the app did**.

Automated results on 12 Dec evening (already done, nothing for you to run):
- 2,054 unit tests, 27 browser tests and 8 database tests pass; lint, types and build pass.
- Benchmarks with the AI off: 300 sentences 253 correct, 150 fresh 108, 58 conversations 54. **0 wrong product, 0 wrong money** in all three.

---

## A. Setup (5 min)

- [ ] `npm run stage` shows five ✓: ollama, voice, voice-stt, whisper, app.
- [ ] Open http://localhost:5174 in **Chrome** and reload the page.
- [ ] Tap **Try Demo** → Hindi.
- [ ] Settings → **Stage readiness**: everything is green.
- [ ] Settings → Language & voice:
  - [ ] Hindi shows the Google हिन्दी voice.
  - [ ] Telugu shows OmniVoice.
  - [ ] Local AI is on.
- [ ] Play market noise from a phone about 1 metre away, for every test below.

## B. Round 1: mentors (100 points)

### B1. Live reliability (20): say these into the real mic

Hindi:
- [ ] "do kilo chawal, ek Maggi aur aadha litre doodh" → three items
- [ ] "nahi, chawal teen kilo" → rice becomes 3 kg; **the rice line must not be removed** (fixed tonight)
- [ ] "cheeni hata do" → sugar removed
- [ ] "ek aur Maggi" → Maggi becomes 2
- [ ] "50 rupaye ki cheeni" → sugar worth ₹50
- [ ] "chawal kitne ka hai" → price only; **the bill must not change**
- [ ] "Ramesh ke khate mein daal do" → asks first; "haan" saves
- [ ] "Ramesh ka kitna baaki hai", then "usne 100 diye" → asks "Ramesh se 100 mile?"
- [ ] "kiska baaki sabse zyada hai" → names the customers with the most baaki
- [ ] "aadha cash aadha Ramesh ke khate mein" → a correct half-and-half split, or a question; **never the whole bill on credit**
- [ ] "aaj kitna bika" → today's summary
- [ ] "gaana sunao" → "can't do that"; nothing changes

Other languages:
- [ ] English: "two kg rice and one bread", "no, rice 3 kg", "how much does Ramesh owe"
- [ ] Telugu: "రెండు కిలో బియ్యం, ఒక మ్యాగీ", "కాదు, బియ్యం మూడు కిలోలు", "ఎవరి బాకీ ఎక్కువ"
- [ ] Tamil, Marathi and Bengali: 2 lines each from `ROUND1_MANUAL_TESTS.md` section 2

**The stranger test, the most important one:**
- [ ] Hand the laptop to someone who has never seen the app. Say only: "you run a kirana; make a bill and put it on a customer's khata". Don't help them.
- [ ] Note every place they get stuck.

### B2. Voice-first flow (15)
- [ ] Hands-free mode on. One loop with **no touches after the first mic press**: bill → correction → udhaar → "haan" → balance question → "mic band karo".
- [ ] Voice navigation: "customers dikhao", "khata kholo", "Telugu mein baat karo", "receipt bhejo".

### B3. Build depth (50): what you show
- [ ] The line under each reply shows who answered (own parser or local AI), the time, and whether anything was saved.
- [ ] Stop Ollama (`ollama stop qwen3:4b`, or quit it): billing still works with the parser alone. Restart it, and within 30 s the AI is used again.
- [ ] Settings → voice metrics and stage readiness open and show data.
- [ ] Have the test numbers ready to say: 2,041 unit tests and 0 wrong money in every benchmark.

### B4. User fit (15)
- [ ] Practise the 20-second "who and why voice" answer: busy hands, udhaar in a notebook, six languages.
- [ ] If you met any shopkeeper, have their quote or number ready.

### B5. Failure drills
- [ ] Wi-Fi off: the app still bills by typing, and offline speech (Whisper or IndicConformer) takes over.
- [ ] Mic permission blocked: the app says so plainly, and typing still works.
- [ ] Voice service stopped: replies come in the Mac's voice, nothing breaks. Run `npm run stage` to recover.
- [ ] Reload mid-bill: the bill is still there.

## C. Round 2: jury (100 points)

- [ ] Open `pitch-deck/BillFlow-Finale-Deck.html` and go through all 11 slides with the arrow keys:
  - [ ] Slide 8 shows "2,000+".
  - [ ] Slide 9 is "Built for reality, not just the demo." with the green and amber chips.
- [ ] Keep `pitch-deck/BillFlow-Finale-Deck.pdf` as a backup copy.
- [ ] Rehearse 4 × 60 seconds:
  - [ ] problem and market;
  - [ ] competition and adoption: "Why won't Khatabook add voice?" and "Who pays ₹99?";
  - [ ] technology: parser, then AI proposes, code calculates;
  - [ ] risks: walk the six cards and say which are built and which are planned.
- [ ] Say "92.3% on our own test sentences, **team-tested**", never "real-world".
- [ ] Read `docs/hackathon/JURY_QA.md` once.

## D. Morning of the finale

- [ ] Charger, ID, headset with mic, phone hotspot ready.
- [ ] `npm run stage` an hour before evaluation; all ✓.
- [ ] Chrome: reload, Try Demo, one Hindi sentence spoken out loud.
- [ ] Code freeze 60 minutes before evaluation. After that, only rehearse.

## Known, not fixed (all safe)

- "chawal teen kilo nahi", with "nahi" at the end, removes rice: it reads as "not rice". Put "nahi" first to correct a quantity.
- An unknown product may be matched to a similar-sounding one, always behind a "did I hear that right?" question.
