# Round 1 independent evaluation set — author brief

This set is written **blind**: the author has not read the parser, the language packs or any earlier test
sentences, and the sentences are not used to tune the app. Fixes found with it get regression tests that use
**different** sentences.

## The shop
Products and customers are in `tests/fixtures/understanding/shop.ts` (60 products, 10 customers with opening
balances in rupees). Use only those product ids (`p_…`) and customer ids (`cust_…`). Rates are in that file.

## What the app does (as a shopkeeper sees it)
- Items said are added to the open bill. No quantity means 1 unit. Quantities: kilo/gram/litre/packet/piece/dozen,
  fractions (aadha = 0.5, dhai = 2.5, sava = 1.25, paune = 0.75 of the next number, "dedh" = 1.5).
- Amount-based: "50 rupaye ka cheeni" adds 50/rate of the product (sugar ₹45/kg → 1.111 kg). For packet/piece
  items the amount buys whole units (₹20 of Parle-G at ₹10 = 2).
- Saying the same product again adds to its line. "X 3 kilo kar do" sets the line. "X hata do" removes it.
  "nahi, 3 kilo" corrects the line just talked about. "ek aur" adds one more of the line just talked about.
- A name that fits several products (e.g. "dal": Toor/Moong/Chana) gets a question; an unknown product gets
  "what is the rate?" — answering with a number adds it.
- Saving: "cash" / "UPI" / "PhonePe se" on an open bill saves it **at once**. "bas / ho gaya / that's all" asks
  "total X, save?" and "haan" then saves it as cash.
- Udhaar: "Ramesh ke khate mein" asks to confirm; "haan" saves the bill on Ramesh's account (balance goes up).
- Repayment: "Ramesh ne 100 diye" asks to confirm; "haan" records it (balance goes down). More than the
  balance: it offers to record only the balance. Zero, negative or nonsense amounts are refused.
- Split: "200 cash, baaki Ramesh ke khate mein" asks to confirm; "haan" saves it.
- Unknown customer: asks whether to create them.
- Questions (balance, price, stock, today's sales, who owes most, best sellers, low stock) change nothing.
- "haan" / "nahi" answer the open question; "nahi" to a money question cancels it.
- Not supported (asks for something the app does not do: weather, a song, GST filing, an EMI) changes nothing.

## Output
`tests/fixtures/r1eval/cases.json`:

```json
{ "about": "...", "cases": [
  { "id": "hi-001", "lang": "hi" , "cat": "multi-product", "turns": ["…", "…"], "expect": { … }, "note": "optional" }
] }
```
`lang` is hi, en or te (mixed Hindi-English is "hi"; Telugu-English is "te"). Hindi may be in Latin or Devanagari.
Turns before the last set the scene; `expect` is checked after the **last** turn. Use only the fields you need:

| field | meaning |
|---|---|
| `bill` | the open bill after the last turn, exactly: `{ "p_sugar": 1, "p_atta": 2.5 }` (quantities in the product's unit; `{}` = empty) |
| `pending` | the open question: `{ "kind": "confirm_credit", "customer": "cust_ramesh", "amount": 250 }`. kinds: confirm_credit, confirm_payment, confirm_split, confirm_save, confirm_refund, confirm_reverse, choose_product, need_rate, create_customer, choose_customer, confirm_customer. `null` = no question open |
| `saved` | bills saved during the case: `{ "bills": 1, "method": "cash" }` (method cash, upi, credit or split) |
| `balances` | customer balances in rupees after the case: `{ "cust_ramesh": 150 }` |
| `readOnly` | `true`: nothing at all may change (bill, ledger, catalogue) |
| `clarifyOk` | `true`: a question instead of the expected result is acceptable (truly ambiguous sentences) |

Anything not listed must not happen: no bill saved and no payment recorded unless `saved`/`balances` say so.
