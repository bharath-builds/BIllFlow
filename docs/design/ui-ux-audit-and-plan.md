# BillFlow UI/UX audit, design direction and screen plan

7 Dec 2026. I audited the running app (Vite dev build, demo shop) at 375×812 and 1280×800, alongside the source. I used the UI UX Pro Max skill (`~/Downloads/ui-ux-pro-max-skill-main`) for rules and checklists. Its taste was not adopted wholesale.

## 1. How UI UX Pro Max was used

The skill is a local Python BM25 search over CSV knowledge bases: styles, palettes, font pairings, 141 UX rules, charts and stack guidance. It also has a `--design-system` generator that combines product, style, colour, typography and landing matches through `ui-reasoning.csv`.

- It needs Python ≥ 3.10. The system `python3` is 3.9 and fails on `str | None`, so use `~/.local/bin/python3.12`.
- `--design-system "voice-first POS billing app for Indian kirana retail" --density 6 --motion 3 --variance 4` recommended *Flat Design*, a blue/teal/orange SaaS palette and Rubik + Nunito Sans.
  - **Rejected** the palette and fonts. They are generic SaaS defaults and would erase BillFlow's warm ivory/emerald/amber identity and its Instrument Serif voice, which already suits a premium-but-human product.
  - **Adopted** the style's principles: flat surfaces, no decorative shadows or gradients, 120–200 ms colour-shift transitions and minimal icons.
- Targeted `--domain ux` rules that shaped the fixes:
  - touch targets ≥ 44/48 px with 8 px gaps
  - bottom nav ≤ 5 items
  - errors must not disappear on a timer
  - visible labels, not placeholder-only
  - empty states with an action
  - reserve space for sticky bars
  - reduced motion.
- The `references/pro-rules.md` pre-delivery checklist was run at the end (§6).

To regenerate guidance later:

```bash
cd ~/Downloads/ui-ux-pro-max-skill-main/.claude/skills/ui-ux-pro-max
~/.local/bin/python3.12 scripts/search.py "<one intent, 2–5 words>" --domain ux
```

Do **not** `--persist` the generated design system into this repo. Its MASTER.md would contradict the brand. This document is the source of truth.

## 2. Product understanding (short)

- **Who:** kirana, vegetable, tea-stall and small-retail owners who are busy, standing, often one-handed and code-mixing Hindi/Telugu/Tamil/Marathi/Bengali/English. Many have limited typing comfort.
- **Core loop:** speak a bill → hear the total → pick Cash / UPI / Udhaar / Split → confirm → done. Udhaar and repayments are confirmed with previous → this → new balance, so nothing saves without "haan".
- **Stack:** React 19 + Vite + Tailwind v4 tokens in `src/styles/index.css`, lucide icons, hash routing and self-hosted fonts.
- **Screens:**
  - Landing
  - Account
  - Onboarding: language, then shop
  - Catalogue setup / demo catalogue
  - Home
  - Billing, with customer picker, split sheet and receipt
  - Assistant sheet: listening, processing, speaking and pending confirmations
  - Products, plus the import wizard
  - Customers and the customer profile (udhaar ledger)
  - Transactions (reports and 7-day chart)
  - Settings, including backup, PIN, local AI and voice
  - Metrics
  - PIN lock
  - Toasts

## 3. Audit findings

What already works and was kept:

- The warm paper palette, emerald for money-in and primary actions, amber for udhaar/credit and danger red.
- Instrument Serif headings over DM Sans with Noto Indic fallbacks, a 17 px base and tabular numerals.
- Bottom-sheet modals with focus trap.
- Confirm-before-money-moves panels.
- Reduced-motion handling.
- Honest sync badge.

The voice-first core is right.

Problems, ranked by impact:

| # | Screen | Finding | Severity |
|---|---|---|---|
| 1 | Billing (phone) | The rate input clipped "₹90" to "₹9" at 375 px. Each item row carried a stepper, qty, rate and trash in four columns and stood ~150 px tall, so only two items fitted above the payable bar. | **Bug / High** |
| 2 | Products (phone) | The header broke. "Import" and "Add product" overlapped the title and "Add product" wrapped onto two lines. | **Bug / High** |
| 3 | Products | Every row had pencil and trash icons, 24 icon buttons in a 12-item list. Delete sat one mis-tap from edit. | High |
| 4 | Navigation | Six bottom tabs at 0.7 rem (~12 px) labels, with "Settings" touching the screen edge. The skill rule is ≤ 5. The active state was colour-only. | High |
| 5 | Onboarding | The primary "Continue" sat below the fold on every step (language, shop, demo catalogue). The demo catalogue used a nested scroll box inside the page scroll. | High |
| 6 | Feedback | Error toasts auto-dismissed after 3.2 s, so a failed save could vanish unread. They had no icon and no dismiss. | High |
| 7 | Home | A large outlined "Welcome page" pill in the working shop's header read as prototype chrome. The sync status was hidden on Home. | Medium |
| 8 | Voice states | Home's hero text only knew *listening* and *tap to speak*. There was no visible "working" or "speaking" state there, and the mic had no busy semantics. | Medium |
| 9 | Typography | Section headings used five different ad-hoc sizes (1.3 / 1.5 / 1.6 / 1.75 rem and `font-serif` duplicates). | Medium |
| 10 | Lists | Recent-activity titles were truncated to one line ("Opening balance · Suni…"). | Low |
| 11 | Customer profile | The note field looked like a required form input directly under the name, and its placeholder clipped. The payment input and "Record payment" were squeezed into one row on phones. "pending" was ambiguous. | Medium |
| 12 | Settings | Shop name had only a screen-reader label. "Open welcome page" was a full-width CTA for a rare action. | Low |
| 13 | Decoration | A blurred glow blob sat in the listening card. The landing reveal animated `filter: blur()`, which is costly on low-end Android. | Low |
| 14 | Search | The billing search placeholder clipped on phones. | Low |

## 4. Design direction: "The good shop ledger"

These principles are applied as rules, not moodboard words:

- **Premium but approachable:** paper-and-ink warmth, a serif voice for headings and calm sans for everything operational. No glass, neon or gradients.
- **Minimal, not empty:** one card per real group of information. Lists are rows, not cards in cards. Delete hides inside edit.
- **Human, not tech:** copy talks about money and people ("Ramesh owes you this amount"), not systems.
- **Voice-first:** the mic is always one tap away (Home hero, sticky billing bar, FAB, sidebar). Every voice state has words and motion: *listening, working it out, speaking — tap to stop*.
- **Busy counter:**
  - 44–56 px targets and one primary action pinned under the thumb.
  - Totals are large and tabular.
  - Errors persist until dismissed.

### Tokens (in `src/styles/index.css`)

- **Colour (unchanged):**
  - ivory / paper / sand surfaces
  - ink, ink-2, ink-3 text
  - line, line-strong
  - emerald for primary and money-in
  - amber for udhaar and credit
  - danger
  - tints for status.
- **Type:**
  - `text-display` 2.75 rem, `text-title` 2 rem (page), `.h-section` 1.55 rem serif (every section heading).
  - `.eyebrow` 0.75 rem caps, body 17 px base, `.num` tabular numerals.
- **Radius:** card 1.25 rem, `--radius-field` 0.9 rem and pills for buttons and chips.
- **Motion:**
  - `--dur-fast` 120 ms for press and hover, `--dur-base` 200 ms and the `--ease-out` curve.
  - Enter animations 260 ms; `anim-breathe` only while the mic is active.
  - All motion is off under reduced motion.
- **New components and utilities:**

  | Utility | Use |
  |---|---|
  | `.btn-sm` | 44 px secondary buttons |
  | `.link-quiet` | Section "see all" links |
  | `.row-link` | Whole-row tap targets with hover and pressed states |
  | `.field-quiet` | Optional inline notes |
  | `.sticky-cta` | Pinned primary action on setup steps |
  | `cursor: pointer` | Added on buttons, chips and icon buttons |

## 5. Screen-by-screen plan and status

✅ = implemented in this pass · ◻ = proposed next

- **Navigation:**
  - ✅ Five phone tabs (Home, Bill, Products, Udhaar, Sales) with a pill indicator behind the active icon and 0.75 rem labels. Settings is the gear on Home; the sidebar keeps all six.
  - ◻ Add a Settings entry to the desktop sidebar footer only if analytics show it is missed.
- **Landing:**
  - ✅ Reveal without blur and with a shorter travel.
  - ◻ Show the "Try demo" CTA again after the feature grid on mobile.
  - ◻ Lazy-load the hero photo with a reserved aspect ratio.
- **Authentication:**
  - ◻ Show the password rules before submit.
  - ◻ Add a show-password toggle.
  - ◻ Keep the error next to the field.
- **Onboarding (language → shop):**
  - ✅ Sticky "Continue" on every step.
  - ✅ Equal-height language cards.
  - ✅ 44 px speaker preview buttons.
  - ◻ Persist "Step n of 3" in the page title for screen readers.
- **Shop setup / demo catalogue:**
  - ✅ Pinned finish button.
  - ✅ No nested scroll box.
  - ◻ Give the real-shop path the same step indicator as the demo.
- **Home:**
  - ✅ Gear and sync badge replace the "Welcome page" pill.
  - ✅ Halo behind the mic that breathes only while active.
  - ✅ Spoken-state line covers listening, working and speaking.
  - ✅ Consistent section headings and chevron links.
  - ✅ Tappable udhaar rows.
  - ✅ Welcome link moved to a quiet footer.
- **Main billing:**
  - ✅ The item row is one line of controls `[− qty +] [₹ rate] [🗑]`, which fits 360 px with no clipping.
  - ✅ Borderless qty inside the stepper and focus rings on cells.
  - ✅ Tighter payable bar that shows the discount ("₹10 off").
  - ✅ 44 px "Split" button and a shorter search placeholder.
  - ◻ Swipe-to-remove on an item, keeping the trash for accessibility.
  - ◻ Collapse the discount into a "+ Discount" chip until it is used.
- **Voice assistant and states:**
  - ✅ The mic exposes `aria-busy` and a "Working on your command" label while processing.
  - ✅ The listening card no longer has a decorative blur.
  - ◻ Haptic tick (`navigator.vibrate(10)`) on listen start and stop on Android.
  - ◻ Show the interim transcript on Home itself when the sheet is closed.
- **Confirmations (udhaar, payment, split, reverse):** already strong (previous → this → new, amber for credit), so they are kept.
  - ◻ Make the confirm button the sheet footer so it never scrolls away.
- **Product catalogue:**
  - ✅ Header wraps under the title.
  - ✅ The whole row opens the editor with a chevron.
  - ✅ "No price" becomes an amber pill.
  - ✅ Remove moved into the editor, which still asks for confirmation.
  - ◻ Group by first letter when there are more than 40 products.
- **Customers / udhaar ledger:**
  - ✅ Tappable rows; "owes you" is shown in amber instead of "pending".
  - ✅ Filter chips scroll horizontally instead of wrapping.
  - ✅ The profile has an "Udhaar account" eyebrow, a quiet inline note and a plain-language balance line.
  - ✅ The payment form stacks on phones.
  - ◻ One merged, dated ledger timeline with a running balance, instead of two lists.
- **Payment / split:**
  - ◻ Replace the "Paid by" `<select>` with a Cash/UPI segmented control.
  - ◻ Add quick-amount chips (½, full).
- **Transactions / reports:**
  - ✅ Section heading token and two-line activity titles.
  - ◻ Rename the page to "Sales & payments" so it matches the "Sales" tab.
  - ◻ Make today's three figures (Revenue, Collections, Outstanding) a sticky summary strip.
- **Settings:**
  - ✅ Visible "Shop name" label.
  - ✅ Welcome page is a quiet link.
  - ◻ Group into Shop, Voice, Data and Security, with a jump list on desktop.
- **Usage metrics:**
  - ✅ Heading token.
  - ◻ Show the pilot targets as progress bars against the gate.
- **Dialogs and notifications:**
  - ✅ Toasts have icons. Errors persist with a Dismiss button and an assertive live region; successes fade after 3.6 s.
  - ◻ Add an offline banner when `navigator.onLine` is false for longer than 5 s, beyond the badge.

## 6. Pre-delivery checklist (from `pro-rules.md`)

- [x] Lucide SVG icons only, one stroke family. No emoji icons in app UI.
- [x] Touch targets ≥ 44 px, including the stepper, rate, trash, speaker preview and toast dismiss.
- [x] Pressed states change colour or scale without shifting layout.
- [x] Visible focus ring (emerald 2.5 px) and field focus halos.
- [x] Reduced motion: every keyframe and transition is collapsed, and the halo and pulse are hidden.
- [x] 375 px and 1280 px checked in the browser for Home, Billing, Products, Customers and the profile.
- [x] Sticky bars reserve their space: billing already has bottom padding, and setup steps use `sticky-cta`.
- [ ] Dark mode is not in scope; the brand is light-paper by design.
- [ ] Largest system text size and landscape were not re-tested in this pass.

## 7. Second pass (7 Dec 2026): "to the max"

Skill searches used: `"password visibility toggle"` (show/hide toggle, never block paste), `"haptic feedback mobile"` (confirmations and important actions only, never overuse), `"progress toward target kpi" --domain chart` (bullet chart for one KPI against a target), `"form controls state" --stack react` (htmlFor labels, no placeholder-only).

| Area | Change |
|---|---|
| Shared kit | `Segmented` (a real radiogroup with arrow keys and 44 px options) replaces `<select>` for 2–4 choices. `utils/haptic.ts` for one-place vibration. `.no-scrollbar` for swipeable chip rows. `h2[id]` scroll margin for jump links. |
| Split payment | The amount field has a ₹ prefix and quick chips (Half, ₹100/200/500 below the bill). Cash/UPI and Udhaar/UPI/Cash are segmented controls, and an impossible pair is disabled. The equation is live-announced and an over-payment error sits next to it. |
| Billing | Discount is collapsed into "+ Add discount" until used, and an explicit **Total** row was added under it. |
| Udhaar profile | One **Khata** timeline grouped by day (Today / Yesterday / date) replaces the separate lists. Each entry shows its type icon (amber for credit, emerald for payment) and the **balance after it**, as on paper. The payment form has a visible label, ₹ prefix and "Full" / "Half" quick chips, with a full-width Record payment button. |
| Sales | The page is "Sales & payments", matching the tab. Plain-language KPIs: Sales, Money received, Udhaar pending with "See who owes →". Dividers separate the KPIs on phones. There is a "History" heading over the filters. The sidebar labels now read "Udhaar & customers" and "Sales & payments". |
| Metrics | A bullet bar (`role="meter"`) shows voice share against the 70% pilot target, with the target tick and a plain-language status. |
| Settings | A sticky jump bar (Shop, Language & voice, Backup, Data, PIN lock, Privacy) scrolls smoothly, or instantly under reduced motion. |
| Voice feedback | Haptic ticks fire when the mic opens (8 ms), when a command succeeds (12 ms) and when one fails (double buzz). They are skipped under reduced motion. |
| Offline | After 4 s offline a calm banner appears: "Offline. Bills and udhaar still save on this phone." |
| Auth | A show/hide password toggle (44 px, `aria-pressed`). |

Still open:
- Put the confirm button in the assistant sheet's footer.
- Show the live transcript on Home with the sheet closed.
- Group products alphabetically past 40 items.
- Retest landscape and the largest system text size.

## 8. Third pass (7 Dec 2026): the rest of the plan

| Plan item | Done |
|---|---|
| Confirm button never scrolls away | Every confirm/cancel bar in the assistant's pending panel (udhaar, split, payment, new customer, reverse, "please check" and the rest) is `sticky bottom-0` inside its panel, on a solid tinted background. |
| Swipe to remove a bill item | `SwipeToRemove` works with touch only. A swipe left past 96 px turns the row red and says "Release to remove", with a haptic tick. Inputs and buttons never start a swipe, vertical scroll is untouched (`touch-action: pan-y`), and the trash button stays for mouse, keyboard and screen readers. Undo restores the item. |
| Products A–Z | Above 30 products with no search, the list is grouped by first letter, with sticky letter headers and a letter jump bar. |
| Sales KPI strip | A sticky three-figure strip (Sales today, Cash in, Udhaar due) sits over the history, above a "Today's breakdown" card. Cash, UPI and udhaar sales are listed separately, because the data model keeps UPI out of cash in hand. |
| Setup step indicator | A shared `StepProgress` (`role="progressbar"`) is used on every setup screen, including the real-shop catalogue step, which used to say "Last step". It also names the browser tab, e.g. "Step 2 of 3 · Tell us about your shop — BillFlow". |
| Landing repeat CTA | A full-width "Try the demo shop" button appears after Features on phones only. |
| Auth hints | A live "✓ At least 8 characters" rule replaces the static hint. |
| Landscape | On viewports at most 480 px tall, the payable bar becomes one row (total, Split, mic, Cash, UPI, Udhaar) and the bill padding shrinks. The desktop sidebar scrolls when it is short. |
| Large text (150% root) | Billing, Products and Metrics overflowed at 150% text. They now wrap: page-header actions, the payable row, metric target rows and the nav active pill. A scripted overflow scan of eight screens at 375 px finds nothing past the viewport edge. |

Not done:
- **Live transcript on Home with the assistant closed:** not needed. Opening the mic always opens the assistant sheet, and closing it cancels listening, so there is never a "listening with the sheet closed" state to show.

## 9. Welcome page pass (7 Dec 2026)

Skill: `"product demo interactive mobile app" --domain landing` returned **Product Demo + Features** (Hero › demo › features › CTA). It says to keep the final state visible and to stop media and motion that can't be paused. The page already follows that order, so the structure is kept.

| Problem found | Fix |
|---|---|
| Sections were blank until a scroll-reveal fired. The fade-in started only once 12% of an element was on screen, below an 8% bottom inset, so fast scrolls showed empty bands. | Reveals start 12% *before* an element reaches the screen (threshold 0). Animation is 400 ms with 12 px travel, the skill's subtle tier. |
| The hero took about 1 s to finish staggering in. | The stagger is compressed: hero text and CTAs are fully visible within ~0.5 s (measured). |
| The phrase marquee scrolled forever with only hover-to-pause, so touch had no pause (WCAG 2.2.2). | A 40 px Pause/Play button. It is hidden under reduced motion, where nothing moves. |
| The demo panel said "Tap line 1 **on the left**", but on phones the list sits above. | "Tap line 1 to start a bill, or type anything a customer would buy." |
| The demo panel's shop name was cut to "Sharma Kir…" on phones. | The "Sample shop" pill is hidden below `sm`, so the full name fits. Reset is a 40 px target. |
| On phones the page ran about 11.7k px, with `py-24` sections and `p-7` feature cards. | Phones use `py-16` sections and `p-5` cards with slightly smaller titles; desktop is unchanged. |
| The header nav never showed where you are. | The current section gets `aria-current="location"` and an emerald underline, and scrolling back to the hero clears it. |
| The footer said little. | The supported languages are listed in their own scripts. |

I checked 375 px and 1280 px: there is no horizontal overflow and all tests pass.
