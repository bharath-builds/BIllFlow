# BillFlow — launch film treatment

**One thing it leaves behind:** you just say it, and the shop's books are done: bill, udhaar, UPI, stock, the day's total. In your language.

**Format:** 16:9, 1920×1080, 30 fps, 37.2 s (72 beats at 116 bpm = 18 bars). Built for X / LinkedIn / YouTube; a 9:16 cut can follow.

**Direction (modelled on the reference film the owner sent — a light-UI launch film):** the real app, cropped big on its own ivory ground; one headline pinned top-left whose last word changes on the beat ("Say it. It's **billed**." → "in the **khata**." → "**paid**." → "a **new product**."), a full-bleed brand-colour "problem" beat, a big money number, a wall of real screens in space collapsing into the app icon, an emerald end card. Departures from the reference: the hook is the shopkeeper's own words (the product is voice), and a six-language burst replaces the reference's module list.

**Palette (the app's own tokens, src/styles/index.css):** ivory #f6f2e9 · paper #fffcf5 · ink #1d1b18 · emerald #1e6a51 / deep #154d3b / wash #f0f5f1 · amber #8a5a0b (udhaar). Type: Instrument Serif (headlines, wordmark, italic "Flow"), DM Sans (UI, labels), Noto Sans Devanagari / Telugu / Tamil / Bengali for the language beat.

**Material:** every screen and number is from the real app, captured from the demo shop after building a real day through the assistant (`launch-film/capture/capture.mjs`): 6 bills, ₹2,155 sales, ₹1,105 cash, ₹610 udhaar, a new product "Basmati Chawal ₹120/kg, stock 40". The six language lines were each run through the app's parser and bill Daal 2 kg for ₹180.

## Rhythm sheet (beats at 116 bpm; B = beat)

| Beats | Time | Scene | Energy | What moves |
|---|---|---|---|---|
| 0–8 | 0.0–4.1 | hook | 0.6 | Frame 0 = poster: "Daal 2 kilo." over the real bill. Headline rolls each 2 beats (Chawal 5 kilo. → Cheeni, tel. → ₹665.), bill scrolls row to row, then pulls back |
| 8–14 | 4.1–7.2 | notebook | 0.4 (stop-ish) | Emerald wipe; "Most shops still keep a notebook." — strike, blur |
| 14–20 | 7.2–10.3 | logo | 0.6 | Ivory; voice-wave bars + BillFlow; "listens." rises |
| 20–44 | 10.3–22.8 | say | 0.8 | Pinned headline, word swaps every 6 beats; real cards whip in, push, a ring lands on the proof (total, new balance, Paid by UPI, ₹120/kilo); the spoken command as a pill |
| 44–51 | 22.8–26.4 | langs (burst) | 1.0 | One script per beat: दाल · పప్పు · பருப்பு · डाळ · ডাল · Dal — same ₹180 |
| 51–52 | 26.4–26.9 | stop | 0 | One beat of silence, frame holds |
| 52–60 | 26.9–31.0 | number (drop) | 1.0 peak | ₹2,155 slams and counts; chips 6 bills · ₹1,105 cash · ₹610 udhaar |
| 60–64 | 31.0–33.1 | wall | 0.8 | Real screens in 3D, camera pulls back, collapse into the app icon, icon fills the frame |
| 64–72 | 33.1–37.2 | end | 0.5 landing | Emerald end card: BillFlow · Speak. Bill. Done. · Try the demo |

**Stills to check:** 0.0 (poster), 12.0 (say/billed), 24.0 (langs), 28.5 (number), 36.5 (end).

**Music (placeholder until the owner's audio arrives):** warm pop in D major, 116 bpm — marimba motif D–F♯–A–B (the "voice wave" rising), piano, bass, recorded pop kit; sparse under "notebook", a stop on beat 51, full band on the number. Marks: hook · notebook · logo · say · langs · drop · wall · end.
