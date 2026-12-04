# Intent routing

1. **Parser.** It handles every language pack's keywords, number words and product names. On the 120-command recording script, typed exactly, it gets 120/120 right (`tests/command-script.test.ts`).
2. **Open question.** If a confirmation or choice is pending, the reply answers it. The LLM is never asked while something is pending.
3. **LLM.** It is asked only when the parser returns UNKNOWN, nothing is pending and local AI is on.

## Fixed while measuring (2026-12-04)

- **Number words.**
  - Fused hundreds were not numbers: Telugu నూట, Tamil நூற்று and இருநூற்று, Marathi एकशे and दोनशे, Bengali দুইশো.
  - Hindi "dus" was missing.
  - So "oil one litre 140 rupees" was read as two items in te/ta/mr.
- **Phrases.**
  - "today's summary" in te/ta/mr/bn.
  - undo in mr/bn.
  - remind in bn.
  - "discount" in Hinglish.
  - "put it on X's account".
  - UPI with case endings (यूपीआयने, ইউপিআইতে…). Before this, Marathi "यूपीआयने दिले" was taken for a customer's name.

## Known misfires (not yet fixed)

Fuzzy product matching wins over a customer question in a few sentences:

- "imran ka kitna chadha hua hai" adds chai patti.
- "Sunita ji ka purana kitna chal raha hai" adds chawal.
- "jo bhi sasta ho woh dal do" adds daal.

An item added this way is visible on the bill and can be removed. No money moves. A fix should prefer a balance question when a known customer name and "kitna" appear together.
