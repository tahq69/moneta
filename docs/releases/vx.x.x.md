# Later: features without a release

What was thought through for Moneta but has **no version and no date**. A feature leaves this file when the owner picks it
for a release: its plan goes to `docs/releases/v<version>.md` and its sections go back to [spec.md](../spec.md).

The tax refund report is written like spec.md and takes its rules (money in cents, households, privacy, languages:
spec §2) and its words. Section numbers are the ones it had there, so older notes that point to them still fit.

## Contents

- [6.14 Tax refund report](#614-tax-refund-report): the screens
- [7.11 Latvian tax refund report](#711-latvian-tax-refund-report): the rules
- [M12 Tax refund report](#m12-tax-refund-report-m): the milestone
- [Smaller ideas](#smaller-ideas)

## What exists already

Built for the first release's prototype, and kept in the code: the screens in Storybook on invented data (Pages/Tax refund,
a row for each year in Pages/Reports), the "Tax refund" choices in a category, in an investment account, and in the "…" and
the sheet of a payment (they show only when their handler is passed, which no route does yet), and `web/src/lib/tax.ts`.
The rules of the tax office for 2025 are in §7.11. Not built: the limits of the years as data (**check them on vid.gov.lv**;
those of 2026 were not found in an official source), what a category, an account and a payment count as and for whom in the
database, the report and its CSV file, connecting the screens, e2e.

---

## 6. Screens

### 6.14 Tax refund report

**New**, see §7.11.

- Reports has a row for each year: about how much comes back, "so far" or "can be handed in now", how many questions.
- The page of a year: about how much comes back and why; for each person how much of the two limits is used, and what is
  over them; the payments by kind. Choosing a person shows only theirs. The year and the person are in the address.
- **Questions**: what Moneta cannot know (whom it was for, does it count), by payee, with "One by one".
- A payment opens a sheet with what it counts as and for whom. The same sheet is behind "Tax refund" in the "…" of a
  payment in Transactions.
- "How to get it back": the steps in the system of the tax office (EDS), what counts and what does not, the limits.
- "Save as a file": the same payments and totals as CSV.

---

## 7. Domain behaviour

### 7.11 Latvian tax refund report

**New** (from v1's planned work). Once a year, collect the expenses that reduce income tax in the
annual declaration (EDS), per person, so filing takes minutes.

- **What counts**: a category says what its payments are: `health`, `learning`, `donation`, `pension`, `life`, `ask` (only
  some of them count) or nothing. Seed it for the default categories through the versioned defaults: Doctors `health`,
  Children `ask`. Not Pharmacy: medicines do not count.
- **One payment** can say something else than its category, by hand: the kind and the person, or "does not count".
  An answer about a payee is also used for later payments to the same payee.
- Pay-ins to pension and life-insurance pots count too: they are savings transfers (§7.4), so the
  report reads them from the pots, counted for the **pot's owner** (a child's pot: for the person who paid). An
  investment account says whether it is a pension fund, life insurance or neither. A payment is never counted both as a
  transfer and as a pay-in.
- **Person**: the one the payment was *for*, because the limit is theirs. At first this is the account's owner; for a
  payment from a shared account the report asks. A payment without an answer is not counted.
- **Limits** are data of a year that comes with the app (year, limit of the first group, limit of the second, rate).
  **Check the current limits and rules on vid.gov.lv before shipping; never hard-code
  numbers from memory.** When the year has none yet, those of the year before are used and the report says so.
- Refunds (positive rows in a counted category) reduce the total. Years by booked date.
- UI: §6.14. Export as CSV with the same totals (a relative link).

The rules for 2025, from the [guide of the tax office](https://www.vid.gov.lv/lv/media/33101/download) (version of
5 January 2026):

- Health, education and donations together: €600 a year for each person, and not more than 50% of the income. Donations are
  used first. What is over it for health and education counts in the next three years, the oldest first; donations do not.
- Pension funds (third level) and life insurance with savings together: €4,000 a year, and not more than 10% of the income.
- 25.5% of that comes back, but never more than the income tax that was paid.
- Health: doctors, dentists, vaccinations, a health policy. Not medicines, vitamins, glasses and contact lenses.
  Education: higher and professional, courses for work, licensed hobby classes up to 18 years. Not kindergarten and school.
- Children, a spouse, parents and grandparents can be in a declaration, each with an own limit; every payment only once.
  Donations, pension funds and life insurance: only what people paid themselves.
- The declaration can be handed in from 1 March of the next year, for three years.

Moneta does not know the income before tax, so the limits by percent are said in words, and the result is "about".

---

## 11. Milestones

### M12 Tax refund report (M)

Builds on persons (M1), savings (M5) and optionally tags (M11).

- What a category, an account and a payment count as (seeded for categories), for whom, limits by year, report and CSV
  (§6.14, §7.11).

**Done when** next year's declaration can be filled from the report.

Tests: pay-ins to a pension pot count for the pot's owner, and only once; a category without a kind is
left out; a choice for one payment wins over its category; refunds reduce the total; limits apply per person and per year;
donations use the limit first; what is over it counts in the next three years and then is gone; the CSV totals match
the screen.

---

## Smaller ideas

Section numbers are those of [spec.md](../spec.md).

- **Transactions of any period**: a first and a last day, chosen in the month picker beside months and years (§5.2).
- **Pot valuation**: market value of investment pots next to the cash paid in (§10.3).
- **Discretionary spending in the forecast**: the "with typical spending" line (§7.7).
- **Planned lump sums** stored in the payoff plan, e.g. a yearly bonus (§7.5).
- **Generate a schedule from loan terms** (§6.7).
- **Split transactions** if not done in M6 (§7.5).
