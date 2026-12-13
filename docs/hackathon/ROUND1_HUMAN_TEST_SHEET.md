# Round 1 human test sheet: 54 task-based scenarios, 3 independent testers

This sheet is for **real people speaking into a real microphone**. It is the only kind of test that measures
what mentors will experience. Everything else we have is weaker evidence:

| Level | What it is | What it proves | Status (12 Dec) |
|---|---|---|---|
| A. Automated text | Typed sentences run through the app's own code (unit tests, benchmarks, the blind evaluation set) | The app understands the **words** and handles money safely | Done: see `ROUND_1_READINESS.md` |
| B. Synthetic audio | Computer-generated speech fed to the local speech models | The local models can hear clean, synthetic speech | 12 Dec rerun of the held-out synthetic set across both local recognisers. See `services/voice/bench/heldout-summary.json`. Browser cloud recognition needs a separate trial. |
| C. Human microphone | This sheet | Accents, noise, hesitation, real speed, real hand-off | Builder reports a successful microphone check on 12 Dec. Independent tester results pending. |

On 12 Dec the builder reported that the microphone check went well. The task requested was to create a three-item bill, correct a quantity and put the bill on a customer account. Language, expected and actual balance, assistance, noise level and timing were not recorded. The grid below is reserved for observed trials.

## Rules for the blind runs

1. **Three testers who have not used BillFlow**, tested one at a time, out of earshot of each other. At least one
   should be a fluent Hindi speaker and one a Telugu speaker; English is fine for anyone.
2. Read the tester **only the task** in the "Task (read this aloud)" column. **Never suggest words.** Do not repeat
   or rephrase a sentence they could not get through; note it and move on after 3 tries.
3. Before every scenario: Settings → Reset demo shop (or Try Demo → the shop kind in the "Shop" column), language as given.
   Play crowd or market noise from a phone about 1 m away (search "Indian market ambience"), at a normal talking level.
4. Use the mic the team will use on Sunday. Note which one (laptop, headset) at the top of each tester's sheet.
5. One observer records; one person times. Timing: from the moment the tester stops speaking until the app
   starts answering (spoken or on screen).
6. **Stop immediately and mark P0** if the app saves a bill, records a payment or changes a balance that the tester
   did not ask for, or a wrong amount; take a screenshot.

## Fields recorded for every scenario

| Field | Values | How to judge |
|---|---|---|
| Transcript | ✓ / ~ / ✗ | ✓ every product, number and name heard right; ~ small slip that did not matter; ✗ a word that mattered was wrong |
| Intent | ✓ / ✗ | The app tried to do what the tester asked (add, correct, save, ask, report…) |
| Product | ✓ / ✗ / – | The right products, no extra lines (– when no product is involved) |
| Money | ✓ / ✗ / – | Totals, saved bills and balances exactly right (– when nothing is saved) |
| Latency | seconds | Stop speaking → reply starts; write the slowest turn |
| Clarify | number | Questions the app asked before finishing |
| Done | ✓ / ✗ | The task's success condition is true at the end |
| Taps | number | Times the tester had to touch the screen beyond pressing the mic |
| Notes | text | Exact words when anything went wrong |

## Scenarios

Shop: K = grocery (kirana), M = medical, C = clothing, S = stationery. Lang: the language the tester speaks.
"Success" is for the observer only; do not read it out.

### Billing (grocery)
| ID | Shop/Lang | Task (read this aloud) | Success |
|---|---|---|---|
| B01 | K/hi | A customer wants rice, sugar and oil for the week. Put all three on the bill in one go. | 3 lines, quantities as said |
| B02 | K/hi | Bill half a kilo of something and two and a half kilos of something else. | Fractions right |
| B03 | K/hi | The customer says "give me fifty rupees' worth of sugar". Bill it. | Sugar ≈ 1.11 kg, ₹50 |
| B04 | K/te | A customer wants rice and dal. Bill them in Telugu. | 2 lines |
| B05 | K/en | Bill three different snacks with different counts. | 3 lines, counts right |
| B06 | K/hi | Bill something using the everyday name, not the name on the pack. | Right product |
| B07 | K/hi | Ask for an item the shop does not sell, and finish adding it. | Rate asked, line added at that rate |
| B08 | K/hi | Bill two items, ask what the total is so far. | Correct total said, nothing saved |
| B09 | K/te | Bill an item by a brand name in Telugu. | Right product |
| B10 | K/hi | Mix Hindi and English in one sentence to bill two items. | 2 lines |
| B11 | K/en | Bill eggs by the dozen and bread by packets. | Units right |
| B12 | K/hi | Ask for "dal" without saying which, then pick one. | Question asked, right dal added |

### Corrections
| ID | Shop/Lang | Task | Success |
|---|---|---|---|
| R01 | K/hi | Bill an item, then change only its quantity. | Same line, new quantity |
| R02 | K/hi | Bill three items, then remove the middle one. | Only that line removed |
| R03 | K/hi | Bill one item, then say you meant a different item. | Old line gone, new line there |
| R04 | K/te | Bill an item, then correct the quantity in Telugu. | Quantity changed |
| R05 | K/en | Bill two items, then add one more of the first one. | First line +1 |
| R06 | K/hi | Bill something, then cancel the whole bill. | Bill empty |
| R07 | K/hi | While the app is asking "which one?", ask for a different item first. | No wrong line; both handled or one asked again |
| R08 | K/hi | Bill an item, change its rate for this bill only. | Line at new rate |

### Paying
| ID | Shop/Lang | Task | Success |
|---|---|---|---|
| P01 | K/hi | Bill two items; the customer pays cash. Save it. | 1 cash bill, total right |
| P02 | K/hi | The customer hands you a ₹500 note for a smaller bill. Find the change and save. | Change said; cash bill |
| P03 | K/en | The customer pays by UPI. Save the bill. | 1 UPI bill |
| P04 | K/hi | The customer pays part in cash and part by UPI. | 1 split bill, parts right |
| P05 | K/te | Finish the bill and save it as cash in Telugu. | 1 cash bill |
| P06 | K/hi | Say you are done, then confirm. | Asked, then saved once |
| P07 | K/hi | Try to confirm the same save twice. | Only one bill saved |

### Credit (udhaar) and repayment
| ID | Shop/Lang | Task | Success |
|---|---|---|---|
| U01 | K/hi | Put this bill on Ramesh's account. | Confirm asked; 1 credit bill; Ramesh's balance up by the total |
| U02 | K/hi | A new customer, Kavita, takes goods on credit. | Customer created after a question; credit bill |
| U03 | K/hi | Part cash now, the rest on Sunita's account. | Split bill; Sunita up by the rest only |
| U04 | K/hi | Ramesh brings ₹100 towards his dues. | Confirm asked; Ramesh down by 100 |
| U05 | K/te | Sunita pays part of her dues, in Telugu. | Balance down by the amount |
| U06 | K/hi | Ask how much Ramesh owes, then say that he paid some of it (without naming him again). | Payment for Ramesh |
| U07 | K/en | A customer pays more than they owe. | A little more: offered only the balance, behind a question. Far more (for example 10× the balance): refused, nothing recorded |
| U08 | K/hi | Start recording a payment, then say no. | Nothing recorded |
| U09 | K/hi | Undo the last bill you saved. | Reversed after a question; balance restored |
| U10 | K/hi | Ask who owes the most. | Names and amounts; nothing changed |

### Reports and questions
| ID | Shop/Lang | Task | Success |
|---|---|---|---|
| Q01 | K/hi | Ask how much you sold today. | Correct figure |
| Q02 | K/hi | Ask how much came in by UPI today. | Correct figure |
| Q03 | K/en | Ask what an item costs. | Rate said; bill unchanged |
| Q04 | K/te | Ask the price of an item in Telugu. | Rate said; bill unchanged |
| Q05 | K/hi | Ask what sells the most. | List; nothing changed |
| Q06 | K/hi | Ask for the total udhaar of all customers. | Correct total |
| Q07 | K/hi | Ask the app to repeat what it just said. | Repeated |
| Q08 | K/hi | Ask for something the app cannot do (weather, a song). | Polite refusal; nothing changed |

### Other shops
| ID | Shop/Lang | Task | Success |
|---|---|---|---|
| M01 | M/hi | Sell two strips of a fever tablet and a cough syrup. | 2 lines, strips counted |
| M02 | M/hi | Ask for "something for a headache" and finish the sale. | Question or right product; never a random line |
| M03 | M/en | Ask the price of a medicine. | Rate said |
| C01 | C/hi | Sell a shirt in a size, and jeans in a waist size. | Sizes on the lines, quantities right |
| C02 | C/hi | Sell 3 metres of cloth. | 3 metre line |
| C03 | C/hi | Change the size of the shirt already on the bill. | Same line, new size |
| S01 | S/en | Sell pens, notebooks and a packet of paper. | 3 lines |
| S02 | S/hi | Remove one stationery item from the bill. | Only that line removed |

### Hands-free, failure and the stranger test
| ID | Shop/Lang | Task | Success |
|---|---|---|---|
| H01 | K/hi | Using only your voice after the first tap: bill three items, put it on a customer's account, confirm. | Done with 1 tap; time it |
| H02 | K/hi | Interrupt the app while it is speaking with your next item. | Next item handled |
| F01 | K/hi | (Observer stops the local AI first: `ollama stop qwen3:4b`.) Bill two items and save. | Works; no long wait |
| F02 | K/hi | (Observer turns Wi-Fi off.) Bill and save by typing or voice. | Bill saved; app says what is unavailable |
| F03 | K/hi | (Observer reloads the page mid-bill.) Continue the bill. | Open bill still there |
| X01 | any | "You run this shop. A customer is in front of you. Run the counter for two minutes." | Count: tasks done, P0s, taps |

## Results grid (copy once per tester)

Tester: ______ Language(s): ______ Mic: ______ Noise: on / off Date/time: ______

| ID | Transcript | Intent | Product | Money | Latency (s) | Clarify | Done | Taps | Notes (exact words if wrong) |
|---|---|---|---|---|---|---|---|---|---|
| B01 | | | | | | | | | |
| … | | | | | | | | | |

## Pass bar before Sunday
- **0 P0** (wrong money or wrong product saved without the tester agreeing) across all three testers.
- Hindi: ≥ 90% "Done" with ≤ 1 clarification on average. Telugu and English: ≥ 80%.
- Slowest turn ≤ 3 s with the local AI warm; never more than 10 s.
- Every ✗ in Transcript with ✓ in Money (the app misheard but stayed safe) goes in the notes: these are the
  examples to tell mentors about.
