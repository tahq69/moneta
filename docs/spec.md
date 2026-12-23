# Moneta: product specification and milestones

This is the starting point for **Moneta**, a from-scratch rebuild of the household budget app
(called "v1" here). It describes what the app is for, what to keep from v1, what to change, and
the order to build it in.

**How to read it.** This is a living document, not a contract. Everything here is a proposal
that can be changed, merged, or dropped when a better idea comes up while building. Labels:

- **Keep**: worked well in v1; rebuild it more or less as it was.
- **Changed**: existed in v1 but the owner did not like it; the new approach is described.
- **New**: did not exist in v1.
- **Idea**: optional; build it only if it turns out useful.

Section 12 has the open questions. Where the spec guesses what the owner meant, it says so.

It also takes in v1's `docs/planned-work.md` (features picked after comparing the app with Actual
Budget, Firefly III, Sure, Monarch, Copilot and Lunch Money). Those six features are no longer a
backlog here: each one is placed in a section and a milestone (see the table in §11).

## Contents

Read only the sections a task touches; the spec is long. Subsections are listed with
`Grep` for `^### ` in this file, and the milestone that builds a section is in §11.

- [1. What the app is](#1-what-the-app-is): purpose, the name, what v2 changes
- [2. Principles](#2-principles-apply-everywhere): rules that apply everywhere (money, households, privacy)
- [3. Users, people and the household](#3-users-people-and-the-household)
- [4. Accounts](#4-accounts): fields, display names, account groups
- [5. Transactions and the classification wizard](#5-transactions-and-the-classification-wizard)
- [6. Screens](#6-screens): one subsection per screen and settings page
- [7. Domain behaviour](#7-domain-behaviour): transfers, savings, debts, rules, recurring payments, tags, tax, cash
- [8. Import with column mapping](#8-import-with-column-mapping-owners-point-6)
- [9. Platform](#9-platform): stack, installer, updates, backups, phone access
- [10. Reference: domain knowledge from v1](#10-reference-domain-knowledge-from-v1): seeded profiles, categories, rules, schedule guessing
- [11. Milestones](#11-milestones): M0–M13, what each builds and its tests
- [12. Open questions](#12-open-questions): answered ones are in [decisions.md](decisions.md)
- [13. Not planned](#13-not-planned-decisions-so-far)
- [14. Backlog ideas](#14-backlog-ideas)

---

## 1. What the app is

### The name

**Moneta**, after Juno Moneta: the Roman temple of Juno Moneta on the Capitoline Hill housed
Rome's mint, and the English word "money" comes from her name. It also means "coin" in Russian
(*монета*) and Latvian (*monēta*), so it reads naturally in all three of the app's languages.

Where the name is used:

| Thing | Name |
| --- | --- |
| App title, window and tray | Moneta |
| Repository and Go module | `moneta` |
| Program | `moneta.exe` (`cmd/moneta`) |
| Installer | `Moneta-Setup-x.y.z.exe` |
| Program folder | `%LOCALAPPDATA%\Programs\Moneta\` |
| Data folder | `%LOCALAPPDATA%\Moneta\` (database `moneta.db`) |
| Backups | `moneta-YYYYMMDD-HHMMSS-<reason>.db` |

Before publishing anywhere public (Microsoft Store, winget), check the name in the EU trademark
register (EUIPO). Several financial companies already use "Moneta" (for example a Czech bank and
a Russian payment service). That is fine for a free home app on GitHub, but a store listing may
need a longer name such as "Moneta Budget" (open question 18).

### What it does

A budget app that a household installs on its own Windows PC: two adults sharing one budget, plus
children who own savings but do not log in. It is built for the owner's family first, but any
non-technical household should be able to download it, install it and start using it without
help. Each install is one household with its own data; there is no shared server.

Priorities, in order:

1. Pay off debts.
2. Understand where the money goes.
3. Plan savings.

Context:

- The UI is in **English** (the main language), **Latvian** and **Russian**. It starts in English;
  the user picks a language on first run and can switch at any time (§3.1, §6.1). The currency is
  **EUR**.
- The first households are in **Latvia**. Banks: **Swedbank** (current accounts, loans, Krājrīks
  savings, Swedbank Life investment policy) and **Revolut**. Other banks come as import profiles
  and optional rule packs; the user picks their banks on first run (§3.1).
- Data comes from **statement files** that the user downloads from the bank and uploads (CSV,
  XLS, pasted text). Later, people who want it can connect a bank instead (optional, §8.5, M13).
- It is a **Windows app**: an installer from GitHub Releases, a tray icon, the UI in the browser
  (§9.3). Updates install over the old version and keep all data. The developer can also run it
  from a terminal.
- Phones on the home network can open it when the user switches that on (§9.3). It must work
  well at phone width (about 390px).
- It is never exposed to the internet: no remote access and no auto sign-in.

### What v2 changes, in one table

| Area | v1 | v2 |
| --- | --- | --- |
| Accounts | Free-text name and IBAN fields | No name and no IBAN. Displayed as **Owner Bank Type** (§4.2) |
| Category picker | Too narrow to read long names | Wide popover with full path; a sheet on phones (§6.4) |
| Classifying a row | Inline select plus a few menu items, rules made silently | One **classification wizard** with a live preview on the last 1000 rows, for category, own transfer, payment of a debt, savings and recurring (§5) |
| Recurring payments | Detected only, grouped by text; breaks when the merchant's text changes | User-built **recurring series** matched by rules (any number of text variants), with detection as suggestions (§7.6) |
| Savings | A move from one person's savings to the other's looks like a big withdrawal plus a big deposit | Moves between savings accounts are **reallocations**, left out of paid-in and taken-out figures (§7.4) |
| Debts | One overview page, schedule in a dialog | Overview plus a **page for each debt** with schedule, payments and progress (§6.7) |
| Import | Hard-coded parsers per bank | **Import profiles** with UI column mapping, the same tool as the repayment schedule; seeded profiles for Swedbank and Revolut (§8) |
| Category rules | Built-in rules that could not be edited | All rules are normal and editable; defaults are only pre-seeded (§7.1) |
| Rule ↔ transaction | No link | Each transaction records which rule set it; each rule lists its transactions (§7.1) |
| Setup | One setup screen; all Latvian defaults always created | **First-run wizard**: language, household, people, banks, optional rule packs (§3.1) |
| Running it | Python + Node from a terminal, Docker, Home Assistant app | **Go**: one Windows .exe with the UI built in, an installer and in-app updates (§9) |

---

## 2. Principles (apply everywhere)

These come from v1 and worked. Treat them as strong defaults.

- **Money is integer cents.** Negative = money out. Never floats. Account balance =
  `opening_balance + sum(amount - fee)`.
- **Everything belongs to a household.** Every query filters by the current user's household.
  An object from another household returns 404.
- **Every automatic decision is traceable** (**New**). Wherever the app classifies something, it
  records *who* did it: by hand, by rule N, by auto-matching, or by the importer. The UI can always
  answer "why is this here?" and link to the rule.
- **Preview before write** (**New**). Rules, imports and schedules show what they *will* do before
  the user commits them. The preview uses the same code path as the real run.
- **Manual choices win.** A choice made by hand is never overwritten by a rule or a re-run. The
  user can release it explicitly ("let rules decide again").
- **Imports are undoable.** An import batch can be undone as a whole, and everything derived from
  it (transfers, mirrors, links) is cleaned up.
- **Updates never lose data** (**New**). Data lives outside the program folder; migrations run
  on start after an automatic backup; an older app refuses to open a newer database (§9.4).
- **Migrations must run on a real database with data.** They run on start.
- **Privacy.** Real statements and the database never go into git, tests, docs, logs or commit
  messages. Test fixtures are made up (fake names, IBANs, amounts).
- **Text goes through i18n.** All UI text is in `en`, `lv` and `ru`. English is the main language:
  strings are written in English first, and it is the default and the fallback. Plural forms:
  English one/other, Latvian zero/one/other, Russian one/few/many/other. (Latvian "zero" is not
  only 0: it also covers 10–20, 30, 40 and so on.) API error messages are translated on the server
  from `Accept-Language`, which the UI sets to the user's chosen language; anything else gets
  English.
- **Phone first for daily tasks.** Classifying transactions and checking the dashboard must be
  comfortable on a phone. Heavy setup (column mapping, schedule editing) may be desktop-first, but
  must still work on a phone.
- **Built for non-technical users.** No terminal, no config files, no jargon in the UI. Every
  error says what to do next.

---

## 3. Users, people and the household

**Keep**, with one change.

- **Household**: one shared budget. Currency EUR. Holds household-level settings (payoff plan
  choices and so on).
- **User**: a login (username, display name, bcrypt password, active flag). The first user is
  created in the first-run wizard (§3.1). Others are added in Settings → Members.
- **Person** (**New**, proposal): a member of the household who can own accounts but may have no
  login (a child). A user is linked to one person. Persons are needed so that an account can be
  shown as "Mia Swedbank Life Investment" even though Mia never logs in.
  - Simpler alternative: owner is a user or "shared", with children as users that cannot log in.
    Choose whichever is simpler to build; the display rule in §4.2 works either way.
- Auth: a signed session cookie and bcrypt. A random session secret is created on first start
  and stored in the data folder.
  - (idea) While phone access is off, only the PC itself can open the app, so the login could
    be skipped ("remember me on this PC"). Phones always need the login.

### 3.1 First-run wizard

**New.** The first time the app opens with an empty database, it shows a wizard instead of
the login. Every step except language and the first user can be skipped and redone later in
Settings.

1. **Language**: English / Latviešu / Русский, with English preselected. Saved for the household
   as the default and per user. This step comes first so the rest is in the right language.
2. **Start fresh or restore**: "Restore from a backup file" (for moving to a new PC) goes
   straight to the restore screen and ends the wizard.
3. **Household and you**: household name, your name, username and password.
4. **People**: add your partner (with or without a login now) and children (no login). They
   become the owners in account names (§4.2).
5. **Your banks**: tick the banks you use (Swedbank, Revolut, SEB, Luminor, Citadele, other).
   This sets up the **import profiles** for those banks (§8.1) and offers their **rule packs** in
   the next step. "Other" means no profile yet: the first import opens the column mapping.
6. **Accounts** (optional): for each ticked bank, add accounts (owner + type, §4.1). Accounts can
   also be created during the first import.
7. **Starter rules**: the optional **rule packs** (§7.1) for the chosen banks and country, each
   with its rule count and a few examples, ticked or unticked by the user. Default: ticked for
   the bank packs, ticked for the merchant pack. "Start with no rules" is a valid choice: untick them all.
   Categories (idea): the default set (§10.4), or a short set (about 8 top-level categories) for people
   who want to grow their own.
8. **Done**: a short "what next" (import your first statement) with a button to the Import page.

The wizard writes everything in one transaction at the end, so closing the browser halfway
leaves an empty database and the wizard starts again.

---

## 4. Accounts

### 4.1 Fields

**Changed**: no `name`, no `iban`.

| Field | Notes |
| --- | --- |
| owner | A person, or "shared" (both adults) |
| bank | Pick from a list (Swedbank, Revolut, SEB, Luminor, Citadele, Swedbank Life, Other…); none for cash. "Other" lets the user type a name |
| type | checking, card, savings, investment, cash, loan |
| label | **Optional**, short, only needed when two accounts would otherwise look the same (e.g. "car", "•1234") |
| opening balance | Set by the first import if the statement has one; editable. For cash, people count or guess it |
| since | Only for cash: the day of the opening balance. Moneta follows the cash from that day on (§5.5) |
| tax refund | Only for investment: a pension fund, life insurance, or neither (§7.11) |
| archived | Hidden from pickers and totals, history kept |
| statement keys | **Hidden, learned automatically** (see below) |

### 4.2 Display name

`{Owner} {Bank} {Type}` in the UI language, for example:

- `Anna Swedbank Checking` / `Anna Swedbank Norēķinu konts` / `Анна Swedbank Расчётный`
- `Shared Revolut Card` / `Общий Revolut Карта`
- `Mia Swedbank Life Investment`
- `Jānis Cash` (no bank)

If two accounts produce the same name, the label is appended (`Anna Swedbank Savings · car`).
The form warns when a new account would collide and asks for a label. One helper builds the
name, and every list, picker, chart legend and badge uses it.

On phones, long names may be shortened to `Bank Type` when the owner is already clear from
context (e.g. a filter by person). This is an idea, not a requirement.

### 4.3 Why there is no IBAN field, and what replaces it

In v1 the identifier field did two things. v2 covers both without a user-entered field:

1. **Choosing the account on import.** The import profile can name a column (or header cell)
   holding the statement's own account key: an IBAN in Swedbank files, an account or card number
   elsewhere. When the user confirms "this file is account X", the app stores that key in a hidden
   `account_statement_keys` table. Next time a file with the same key is picked, account X is
   preselected. No key in the file: remember the last account used with that profile.
2. **Transfer matching** ("this Swedbank row mentions Revolut"). The matcher uses the bank name
   plus any **aliases learned from confirmed transfers**. When the user confirms a transfer in the
   wizard, the counterparty text (e.g. `Revolut**1234*`) becomes an alias of the other account.

The account detail view shows the learned keys and aliases read-only ("Moneta knows it by", e.g. `LV…1234`), each with
a "forget" button.

### 4.4 Account groups

The type determines how money moving between accounts is reported:

| Group | Types | Meaning |
| --- | --- | --- |
| everyday | checking, card, cash | Spendable money; used by the forecast |
| savings | savings, investment | "Pots" |
| debt | loan | A debt tracked as an account (rare; most debts live in Debts) |

---

## 5. Transactions and the classification wizard

### 5.1 Transaction fields

**Keep**, plus provenance.

- account, booked date, occurred at (if the statement has it; card payments book later)
- amount (cents), fee (cents), currency (EUR; see §12 for foreign currency)
- counterparty, description, reference (e.g. a loan contract number), note (user's)
- `external_id`: unique per account, for de-duplication on re-import
- `raw`: the original row as JSON, shown in the detail view for debugging imports
- import batch; none for a payment in cash, which people write down themselves (`own`, §5.5)
- **classification**: exactly one of
  - *none* (uncategorized),
  - *category* (spending or income),
  - *transfer* (a leg of a Transfer between own accounts),
  - *payment of a debt* (linked to debt D, with the amount of it that is interest; the rest makes the debt smaller),
- **recurring series** (optional; independent of the classification: a Netflix row is category
  "Subscriptions" *and* in series "Netflix"),
- **provenance** for each of the two: `source` (`manual` | `rule` | `auto_match` | `import`),
  `rule_id` if a rule set it, and `locked` (true when chosen by hand).

Mirror legs (§7.3) are read-only rows the app creates in savings pots and in cash accounts.

### 5.2 Transactions page

**Keep**:

- Filters in the URL: month (or all), account, category (including "uncategorized"), kind
  (all / spending / income / transfers / savings / debt), free-text search.
- Pages of 100 rows with "load more".
- Badges: "→ Anna Revolut Card" for a transfer (savings too), the name of the debt in the place of the category, fee shown under the amount.

**Changed / New**:

- The **category cell is wide enough** for full names (§6.4). On phones the row is a card and the
  category is a full-width tappable line.
- **Row detail** (a side sheet on desktop, a full page on phones): all fields, the raw import row,
  the other leg of a transfer, the debt, the series, and **provenance**: "Category set by rule
  «Rimi → Groceries» · open rule", or "Set by hand · let rules decide again".
- **A transfer is one line** when the list shows all accounts: its outgoing side, with the other account in the place of
  the category, and an amount without a sign. With an account in the filters each side is shown as what it did there; a
  mirror leg (§7.3) shows only in its account. Transfers are not in the month summary and need no category.
- Pairs that may be a transfer but are not clear (§7.2) are offered at the top of the list: "1 payment may be a
  transfer", with yes or no for each.
- **Ellipsis menu** on each row (where the list is wide enough; the row detail has the same actions):
  - Make a rule from it… (opens the wizard with the category action), or "Open the rule" when a rule chose its category
  - Let the rules decide (when its category was chosen by hand)
  - Transfer between own accounts… (also to and from savings), or "Change the other account"
  - Payment of a debt…, or "Change the debt" and "It does not pay a debt" (when it is one)
  - Recurring payment…, or "Change which one it is" and "It is not recurring" (when it is one). Not for payments of
    debts: they are among the recurring ones by themselves (§7.6)
  - It is not a transfer (when it is one)
  - Choose tags…
  - Edit note
- **Bulk selection** (idea): select rows and open the same wizard for all of them (the conditions
  start empty and the selection is the "matches"). First only for tags: "Choose several" puts a tick on every row, a
  button chooses a whole day or everything on the page, and one tag list adds or removes tags for all of them (§7.9).
- Tag chips on rows and a tag filter (§7.9). With the filter on, the page leads to what the tag cost.
- The **month summary** stands beside the list (above it on phones): a ring of what came in, filled with
  what was spent by category, and the same as a list. Choosing a category there filters the payments and
  gives the page its colour; a category with others inside opens them. The other filters do not change it.
  Payments of debts are one part of it, "Debts": that money is gone too.
- Without a month in the address the page shows the newest month that has payments.
- Choosing a category in a row saves at once, also the first one; the message offers "Undo" and nothing else (§5.3).
- "Needs attention" filter: uncategorized, unmatched transfer-looking rows, unknown loan
  references.

### 5.3 When the wizard opens

**New.** Only when the user asks for it (owner decision, 2026-12-16):

- **Choosing a category never opens the wizard** and never offers a rule, whether the row had a category or not. It
  changes that row by hand (locked), and the toast has "Undo".
- **"Make a rule from it"** in the "…" menu of a row opens the wizard, with the conditions prefilled from the row and
  its category, if it has one. Where a row has no room for the menu (phones), the same action is in the row detail.
- The wizard has a **"Only this transaction"** button that saves without a rule, as long as that would change the row.

**"Transfer between own accounts"** does not open the wizard either. It opens a small sheet about this one payment: the
payments that can be its other side, or an account to choose, and what happens then (joined later, added by Moneta, paid
in to savings). A rule for transfers is made with "Make a rule from it".

**"Payment of a debt"** works the same way: a sheet about this one payment asks which debt it is (found by the contract
number, if it stands in the payment) and what is in it: only paying back, only interest, or both. With both, the
interest is worked out from the rate of the debt and can be corrected.

**"Recurring payment"** is a sheet too: one of the series that are known, or a new one. A new one starts with what
Moneta sees in payments like it: how often they come, the next day, the amount. The switch "Find the others by itself"
(on) makes the rule for it, so the others join at once and new ones later.

### 5.4 The wizard (one component, four actions)

A **full page** (route such as `transactions/:id/classify?action=transfer`), because the preview
needs room. On wide screens the steps stand side by side on one page: the conditions on the light, the preview and
the buttons in the panel. On phones they are two steps: the rule, then the check. The action stands after the
conditions: "Give a category", "Mark as transfers", "Mark as payments of a debt" or "Mark as recurring".

**Step 1: What should happen** (action and target, prefilled from the menu item):

| Action | Target to choose | Effect on matching rows |
| --- | --- | --- |
| Category | category (wide picker) | classification = category |
| Transfer | an own account (everyday or savings), or one that is not in Moneta | classification = transfer; pairs with the other account's row if it exists (§7.2), gets a **mirror leg** when that account has no statements of its own (§7.3), otherwise a one-sided transfer |
| Payment of a debt | a debt, or "the debt whose contract number appears in the text"; and what is in the payment (only paying back, only interest, both) | classification = payment of the debt, with its interest. Rows whose number no debt has are shown as a group of their own |
| Recurring payment | an existing series, or a new one (people give its name; cadence, expected amount and day are guessed from the matches) | sets the row's series; does not change the classification |

**Step 2: Which transactions** (conditions, all must match):

- Prefilled from the row: `counterparty contains "<counterparty>"`. For transfers and debt rows
  the default is the longest digit-free chunk of the description, because contract and payment
  numbers change every month (v1 learned this the hard way), and the account of the row.
  A payment of a debt is the exception: its contract number never changes, so the wizard looks for that. When the
  bank takes the interest as a payment of its own, the words beside the number are looked for too.
- The row's text is shown as **clickable tokens**: press a word to look for it, press the word beside it to make a
  phrase, press again to leave it out. The name of the payment is one token.
- Several words in one text condition mean "any of them is enough".
- Available conditions:
  - text field (counterparty, description, either, reference)
  - operator: contains, equals, starts with, (idea) regex
  - direction: in / out / any
  - account: any, or one account (both adults may pay the same fund from their own accounts into
    different pots)
  - amount: equals, between, approximately (±%)
  - (idea) day-of-month range
- A **recurring series** may have several rules, so "NETFLIX.COM" and "Netflix International B.V." can feed one
  series. There are no alternative groups (OR) inside a rule. A rule that exists cannot change from a classification
  to a series or back: they are two dimensions (§7.1).

**Step 3: Preview** (live, debounced about 300 ms, computed on the server):

- Runs the draft rule against the **last 1000 transactions** of the household (by booked date),
  plus the source row.
- Shows counts and lists in groups:
  - **Will change**: currently uncategorized, or set by a lower-priority rule. Shows "before →
    after".
  - **Already like this**: nothing to do.
  - **Kept, set by hand**: locked rows are not touched. A checkbox "also change these" unlocks
    them (off by default).
  - **Kept, another rule wins**: names the winning rule, with a link and "put my rule above it".
  - **No longer fit** (when a rule is changed): rows the rule had sorted and does not match now. They go to the
    other rules or back to uncategorized.
  - For transfers: which rows will be **paired** with which, and which stay one-sided.
  - For series: a small timeline of matched payments with the guessed cadence, gaps marked.
- Each listed row can be excluded with a tick box. Excluded rows are not changed now (the rule may
  still match them later unless the user narrows the conditions; the wizard says so).
- Shows the newest 50 matches and a "show all" button.

**Step 4: Save**:

- **Create rule and apply**: saves the rule (name auto-generated, e.g. "Rimi → Groceries",
  editable), applies it to all matching unlocked rows (all history, not just 1000), and returns
  to the list with a toast "Rule created, 37 transactions updated · Undo".
- **Only this transaction**: changes this row by hand (locked), no rule. Not shown when the row has that result already.
- (idea) **Rule for future imports only**: saves the rule without changing existing rows.

The same wizard is used from Settings → Rules for "new rule" and "edit rule", starting at step 1
without a source row.

### 5.5 Payments in cash

**New** (owner's wish, 2026-12-17). No bank knows what was paid in cash, so people write it down. It is optional: a
family without a cash account loses nothing, and its withdrawals stay in the category "Cash withdrawals".

- **"Cash payment"** beside the search in Transactions (on phones a "+"), and in the sheet of a cash account. It asks for
  the amount; paid or received, category, where or from whom, the day (today, never later, never before the account
  starts) and the wallet (only when there are several; the own one first) can be left as they are. It says how much is
  left afterwards. "Save and add another" keeps the sheet open: most people do this once a day, at home.
- **Only in cash accounts.** In an account with statements the next import would bring the same payment again. For the same
  reason no statement is imported into a cash account.
- Without a cash account the button makes one first: whose it is, how much is there, on which day.
- The row is like any other: it counts in the month, in tags, in recurring payments and in the tax refund. Without a
  category the rules are asked, as on import; a category that people chose is `manual` and locked.
- Everything about it can be changed, and it can be deleted, with an undo. Rows from a bank never can.
- More than what is in the wallet can be spent: a withdrawal may not be here yet. The sheet says so.
- **Withdrawals** are not spending: the money moved to a wallet (§7.2). **Counting the cash** finds what nobody wrote down
  (§7.12).
- A phone reaches Moneta only at home (§9.3), so paying in a shop and writing it down there at once is not possible.

---

## 6. Screens

### 6.1 Navigation

A floating menu of icons at the left of the window, with the names as tooltips. On phones it is a bar
at the bottom with the first four icons, without labels, and "More" for the rest:

- Dashboard
- Transactions
- Debts (overview, plus a page per debt)
- Savings
- Recurring
- Accounts
- Import
- Reports: what each tag cost, tax refund by year
- Settings: General, Categories, Rules, Tags, Statement formats (the import profiles of §8.1), Members,
  Profile, Backups

Header: page title, preferences menu (language: English / Latviešu / Русский;
theme: light/dark/system). Switching the language takes effect at once and is saved for the user.

### 6.2 Dashboard

**Changed**: no cards. One ring on the light, and one panel beside it.

- **The ring** answers "how much is free until payday (date)": it is the money of the everyday accounts with what comes
  before payday, its parts are what is still to pay (by category, debts, savings), and the open end is free. When there is
  not enough, it is closed and says so in red. A second button shows the newest month in the same ring (income, spending
  by category with debts as a part of it, what is left). A button under it leads to the forecast view (§6.12), or to the
  payments of the month.
- A press on a part shows only its payments in "Coming up", and the page takes its colour.
- **Needs your attention**, the most important first: accounts that are or will be below zero, payments that did not
  come, imports whose closing balance did not reconcile, backups that are missing or too old (§6.11), banks that need a new confirmation or could not be read (§8.5,
  M13), no new payment for 14 days, uncategorized rows, possible transfers
  waiting for confirmation, cash withdrawals when it is not clear whose cash it is (§7.2), unknown loan references, price changes ("2 recurring payments have a new price") and ended
  series (§7.6), reallocation suggestions (§7.4), recurring-series suggestions, rule suggestions (§7.10). One line each,
  four at once; a press leads to where people can act. When there is nothing, it says so.
- **Coming up**: the next five expected payments and income.
- **Debts**: what is left, the debt-free month, the payments of a month, "You owe €65 less than planned" or more
  (§7.5), and the milestones reached (25 / 50 / 75%).
- **Savings**: what is there, what was saved this year, and every pot.
- **Accounts** for every day with their balances.
- Before the first import: a welcome that leads to it. Without recurring payments: only the month, and a way to choose them.

### 6.3 Accounts

A list grouped by person (and "shared") with balances; above it the sums (everyday money, savings, loans)
and a filter by person. Under a person's heading the name leaves out the owner. Create and edit in a sheet
with the fields from §4.1.
The display name is shown live while editing. Archive and delete (delete only when the account
has no rows). An account detail can link to its transactions and imports. The sheet of a cash account begins with what is
there, and with "Cash payment" (§5.5) and "Count the cash" (§7.12).

### 6.4 Category picker

**Changed.**

- A searchable combobox (substring search in all three languages).
- The popover is **at least 22rem wide**, or the width of the trigger if wider; it never truncates.
  Names show the full path: `Transport › Fuel`. Long names wrap.
- Recently used categories on top; then the tree grouped by spending / income.
- On phones: a bottom sheet at full width with a search field.
- A search finds names with or without the marks over letters ("partika" finds "Pārtika").
- In the transactions table the category column has a minimum width; the trigger shows the full
  name with a tooltip if it ever has to be cut.

### 6.5 Settings → Categories

**Keep**: a two-level tree (parent and child), kind (spending / income, chosen when it is made), name, icon.
Shows the number of transactions and rules using each category. Delete asks where to move its
transactions and rules. A category with others inside cannot be deleted until those are moved or deleted.

**New**: a colour, one of the eight `--series-*`. A category inside another one has the colour of its parent.
For spending, "Tax refund": what its payments count as there (§7.11).

**Changed**: the default categories come with English, Latvian and Russian names (§10.4). For the
user's own categories one name is enough; names in the other languages are optional, and where
one is missing the app shows the name that was entered.

**New** (idea): merge two categories; drag a child to another parent.

### 6.6 Settings → Rules

**Changed**:

- One list of **ordinary rules**. Rules added from a rule pack look and behave like the user's
  own; they only carry a hidden `seed_key` so that a deleted one is never re-added (§7.1).
- "Add rule pack": shows the available packs (by bank and country) with their rules, so packs
  skipped in the first-run wizard can be added later, in full or rule by rule.
- Each row: name, conditions summary, action and target, account limit, **number of transactions
  it currently classifies** (link to the Transactions page filtered by `rule=<id>`), last matched
  date, enabled toggle.
- Ordering: the list order is the priority (drag to reorder, first wins). New rules from the
  wizard go below the household's other rules and above the pack rules. Search finds names, words and categories;
  filters: "unused", "from a pack", "transfers" and "debts" (when there are any).
- A press on a rule opens its sheet (conditions, category, on or off, how much it sorted, its payments, "Put it
  first", delete). "Change the rule" opens the wizard (§5.4) with the preview.
- In the UI packs are called "ready-made rules". Adding them does not touch payments; "Apply all rules" does.
- "Apply all rules" re-runs every rule over all unlocked rows and shows a preview of the changes
  first (counts per rule), then applies.
- Deleting a rule asks what happens to the rows it classified: keep them (they become "manual,
  from deleted rule") or clear them (back to uncategorized and to other rules).
- **Suggestions** at the top ("Moneta can do this for you", §7.10), three at a time: pattern, category, how often it was
  chosen by hand, how many rows it would change now. "Make the rule" opens the wizard prefilled, "No" hides it for good (with an undo).

### 6.7 Debts

**Debts overview** (**Keep**): a list of open debts (estimated balance, rate, minimum, payoff
month) and the **payoff plan** (strategy, extra per month, chart and yearly table compared with
the baseline; §7.5). Closed debts are in a collapsed section.

**New** on the overview (from v1's planned work):

- **Progress vs plan** in words: "You owe €240 less than planned. That is about 3 weeks ahead", and a table of the planned
  and the actual total per month since the plan was saved.
- **Unknown loans**: contract numbers in payments that no debt has, at the top of the list. Adding one fills in the
  lender and the number.
- **Interest paid**: this year, and since the plan was saved.
- **What-if one-off payment**: "extra €___ in month ___" → new debt-free month and interest
  saved, as a preview that is not saved.

**Debt page** (**New**), route `debts/:id`:

- Header: name, kind, lender, reference, status; edit, close, delete.
- Stats: estimated balance today, annual rate, monthly payment, next due date and amount, payoff
  month under the chosen plan and under the bank schedule, interest paid this year and in total.
- A **chart** of the balance: what was, then the chosen plan, beside the lender's schedule as a dashed line, with a
  table view by year.
- Tabs, first the payments:
  - **Schedule**: the lender's instalments (date, principal, interest, fees, total, balance after).
    - **Import** a schedule from pasted text or a file with the column-mapping tool (§8.3), on a page of its own that
      shows what changes in the debt before it is saved.
    - **Edit** rows inline: add, change, delete one instalment.
    - (idea) **Generate** a schedule from terms: amount, rate, term, annuity or equal principal,
      payment day.
    - Clear the schedule.
  - **Payments**: the linked transactions (principal and interest), matched to the schedule rows:
    paid, partly paid, late, missing, extra payment.
  - **Rules**: rules whose action points to this debt, with links; "add a rule" opens the wizard.
- Debt fields: name, kind (loan, mortgage, credit card, leasing, personal, other), lender,
  reference (contract number as it appears in statements), original amount, balance and the
  date it is as of, annual rate, minimum payment, payment day, closed.

### 6.8 Savings

**Keep**: pots (savings / investment accounts) with balance, paid in and taken out per year, a
monthly chart with a table view, share of income saved.

**One page**: on the side the balance now, whose savings, the year with what was saved and its share of the income, and
the chart of the months (paid in up, taken out down, one scale). In the panel the pots, which filter the page when
pressed, and what happened, newest first. A press on a transfer says from where to where, and can leave it out of the sums.
Its line then says "not counted" and is grey, its picture without a colour.

**Changed**: reallocations between pots are not counted as paid in or taken out (§7.4). Each pot's
history shows them separately ("moved from Anna Swedbank Savings"). A filter by person shows each
person's pots and the moves between people.

### 6.9 Recurring

**Changed** (see §7.6):

- Beside the list, for the selected month: what is **still to pay** (or, when nothing is open, what was paid), how much
  of the whole is paid, and what comes in. Under it a **calendar**: a full dot is paid, a ring is expected; pressing a
  day shows only what is due on it.
- The list in groups: still to pay, coming in, paid, between own accounts. Each line: name, status with its day (paid /
  expected / not here yet / not this time), account, amount ("about" when it varies). **Debts are in it by themselves**
  and open their own page. Moves between own accounts are in no sum.
- Series that are not due in the month, and those that ended, are behind one line each.
- **Changes** at the top of the current month (§7.6): "Bus ticket: €25.00 → €30.00. That is €60.00 more a year", with
  "Expect the new amount" or "Only this time"; "Fit Club: nothing since 12 Aug", with "Yes, it has ended" or "No, it
  goes on".
- **Suggestions**: one line "2 payments look recurring" opens them. Each shows how often, how much and a dot for every
  time it came. "Yes, add it" makes the series and its rule at once, with undo; "No" hides it for good. While there is
  no series at all, the suggestions are the page.
- A series can be added by hand before its first payment, optionally with the words it has in statements.
- The page of one series: how much and how often, next and last day, what it is in a year, the note about a change or
  about one that is late ("Not this time"), the amounts as bars with the expected one as a line, all payments with
  changes of the amount and the times when nothing came, and the rules that find it. Change, end and delete (its payments
  stay).

### 6.10 Import

**Changed**, see §8. Upload or paste → format detected (or mapped) → preview → pick account →
import → result (imported, duplicates, ignored, categorized by rules, transfers matched, debts
linked, balance reconciled or the difference). Import history with undo.

In the UI an import profile is called a **statement format**: "profile" already means the user's own page,
and it is a technical word. Preview and account are one page: the number of new payments, the account and the
button beside the list of lines (new, not readable, already here, left out, each with the reason).
Settings → Statement formats lists, renames, resets and deletes them. Their columns are changed only
with a file at hand: import one and press "Check the columns".

Updates from a connected bank (§8.5, M13) stand in the same history, with undo.

### 6.11 Settings → Members, Profile, Backups

**Keep**:

- Members: list users and persons; add a user (username, display name, password); add a person
  without a login.
- Profile: display name, password change, language, theme.
- Backups: list snapshots, create now, download, delete, restore from a list or an uploaded file
  (a pre-restore copy is made first).

**New**:

- Backups begin with when the last one was made, and whether something is wrong: none for more than 3 days, or the folder
  cannot be reached. Until it is back, new ones go to Moneta's own folder.
- Where they are kept: OneDrive, a USB stick or another disk, Documents, Moneta's own folder, or any folder chosen in the
  window of Windows. The backups that exist are copied there. A hint when they are only on this computer.
- Before restoring: what is in the backup beside what is there now (newest payment, payments, accounts), how many payments
  would be missing, and a warning when it is the budget of another household. Afterwards everybody logs in again.
- Settings → General: the version with "Check for updates" and "What is new" (§9.4); phone access (§9.3); on the computer
  also start with Windows, the language for new members and the login page, and the data folder with "Open the folder".
- On a phone, what belongs to the computer is left out: the switch of phone access, folders, start with Windows.
- **New** (M13): Settings → Bank connections (§8.5).

### 6.12 Forecast view

**New** (planned in v1 but only the Dashboard card was built). A page of its own, "Look ahead", opened from the dashboard
(§7.7). It is not in the menu:

- What is free until payday, and when payday is.
- Period switch: 30 / 60 / 90 days.
- A balance-per-day line chart (household total, or the account that people press), with the paydays and its lowest
  point. Below zero it is red.
- The list of expected events by month: date, name, amount, account, `late` for past dates not yet paid, and what is left
  after each. It is the table view of the chart.
- Accounts that would go below zero are named at the top, with when and by how much. Every account shows its lowest point.
- "Choose which accounts count": the switch of §7.7, saved at once.
- A line says that only recurring payments and debts are in it.

### 6.13 Settings → Tags and the tag report

**New**, see §7.9.

- Settings → Tags: new, rename, colour (from `--series-*`), archive, delete (with undo), "Let a rule add it", how many
  payments and rules have each tag. A name that exists already is refused, also when it differs only in accents or case.
- Reports lists the tags with what each cost and its first and last day, the largest first. Archived ones are behind a
  button.
- The report of one tag: the whole time, a year, or any days; a ring by category; a chart by month (the last 12; its
  table has all); the payments. Choosing a category or a month filters the rest. The choices are in the address.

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

### 7.1 Rules

**Changed.**

```text
Rule
  id, household
  name                      auto-generated, editable
  enabled
  position                  list order = priority; first match wins (per dimension)
  conditions                all of them must fit; several words in one mean "any of them"
  action                    category | transfer | savings | debt | series | tags (only add_tags)
  target                    category_id | account_id | debt_id | "debt by reference" | series_id
  debt_part                 principal | interest | both (only for debts)
  add_tags (optional)       tags to add to every match (§7.9); additive, may sit on any rule
  account_id (optional)     only rows of this account
  seed_key (optional)       set on seeded rules; a deleted seeded rule is never re-added
  created_at, updated_at
```

- **Two dimensions plus tags.** Classification rules (category, transfer, savings, debt) and
  series rules are evaluated separately, so one row can get both a category and a series. Within
  a dimension the first matching enabled rule (by position) wins. The rules of a series are shown on its own page, not
  in Settings → Rules. Tags are different: **every**
  matching rule adds its tags (they add up, nothing "wins"). A rule may also do nothing else (action `tags`): then its
  position does not matter. Tags reach payments whose category was chosen by hand. Rules of a series add none.
- Design the engine so that a new kind of effect (tags now, maybe a tax person later) does not
  need a new rule type.
- **Provenance.** The winning rule's id is stored on the row (`classified_by_rule_id`,
  `series_rule_id`). The rule list shows counts from these columns; the row detail links to the
  rule.
- **When rules run**:
  - On import: on new rows only, and only where the dimension is still empty.
  - On "apply" (from the wizard, or "Apply all rules"): on every unlocked row; a rule may replace
    what another rule set before (so reordering and editing rules take effect).
  - Never on locked rows.
- **Matching** is case-insensitive on normalized text (collapse spaces). "Either" means
  `counterparty + " " + description`. Latvian diacritics: (idea) also match without them, so one
  rule covers "krājrīks" and "krajriks" (v1 needed two patterns for each).
- **Rule packs** (**Changed**: seeded rules are optional). The rules from §10.5 ship as packs
  the user chooses in the first-run wizard (§3.1) or later in Settings → Rules → "Add rule pack":
  - per bank: e.g. "Swedbank: loans, fees, Krājrīks transfers", "Revolut: top-ups, savings";
  - per country: e.g. "Latvian shops and services" (groceries, fuel, utilities and so on);
  - each pack shows its rules before adding, and the user can untick single rules.
  - Rules from a pack become ordinary rules of the household: editable, deletable, with a hidden
    `seed_key` (pack + rule) so a deleted one is never re-added.
  - Packs are versioned. When an update ships new rules for a pack the household has, the app
    **offers** them in "Needs attention" ("Latvian shops: 6 new rules, review") instead of
    adding them silently.
  - Packs are data files shipped with the app (e.g. JSON), so adding a pack does not need code.
  - The rules target categories by a stable key (e.g. `groceries`), so they work whatever the
    category is called, and a pack whose category was deleted asks where to put those rules.
- **Debt by reference**: a debt rule may target "the debt whose `reference` appears in the text".
  This replaces v1's hard-coded Swedbank parsing of `Aizdevuma pamatsumma: <ref>` (principal) and
  `Uzkrātie procenti: <ref>` (interest). A reference with no matching debt goes to "Needs
  attention: unknown loan contract → create debt".

### 7.2 Transfers between own accounts

**Keep** the model, reached through the wizard and rules instead of hidden logic.

- A **Transfer** groups two legs (out of one own account, into another) or one leg (the other
  account is not tracked, or not imported yet). Transfers are **never** income or spending.
- **Auto-matching** after every import (**Keep**): an outgoing row and an incoming row in two
  different own accounts, same amount, at most 4 days apart (use the occurred date when known),
  where the text looks like a transfer (keywords in §10.5) or mentions the other account (bank
  name or a learned alias, §4.3). Only unambiguous pairs are linked automatically; ambiguous ones
  are listed in Transactions (and "Needs attention", M8) for confirmation; "no" is remembered. Rows that are locked or
  already classified are skipped.
- **Completing one-sided transfers** (**Keep**): when the other account's statement arrives
  later, a one-sided transfer gets its real second leg (same amount, opposite sign, within the
  window; identical text breaks ties). Two one-sided transfers that are each other's other side
  are merged.
- The sheet "Transfer between own accounts" shows the candidate other legs and lets the user pick one, or an account when
  none of them is it.
- The **fee** of a transfer is spent, although its amount is not: it counts in "Bank fees".
- **Cash withdrawals** (**New**). When the household has a cash account, a row that a rule puts into the category "Cash
  withdrawals" becomes a transfer to a wallet (source `auto_match`), if it is clear whose: taken from a person's own
  account, and this person has exactly one cash account, or has none and there is exactly one shared one. Otherwise Moneta
  asks "Whose cash is it?" at the top of Transactions, with every wallet and "Nobody follows it" as answers; the answer is
  remembered.
  - Only from the day on which the cash account starts: what was taken out before is in its opening balance already.
  - A category chosen by hand is never changed without asking. Saying that a withdrawal is not a transfer gives it its
    category back, and Moneta leaves it alone.
- Unmarking a transfer unlinks both legs; they go back to rules, but not to the one that had marked them.

### 7.3 Savings pots and mirror legs

**Keep.**

- A pot is a savings or investment account. Many pots have **no statements of their own**
  (3rd-pillar pension, a child's savings policy).
- A transfer into such a pot (by the savings wizard, or a savings rule) creates a **mirror leg**
  in the pot: opposite amount, same date, `mirror = 1`, `external_id = mirror:<source id>`, in
  the same Transfer. The pot's balance then grows.
- The same holds for every account that never had a statement, cash too.
- Mirrors are read-only. They are derived, not decisions: after every change Moneta makes them again for each transfer
  with one real leg whose other account never had a statement, so they go when the source row is unmarked or its import
  is undone, and come back when a pot's statement is undone.
- When the pot's own statement is imported later, the real row replaces the mirror (and undoing
  that import brings the mirror back), so nothing is counted twice.
- Choosing another pot for a transfer whose other side is a mirror moves the mirror. A transfer
  that already has a real second leg cannot be pointed at a pot (409 with a clear message).
- Savings rules are usually limited to one account (both adults pay the same pension fund with
  the same text, each into their own pot).

### 7.4 Reallocations between savings (owner's point 4)

**New.** Problem: when one person moves savings to the other person's savings, v1 showed a large
"taken out" in one pot and a large "paid in" in the other, which distorted the savings figures.

Rules:

1. A transfer is classified by the **groups** of its two accounts (§4.4):

   | From → to | Kind | In savings reports |
   | --- | --- | --- |
   | everyday → everyday | internal move | not shown |
   | everyday → savings | **paid in** | counted |
   | savings → everyday | **taken out** | counted |
   | savings → savings | **reallocation** | not counted as paid in or taken out; shown separately |
   | anything → debt account | debt payment | Debts |

2. **Chained moves.** People often go pot → own current account → other person's pot (two
   transfers). The app looks for a "taken out" and a "paid in" of the same amount (±1%) within 7
   days and suggests marking them as **one reallocation** (on the page of savings, one tap to
   confirm; later split again if it was wrong). Confirming stores a `reallocation_group` on both transfers.
3. **Manual switch.** Any transfer can be marked "don't count in savings reports" (stored on the
   Transfer). Rules can set it too (idea).
4. **Household vs person view.** The household's savings total does not change on a reallocation.
   In the per-person view it shows as "moved to / from <person>", separate from paid in and taken
   out.
5. Savings rate (share of income saved) uses only paid in and taken out, never reallocations.

### 7.5 Debts and the payoff plan

**Keep** (it worked).

- **Estimated balance** = the debt's balance "as of" its date, minus the principal payments
  linked to it that were booked after that date.
- **Payoff simulation**, month by month over all open debts:
  - Interest = annual rate / 12 × balance.
  - Every debt gets its minimum payment.
  - **Avalanche** and **snowball** pay the same total every month (minimums + the household's
    extra per month). When a debt is paid off, its minimum rolls over to the target: the highest
    rate first (avalanche) or the smallest balance first (snowball), re-ranked each month.
  - **Minimum**: the minimums plus the extra on one chosen debt (default: the highest rate; then
    the next by rate), without roll-over.
  - **Baseline** (not selectable): minimums only, no extra. Every comparison ("saves €X",
    "N months earlier", the dashed line) is against the baseline.
  - Over 600 months = "never".
  - Each plan returns monthly payments and interest; the UI sums them per year in a chart and a
    table.
  - `extra` and the chosen debt can be previewed without saving; saving stores strategy, extra and
    the extra's debt on the household.
- **With a bank schedule**: the debt pays each month's scheduled principal + interest as it
  stands (scaled up only when more is owed than the schedule says), and its interest is the
  scheduled interest scaled by actual / scheduled balance. Without extra this reproduces the bank's
  schedule exactly; extra payments shorten the loan (the instalments stay, more of each one pays
  back the debt) instead of making the instalments smaller. Fees in the schedule count in the
  forecast and in the recurring instalment, not in the simulation or the minimum payment.
- Roll-over passes on only the usual payment of debts the plan has finished; an open debt whose
  schedule asks less than its payment that month does not free the difference.
- **What happens** (`PlanSteps`, under the plan): the plan in steps with amounts. "From now on":
  the usual payments and how much more for which debt. Each debt paid off: where its money goes
  from the next month (more on top for the next debt, or it stays with the family) and, quieter,
  its interest and what the plan saves on it. The end: everything is paid back, with the interest
  in total and what the plan saves. Savings are against the baseline; when the baseline never pays
  a debt off, no saving is shown. Each month of a plan says what went on top, by debt, and each
  course has its interest by debt (`interestBy`).
- Importing a schedule replaces it and sets the debt's balance (first row, as of the day before),
  payment day, rate (the first year's interest / balance) and payment (the next instalment).
- **Progress vs plan** (**New**, from v1's planned work):
  - Saving the plan (`PUT`, only when strategy, extra or extra's debt changes; never on a
    preview) writes a **plan snapshot**: date, strategy, extra, and the planned total and
    per-debt balance for each month. Keep the history of snapshots; the latest is "the plan".
  - Actual balance at each month end = the estimated-balance rule applied to that date.
  - Ahead / behind = planned − actual balance, in cents and in months (the month in the plan
    where the planned balance equals today's actual). Actual principal above plan → ahead.
  - Interest paid = the debt-interest rows (this year, since the snapshot, per debt and total).
  - Milestones: each debt closed; 25 / 50 / 75 / 100% of the snapshot's starting total paid.
  - The debt page (§6.7) shows the same per debt (planned vs actual for that debt).
- **One-off extra payment** (**New**): the simulation takes optional lump sums (month → cents),
  applied to the current target debt that month (for "minimum", to the extra's debt). A preview
  shows the new debt-free month and interest saved. A lump sum of zero gives the same result as
  without. (idea) Store planned lump sums, e.g. a yearly bonus, as part of the plan.
- **Leasing paid as one bank row**: the payment keeps how much of it was interest (and fees), so there are no split
  transactions. The amount comes from the matching schedule row, or else from the rate of the debt, and can be corrected
  by hand.

### 7.6 Recurring series (owner's point 3)

**Changed.** In v1 recurring payments were only detected, grouped by text. The same payment often
has different text, so groups split or were missed.

```text
RecurringSeries
  id, household, name, kind (out | in | move between own accounts)
  account_id (optional)
  every (week | 2 weeks | month | 2 months | 3 months | 6 months | year)
  next_on (a day; all others are stepped from it)
  expected_amount_cents, amount_varies (bool)
  payday (bool, only for "in", one per household)
  ended_on (optional)
  skipped days, and until which payment a note about a change was answered
```

- **Debts need no series**: their payment, day and schedule are known, so they are in the month by themselves (and in
  the forecast), from §7.5.

- Rows join a series through **series rules** (any number of rules, one for each way it is written) or **by hand**
  ("Recurring payment…" on one row).
- **Month status** (**Keep** the logic): step from the last payment to the expected dates in the
  month; a payment within the cadence tolerance matches → paid; not yet due → due; past the
  tolerance → late, until it comes or people say "not this time" (skipped). A day that was missed while later ones came
  is not waited for any more. A debt with a schedule uses that month's instalment.
- **Detection becomes suggestions** (**Keep** the algorithm, §10.6): outgoing rows not in any
  series (not transfers to pots, not mirrors), grouped by a text key without digit-bearing tokens;
  at least 3 payments and at least 75% of the gaps fit a cadence. A suggestion is turned into a series with its rule by
  one press, or dismissed (stored, never suggested again). Its name is the one in the statements and can be changed.
- **Income series** (salary, child benefit) work the same way. The forecast uses them for
  payday. v1 detected salary as incoming rows in the "Salary" category per account; with series
  the user can make it explicit, and the category-based guess stays as a suggestion.
- **Changes** (**New**, from v1's planned work, simpler with series):
  - **Price change**: compare the latest payment with the series' expected amount (or the most
    common amount of earlier payments). Report it when it differs by at least €0.50 and 3%
    (tunable), and it has repeated or is the latest payment. A one-off higher payment in the
    middle is not a change. Report `previous_amount`, `new_amount`, `changed_on`.
    "Expect the new amount" updates the series' expected amount (so the forecast uses it); "Only this time" keeps it,
    and the note comes again only with a later payment.
  - New ones are the suggestions; there is no change "new" of its own.
  - **Probably stopped**: no payment for two periods. Offer "Yes, it has ended". Until then it is in no sum.
  - Never report for loans with a schedule (their amount changes by design) or for series
    marked `amount_varies` (electricity, heating).
  - The Dashboard shows "2 subscriptions got more expensive" linking to Recurring.

### 7.7 Cash-flow forecast

**Keep** (as in v1, using series instead of detected groups):

- Balances of the everyday accounts (not archived). A per-account switch on the forecast view (§6.12),
  on by default, so a rarely used card can be left out.
  This answers v1's open question "which accounts are spendable".
- Plus expected events after each account's last imported row: active series stepped from their
  last payment (a loan with a schedule uses its instalments), income series, and recurring
  transfers (to another everyday account they move money between accounts and leave the total
  unchanged).
- Dates already past and not covered by a payment are `late` and land on today.
- Payday = next date of the **payday series** after today. One income series can be marked as
  the payday (v1 had no way to choose); default: the largest income series. Free money = balance
  + events up to the day before payday (or to the month's end when there is no income).
- Expected amount of a series: its expected amount; for `amount_varies` series, the median of
  the last 3 payments.
- Hidden or ended series are left out, and so is what the plan of the debts pays on top (§7.5).
- Irregular spending is not forecast. (idea) Subtract the average daily discretionary spending
  of the last 3 months (spending categories only, without series payments), shown as a separate
  "with typical spending" line so the plain forecast stays exact.
- Output: start balance, payday, free until payday, events (date, name, amount, account,
  source), and a daily balance per account and in total; per person as an option (accounts have
  owners).
- `days` from 7 to 120. The UI is the Dashboard card (§6.2) and the forecast view (§6.12).

### 7.8 Reports

**Keep**: month summary (income, spending by category, principal paid, net to savings, left);
savings per year and month. Transfers are never income or spending. Payments of debts are spending, as a part of their
own: what was paid back and what was interest are shown apart inside it.

### 7.9 Tags

**New** (from v1's planned work). Labels that cut across categories ("Vacation 2026", "Car",
"Child") to answer "how much did this cost in total?".

- `tags` (household, name, colour index from `--series-*`, archived) and `transaction_tags`
  (transaction, tag, unique pair; deleted with either side).
- A row can have any number of tags. Add and remove them in the row detail with a combobox that
  can also create a new tag (same pattern as the category picker); bulk add or remove on
  selected rows; filter Transactions by tag.
- Rules can add tags (`add_tags`, §7.1). A rule adds tags and never removes a tag the user set by
  hand. Provenance as for the other dimensions (by hand or by which rule). A tag that people take away from a payment is
  remembered, so no rule adds it again.
- Archived tags are not offered any more; their payments and reports stay. Deleting a tag keeps the payments.
- Mirror rows are read-only, so they cannot be tagged.
- **Tag report**: total spent, by category and by month, for a date range. Transfers are left
  out, as in every report; payments of debts count. The cost is what was spent less what came back (refunds, a returned
  deposit), and both are shown.
- A tag from another household → 404.

### 7.10 Rule suggestions

**New** (from v1's planned work). Rules are made only when people ask for one (§5.3), so many rows
are classified by hand. Suggestions find the patterns among them.

- Group rows set **by hand** by a normalized pattern (counterparty; for transfers and debts the
  longest digit-free chunk of the description). Suggest a rule when at least 3 rows share the same
  result and no existing rule already gives it. With conflicting results for one pattern, suggest
  the majority only if it is at least 75%.
- Also suggest from uncategorized rows that share a counterparty with categorized ones.
- Each suggestion shows the pattern, the result, how many rows set by hand support it, and how
  many unlocked rows it would change now.
- Where it shows: Settings → Rules → Suggestions, and "Needs attention". Not while people choose categories (§5.3).
- "Create" opens the wizard prefilled (so the user sees the preview); "Dismiss" stores
  `(pattern, result)` in a dismissals table so it is never offered again.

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

### 7.12 Counted cash

**New** (owner's wish, 2026-12-17). Nobody remembers every coffee. People say how much there really is, and what is missing
becomes one row.

- `cash_counts` (account, day, amount, the row it made). One count for an account and a day; a second one on the same day
  takes the place of the first.
- **Less than expected**: the row is spending, by default in the seeded category "Cash, not recorded"; people can choose what
  most of it was for.
- **More than expected**: either it came from an own account whose statement is not here yet (default; it counts as
  nothing, like a transfer), or somebody gave it (income).
- **As expected**: the count is kept, without a row.
- **The row follows the count.** Its amount is always what was counted less everything else in the account until the end of
  that day. When a row of that day or before is added, changed or removed (a forgotten payment, a withdrawal that an import
  brings), it is worked out again in the same database transaction. At zero the row disappears; when its sign turns, it
  gets the default of the other case. So the balance after a count is what was counted, whatever comes later.
- The row cannot be edited apart from category, tags and note. Removing it removes the count.
- A payment of the same day counts as one from before the count. The sheet of a payment says when it is a part of what was
  missing.
- Pure function with tests: counts and rows in, rows of the counts out.

---

## 8. Import with column mapping (owner's point 6)

**Changed.** v1 had hard-coded parsers per bank. v2 has **import profiles** that the user can
create and edit in the UI. The column-mapping tool is the same one used for repayment schedules.

### 8.1 Import profile

```text
ImportProfile
  id, household, name                  e.g. "Swedbank CSV", "Revolut CSV"
  file_type                            csv | xls | xlsx | text (pasted)
  encoding                             utf-8 (BOM aware) with fallback, e.g. cp1257
  delimiter                            ; , tab, or auto
  skip_rows, header_row                where the data starts; header optional
  decimal_separator, thousands_separator
  date_format                          e.g. DD.MM.YYYY, YYYY-MM-DD, with optional time
  fingerprint                          header cells or a sniffed pattern used to auto-detect
  row_filters                          e.g. column "State" equals "COMPLETED";
                                       column 2 equals "20" (Swedbank transaction rows)
  special_rows                         e.g. column 2 = "10" → opening balance row;
                                       column 2 = "86" → closing balance row
  columns: role per column
    date | occurred_at | amount | debit | credit | direction (+ which value means "out", e.g. "D")
    fee | currency | counterparty | description | reference | balance_after
    external_id | statement_key | ignore
  amount_mode                          signed | debit/credit columns | amount + direction column
  fee_mode                             separate (balance = prev + amount − fee) | included
  external_id_mode                     column | column + row hash | row hash
  seed_key (optional)                  for seeded profiles
```

- Seeded, **editable** profiles for **Swedbank CSV** and **Revolut CSV** (§10.1, §10.2), added
  to every household (the wizard does not ask about banks). Like rule packs, profiles ship as data
  files, and updated versions are offered, not forced, when the user has edited theirs.
- Formats the mapper cannot express can stay as **code parsers** registered next to the profiles,
  shown in the same list as "built-in format" (e.g. the **Swedbank Life XLS** policy statement,
  §10.3, which has several rows per event). Prefer the mapper whenever it is enough.
- **Duplicates.** `external_id` must be stable across re-imports of overlapping periods. When it
  is a row hash, add an occurrence counter for identical rows within one file (two equal coffees
  on the same day are two rows).

### 8.2 Import flow

1. **Upload** a file or **paste** text.
2. **Detect**: try every profile's fingerprint (and code parsers' `looks_like`). One match: go to
   preview. None or several: ask the user to pick a profile or create a new one.
3. **Map** (new or edited profile): a table of the first rows. The user sets file options at the
   top, then picks a role for each column from a header dropdown. Rows that fail to parse are
   highlighted with the reason. The parsed result updates live under the table. Save the profile.
4. **Preview**: period, number of rows, new vs duplicates, ignored rows, opening and closing
   balance if known, the suggested account (from the statement key or the profile's last account).
5. **Account**: pick or confirm; "create account" inline if missing.
6. **Import** (pipeline below) and **result**.
7. **History**: every batch with file name, profile, account, date range, counts and **undo**.

### 8.3 Shared column-mapping component

One component, used by both:

- **Statement import** (roles from §8.1).
- **Repayment schedule** (roles: due date, balance, principal, interest, fee (any number of
  columns, e.g. contract fee and VAT), total, ignore).

Shared behaviour:

- **Guess** a role for each column before the user touches anything (v1's schedule heuristics,
  §10.7, are a good start).
- Split rows into cells: tab or `;`, else 2+ spaces, else by amounts (PDF copies with single
  spaces).
- Show the parsed rows live; mark unparseable cells.
- Remember the mapping (statement: as a profile; schedule: per lender, idea).

### 8.4 Import pipeline

**Keep** the order:

1. Parse with the profile (or code parser).
2. Skip duplicates by `(account, external_id)`.
3. On the account's first import, set the opening balance from the statement.
4. Run classification rules on the new rows (§7.1), including debt rules.
5. Match transfers and complete one-sided transfers (§7.2), replace mirrors (§7.3), send withdrawals to their wallets
   (§7.2) and work out the rows of cash counts again (§7.12).
6. Run series rules.
7. Reconcile: compare the computed balance with the statement's closing balance; show the
   difference if any.
8. Suggest reallocations (§7.4) and series (§7.6) for "Needs attention".

Undoing a batch deletes its rows, unlinks transfers (an other leg that Moneta had joined becomes a plain payment again,
one that people had joined becomes one-sided), brings back mirrors that its rows had replaced, and deletes transfers
that lost all legs.

### 8.5 Bank connection (optional, M13)

**New.** A person connects their own bank accounts, and new payments arrive by themselves. It is off until somebody sets
it up, and files keep working for everybody. Why this way and not another, and the results of a trial with Swedbank and
Revolut: [open-banking.md](open-banking.md).

**How it works.** Banks let only licensed companies in. **Enable Banking** (Finland) is one, and private people may use it
free of charge for their own accounts. Each adult registers there, links their accounts and gives Moneta their application
id and key. One key for all families is not allowed, so the access belongs to a **person**, not to the household. Data goes
from the bank through Enable Banking to this PC; Moneta has no server in between. Moneta asks only to read, never to pay.

**Settings → Bank connections** lists each person's banks: their accounts, the last update, until when the bank agreed,
"Update now", "Connect again" and "Disconnect" (the payments stay).

**Setting it up**, a wizard with pictures in three languages:

1. What it does, and that the data passes through a company in Finland. Nothing is sent before the person agrees.
2. Register at Enable Banking, link the accounts there, add the application id and the key file.
3. Choose the bank: all that Enable Banking has for Latvia. Those nobody has tried with Moneta say so.
4. Log in at the bank and agree.
5. Match each account of the bank with one in Moneta, or make a new one. The IBAN is the statement key (§4.3), so a known
   account is preselected.
6. Preview of the first reading (§8.2), then import.

**Coming back from the bank.** Enable Banking sends the browser only to `https://` addresses, and Moneta has none. So it
goes to a small static page on GitHub Pages that sends it on to Moneta with the one-time code. The page stores nothing and
sends only to this PC (`127.0.0.1` or `localhost`; the port comes in `state` and must be a number). Moneta accepts the code
only with the `state` it made for this login, once. If the page does not work, people copy its address into Moneta.
Connecting works only on the PC, not on a phone.

**The first reading** starts a few days before the last imported payment of the account and leaves out what is already
there, compared by day, amount and text (the ids of files and of the bank differ). An account without payments gets as much
as the bank gives, usually 90 days; its opening balance is the bank's balance minus these payments, and can be corrected.

**Updates.** Once a day while Moneta runs (on after connecting, can be switched off), and with "Update now". Only the first
reading has a preview; later ones go through the pipeline of §8.4 at once. Each is a batch with undo. **Undoing one pauses
the automatic updates of that account** until somebody starts them again, otherwise the payments would be back tomorrow.

**One source for each account**: files or the bank. A file for a connected account is not imported; Moneta explains why and
how to change to files.

**What the data needs** (from the trial):

- Only booked payments, and none of 0.00 (Revolut sends card checks as payments).
- `external_id` is Enable Banking's `entry_reference`. A payment with a new id that looks exactly like a known one is asked
  about, not added.
- Swedbank often leaves the name of the other side empty: take it from the description, as it stands in the file.
- Revolut's day is the day of paying, like in its file (§10.2).
- The currency of an account can be `XXX` ("no single currency"): use the one of the payment.
- The balance is compared only with a *booked* balance. Revolut sends only the available one, which can differ.

**When the bank's consent ends** (after 180 days at most), Moneta says it 14 days before: "Swedbank needs your confirmation
again", with a button. It also says when updates fail, when the bank's limit for the day is reached (about four readings
without the person), and what to do.

**The key** opens somebody's bank history. It is encrypted for this Windows user (DPAPI) in a file of its own, never in
the database, backups or logs. On a new PC, or after restoring a backup there, people add it again.

---

## 9. Platform

### 9.1 Stack (chosen: Go backend, React UI, one .exe)

The backend is rewritten in **Go** so the whole app is a single Windows program with the UI built
in. The library choices below are proposals; swap any of them if something fits better.

| Part | Choice | Why |
| --- | --- | --- |
| Language | Current stable Go | One static .exe, fast start, easy cross-compiling |
| HTTP | `net/http` (method + path patterns) with **Huma** for the API | Huma generates an OpenAPI spec from Go types, so the UI's TypeScript types are generated, not hand-written |
| Database | SQLite, WAL mode, driver `modernc.org/sqlite` | Pure Go, no C compiler (CGO) needed, so Windows builds are simple |
| Queries | **sqlc** (SQL in `.sql` files → typed Go code) | Plain SQL, checked at build time, no ORM magic |
| Migrations | **goose**, SQL files embedded in the .exe | Runs on start; supports Go migrations for data moves |
| Sessions | `alexedwards/scs` with a small store of our own; `x/crypto/bcrypt` | Simple, well known; the database keeps only an HMAC of each session token, keyed with `secret.key` |
| Text decoding | `golang.org/x/text/encoding/charmap` (Windows-1257 for Swedbank) | Standard |
| Spreadsheets | excelize (`.xlsx`); an `.xls` reader to be tested (§10.3) | |
| Tray icon | `fyne.io/systray` | Pure Go on Windows |
| Logs | `log/slog` to a rotating file (lumberjack) | Never log personal data |
| Frontend | React, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, TanStack Query, i18next, Recharts through shadcn charts | Same as v1, it worked. TanStack Router for typed routes. Consider react-hook-form + zod for the wizards |
| Tasks | `Taskfile.yml` (go-task) for the whole repo; pnpm for the web app | Works the same on Windows, macOS and Linux, unlike make |

Repository layout (proposal):

```text
cmd/moneta/            main.go: flags, data folder, tray, starts the server
internal/
  api/                 HTTP handlers (thin: validate, call a service, respond)
  service/             business logic: imports, rules, matching, payoff, recurring, forecast
  importer/            statement and schedule parsers (pure functions, no database)
  store/               sqlc queries and generated code
  migrations/          goose SQL files (embedded)
  packs/               rule packs and import profiles as JSON (embedded)
  bankdata/            client of Enable Banking (M13)
  update/              update check and installer download
  backup/              snapshots, rotation, restore
web/                   React app; `vite build` writes web/dist
web/dist → embedded    with //go:embed, served by the Go server
installer/             Inno Setup script
testdata/              fake statements, fake databases from older releases
.github/workflows/     CI and release
```

### 9.2 UI conventions (Keep)

- shadcn/ui components only; compose them in `components/`, do not edit the generated ones.
- Theme tokens (`bg-background`, `text-muted-foreground`, `text-positive`, `text-negative`,
  `warning`), light and dark. Charts use a fixed categorical palette `--series-1..8`, assigned by
  entity in a fixed order, one y-axis per chart, and every chart has a table view.
- Money via `formatMoney(cents)`; dates via shared formatters in the UI language's locale
  (en-GB / lv-LV / ru-RU). Never a fixed locale.
- Pickers use the shadcn combobox, also on phones, never a native select; categories use the wide
  one (§6.4); months use a month-picker popover, never `<input type="month">`.
- Confirmations use an AlertDialog, never `window.confirm`. Notifications use toasts
  (sonner): a soft green, red or amber surface with an icon in the full colour for success, errors
  and warnings, plain for the rest.
- Page content is left-aligned next to the menu (max width 100rem).
- Colours come from one palette (`web/src/palette.css`, shown in Storybook under Directions/Palette):
  named families with the same steps, plus the eight category colours. Nothing else defines a colour.
- Look ("Aura"): a soft light behind every page, which takes the colour of the category the page is
  about (`--tint`), and the font Geologica. The menu and one panel per page are glass (`glass`);
  nothing inside a panel is a box of its own: space and headings divide it. With the transparency
  effects of Windows turned off, surfaces are solid and the light is off.
- The API client and its types are generated from the server's OpenAPI spec
  (`openapi-typescript` + a small fetch wrapper); never hand-write API types.

### 9.3 How the UI is built and how the app runs

**Build.** `vite build` turns the React app into static files in `web/dist`. The Go program
embeds that folder (`//go:embed`), so the .exe contains the whole UI. The Go server answers
`/api/...` itself and serves every other path from the embedded files, falling back to
`index.html` for the React routes.

**Install.** The user downloads `Moneta-Setup-x.y.z.exe` from GitHub Releases. The installer
(Inno Setup):

- installs **per user**, to `%LOCALAPPDATA%\Programs\Moneta\`, so it needs no admin rights and
  updates need no admin prompt;
- adds a Start-menu shortcut, and optionally a desktop shortcut and "start with Windows";
- starts the app when it finishes.

**Run.** Starting `moneta.exe`:

1. **One copy only.** If the app is already running, the new copy just opens the browser to it
   and exits (a Windows named mutex, or a lock file in the data folder).
2. Opens the data folder (§9.4) and makes a backup if a migration is pending, then runs the
   migrations.
3. Starts the HTTP server on `127.0.0.1`, on a fixed default port (for example `47800`). If that
   port is taken by another program, it picks a free one and remembers it in `settings.json`.
4. Adds a **tray icon** with the menu: Open Moneta, Phone access on/off, Open data folder,
   Check for updates, Quit.
5. Opens the default browser at `http://127.0.0.1:<port>/`. The first time, the first-run wizard
   shows (§3.1).

The .exe is built as a Windows GUI program (`-ldflags -H=windowsgui`), so no console window
appears. A daily background job makes the automatic backup.

**Phone access** (off by default). Switching it on in the tray or in Settings makes the server
listen on the home network too, and shows the address to type on the phone (and a QR code).
Windows asks once to allow the app through the firewall. Phones always need the login.
Settings tell people beforehand that Windows will ask, show the steps on the phone, and say what is in the way: no
network, a network that Windows calls public, or a firewall that lets nobody in. It can be turned off only on the PC.
Repeated wrong passwords have to wait.
Never listen on the network without the user's choice, and never offer remote access.

**Native window** (idea). If a browser tab does not feel like an app, a WebView2 window can be
added later (Wails, or a WebView2 wrapper) around the same server and UI. Nothing else changes.

**Developer mode.** `moneta.exe --dev --data-dir ./data` (or `task dev`) runs from the terminal
with logs in the console. The repo's `./data` is git-ignored.

### 9.4 Where the data lives and how updates keep it

**Data folder**: `%LOCALAPPDATA%\Moneta\` (for example
`C:\Users\<name>\AppData\Local\Moneta\`), separate from the program folder:

```text
moneta.db (+ moneta.db-wal, moneta.db-shm)   the database
backups\moneta-YYYYMMDD-HHMMSS-<reason>.db   snapshots (auto, manual, pre-update, pre-restore)
logs\moneta.log                              rotating log, no personal data
secret.key                                   session secret, created on first start
settings.json                                port, phone access, backup folder, last update check and its result
bank-keys\                                   keys of the bank connections, encrypted for this Windows user (M13)
```

- Not in the program folder, so updates and reinstalls never touch it.
- Not in Roaming or a OneDrive folder: a live SQLite database must not be synced while open.
  The **backup folder** can be moved to Documents or OneDrive, because snapshots are finished
  files (Settings → Backups).
- `--data-dir` overrides the location (developer mode, tests). (idea) A "portable" mode: a
  `data` folder next to the .exe is used if it exists.
- The uninstaller asks whether to delete the budget data too; the preselected answer is No.
- Moving to a new PC: download a backup, install there, choose "Restore from a backup file" in
  the first-run wizard.

**Backups** (**Keep** the v1 behaviour): `VACUUM INTO` (a consistent copy even while the app
runs), validation by opening the copy, rotation (14 daily, 8 weekly, those before an update or a
restore for 90 days, manual ones until people delete them), restore with a pre-restore copy and then migrations.

**Updates**:

1. The app checks the GitHub Releases API at most once a day (and on "Check for updates").
   This needs a **public** repository; the check sends no personal data. Only builds made by the
   release workflow know their repository; all others never check.
2. When a newer version exists, the UI shows "Version x.y.z is available" with its release notes in
   the user's language (the release's `whatsnew.json`).
3. "Update now" downloads the installer to a temp folder and checks its SHA-256 against the
   release's checksum file (and its signature, if signed). It then starts the installer in silent
   mode and quits the app.
4. The installer replaces the program files and starts the app again.
5. On start the app sees a pending migration, makes a `pre-update` backup, migrates, and shows
   "What's new" once (see the update wizard below).

Safety rules:

- The database stores its schema version. An older app that finds a newer schema refuses to
  start and says "Please install the latest version" (no downgrades).
- If a migration fails, the app restores the `pre-update` backup and shows the error with
  "Send this to the developer" text (no personal data in it).
- A downloaded installer that fails its checksum is deleted and never run.

**Update wizard: "What's new"** (optional; build it when updates start to need it, but keep the
two foundations below from M0 so it can be added at any time):

- *Foundation 1:* each user has a `last_seen_version` (stored in the database, set at login).
  It costs nothing and tells the app what each person has not seen yet. Track it per user, not
  per install: the partner who logs in from a phone a week later should see it too.
- *Foundation 2:* release notes ship **inside the app** as data, one entry per version, in all
  three languages (e.g. `internal/whatsnew/1.4.0.json`), not only on GitHub. Then the app can
  show them offline, in the user's language, for exactly the versions they skipped.

What the wizard can do, from simple to rich:

1. **Notes only**: after an update, a dialog lists what is new in every version since
   `last_seen_version`, newest first, in plain words with an optional screenshot each.
   "Got it" saves the version. Several skipped versions merge into one list.
2. **Highlights with "Show me"**: an entry can link to a screen ("Debts now have their own page
   → open"), optionally with a short tooltip tour of the new feature.
3. **Steps that ask something**: an entry can carry an action the user confirms or skips, for
   changes that need a choice rather than a silent default, for example:
   - "The Latvian shops pack has 6 new rules: review and add" (§7.1);
   - "New setting: start with Windows? Yes / No";
   - "Your Swedbank import profile has an update; you edited yours: keep yours / take the new
     one" (§8.1);
   - a data change that needs the user, e.g. "pick the payday income" when a feature needs it.
   Each step is skippable; a skipped step stays available in "Needs attention" (§6.2).
4. **Always reachable**: Settings → About shows the version, "What's new" for all versions, and
  "Check for updates".

Rules: never block the app (closing the wizard is always allowed); never change data without the
user's confirmation in a step; the wizard is the same component as the first-run wizard (§3.1),
so both look and behave alike. Migrations still do all required data changes on their own; the
wizard only covers choices.

### 9.5 Releases and code signing

- **Versioning**: semantic versions, git tags `v1.2.3`. The version is built into the .exe
  (`-ldflags -X main.version=...`) and shown in Settings. The GitHub repository is built in the same
  way.
- **GitHub Actions** on every push / pull request: Go tests, `go vet`, golangci-lint, web lint,
  type check, unit tests and build, and Playwright against the built .exe.
- **On a version tag**, on a Windows runner:
  1. build the web app;
  2. `go build` for `windows/amd64` (and, optionally, `windows/arm64`), with the UI embedded;
  3. sign the .exe (if signing is set up);
  4. build the installer with Inno Setup and sign it;
  5. write `checksums.txt`;
  6. install the previous release, update it with the new installer and check the data is kept;
  7. create the GitHub Release with the installer, `checksums.txt`, and the release notes as text
     and as `whatsnew.json` (both from `internal/whatsnew/notes/<version>.json`).
- **Signing**: without it, Windows SmartScreen warns "Windows protected your PC" and the user must
  click "More info → Run anyway". Options:
  - **SignPath Foundation**: free for open-source projects (needs a public repo with an
    open-source license);
  - **Azure Trusted Signing** (about $10 a month; check that individuals in Latvia are accepted);
  - a classic code-signing certificate (expensive, needs a hardware token or cloud key);
  - no signing at first, with a picture in the download page showing how to get past the warning.
- (idea) Later: publish to **winget** so `winget install Moneta` and `winget upgrade` work too.

### 9.6 Development and testing

**Daily work** (`task dev`): the Go server with live reload (e.g. `air`) on port 8080 and Vite's
dev server on 5173, which forwards `/api` to Go. Open `http://localhost:5173`. `task check` runs
every test; CI runs the quick part of it on a push (no stories, end-to-end tests or installer), a release all of it.

**Storybook** (`task storybook`) shows every component, block and page on its own with made-up data.
New pages are designed there first, before the functions behind them exist.

**Test levels**:

| Level | Tool | What |
| --- | --- | --- |
| Unit (Go) | `go test`, table-driven tests | Importers (golden files: fake statement → expected rows), rules engine, matching, payoff simulation, recurring detection, forecast, display names |
| API (Go) | `httptest` + a temporary SQLite file per test, with real migrations | Every endpoint, household isolation, error messages in all three languages |
| Migrations and updates (Go) | Fake databases created by each released version, kept in `testdata/db/v1.2.0.db` | The new version opens each old database, migrates it, and the key numbers (balances, counts, rules) are unchanged. This is how "updates never lose data" is tested |
| Components (web) | Storybook stories run as tests (Vitest in Edge, fake API), Vitest + React Testing Library for logic | Every component, block and page in each of its states, in light and dark, with an accessibility check; the wizard steps, the column mapper, the category picker, money and date formatting |
| End to end | Playwright against the built .exe with a temporary data folder | First-run wizard → import a fake statement → categorize with the wizard → rule created → dashboard numbers; at desktop and phone widths, light and dark |
| Installer smoke test (`task smoke`, Windows) | Node script (`installer/smoke.mjs`) | Install an old version silently, add data through the API, update from inside the app, run the installer over the running app, uninstall; the data is still there after each step. A release also does this from the previous release |

A `moneta demo` command fills a database with fake data. Use it for screenshots, manual testing
and making the old-version test databases. Real statements are never used in tests.

---

## 10. Reference: domain knowledge from v1

Keep this knowledge even if the code is new.

### 10.1 Swedbank CSV (seeded profile)

- `;`-separated, UTF-8 with BOM (fall back to cp1257), decimal comma.
- The header language varies (LV / EN / RU), so map columns by **position**, not by name.
- Column 0 is the account IBAN (statement key). A row-type column: `10` opening balance, `20`
  transaction, `82` turnover, `86` closing balance.
- A `D` / `K` column gives the direction (`D` = money out).
- The archive code is **not unique** (a loan's principal and interest rows share it), so
  `external_id` = row hash, like every other format (the archive code is one of the cells).
- Loan rows: `Aizdevuma pamatsumma: <ref>` (principal), `Uzkrātie procenti: <ref>` (interest).
  In v2 these become seeded debt rules "by reference" (§7.1).

### 10.2 Revolut CSV (seeded profile)

- `,`-separated, dot decimals.
- Only rows with `State = COMPLETED` count.
- The day of a payment is its **Started Date**, the day of paying. A bank connection (§8.5) gives the same day; "Completed
  Date" is usually one day later. The order of the balances follows "Completed Date".
- `Fee` is a separate column; balance = previous balance + Amount − Fee.
- No row id: `external_id` = hash of the row (+ occurrence counter).

### 10.3 Swedbank Life Insurance XLS (code parser)

- An investment policy statement (e.g. a child's savings), an old binary `.xls` file. One row per
  fund per event. Go has only a few, little-maintained `.xls` readers: test one with a real file
  early in M2. Fallback: ask the user to save the file as `.xlsx` (read with excelize) or CSV.
- Only rows with a "Līguma naudas plūsma" (contract cash flow) become transactions:
  - "Iemaksa" (payment in): pairs with the bank's "Apdrošināšanas maksājums" row as a transfer.
  - The summary fee rows: insurance → "Insurance"; administration and guarantee → bank fees.
- Per-fund rows are skipped and kept in `raw.funds`.
- The account balance is therefore cash paid in minus fees, not the funds' market value.
  (idea) Record the market value as a separate "valuation" so the pot can show both.

### 10.4 Seeded categories

Sub-categories are written as `Parent › Child`.

Spending:

| English | Latvian | Russian |
| --- | --- | --- |
| Groceries | Pārtika | Продукты |
| Housing | Mājoklis | Жильё |
| Housing › Utilities | Komunālie maksājumi | Коммунальные услуги |
| Housing › Rent / mortgage | Īre / hipotēka | Аренда / ипотека |
| Housing › Repairs | Remonts | Ремонт |
| Transport | Transports | Транспорт |
| Transport › Fuel | Degviela | Топливо |
| Transport › Parking | Autostāvvietas | Парковка |
| Transport › Car maintenance | Auto apkope | Обслуживание авто |
| Transport › Public transport | Sabiedriskais transports | Общественный транспорт |
| Phone and subscriptions | Sakari un abonementi | Связь и подписки |
| Phone and subscriptions › Phone | Telefons | Телефон |
| Phone and subscriptions › Internet | Internets | Интернет |
| Phone and subscriptions › Subscriptions | Abonementi | Подписки |
| Health | Veselība | Здоровье |
| Health › Pharmacy | Aptieka | Аптека |
| Health › Doctors | Ārsti | Врачи |
| Insurance | Apdrošināšana | Страхование |
| Children | Bērni | Дети |
| Cafes and restaurants | Kafejnīcas un restorāni | Кафе и рестораны |
| Entertainment | Izklaide | Развлечения |
| Clothing | Apģērbs | Одежда |
| Beauty and care | Skaistumkopšana | Красота и уход |
| Home and household | Mājsaimniecība | Дом и быт |
| Gifts | Dāvanas | Подарки |
| Cash withdrawals | Skaidras naudas izņemšana | Снятие наличных |
| Cash, not recorded | Skaidra nauda, nav pierakstīta | Наличные, не записано |
| Bank fees | Bankas komisijas | Банковские комиссии |
| Debt interest | Parādu procenti | Проценты по долгам |
| Taxes and fees | Nodokļi un nodevas | Налоги и пошлины |
| Other | Cits | Прочее |

Income:

| English | Latvian | Russian |
| --- | --- | --- |
| Salary | Alga | Зарплата |
| Benefits | Pabalsti | Пособия |
| Refunds | Atmaksas | Возвраты |
| Savings interest | Noguldījumu procenti | Проценты по вкладам |
| Other income | Citi ienākumi | Прочие доходы |

### 10.5 Rules for the first packs (all optional and editable)

Text "contains", case-insensitive, on counterparty + description. Tuned to Latvian merchants.
Split them into packs (§7.1): the Swedbank rows (loans, fees, Krājrīks, "starp saviem kontiem",
insurance payments), the Revolut rows ("to / from investment account", "to / from savings"), and
"Latvian shops and services" for the rest.

| Target | Patterns |
| --- | --- |
| Debt interest (by reference) | uzkrātie procenti |
| Debt principal (by reference) | aizdevuma pamatsumma |
| Bank fees | komisija, pamata komplekta, mēneša maksa, kartes maksa, administratīvie izdevumi |
| Cash withdrawals | naudas izsn, cash withdrawal, atm withdrawal |
| Groceries | maxima, rimi, lidl, elvi, top!, mego, aibe, spar, coop, citro, nelda, iecenu delikat |
| Fuel | circle k, neste, virši, viada, kurši, "dus ", gotika, astarte |
| Parking | mobilly, europark, rīgas satiksme stāv, parking |
| Public transport | bolt, rīgas satiksme, pasazieru vilciens, forus, citybee |
| Car maintenance | auto precu, autoprecu, riepu, csdd tehn, autoserviss |
| Phone | bite latvija, "bite ", lmt, tele2, "tet " |
| Subscriptions | apple.com/bill, spotify, netflix, youtube, google, claude, openai, microsoft, disney |
| Utilities | enefit, latvenergo, elektrum, rīgas ūdens, gaso, eco baltia, clean r, namu pārvald, dzīvokļu |
| Repairs | depo, optimera, ksenukai, buvmaterial, būvmateriāl, k-rauta, ligo- |
| Insurance | insurance, apdrošin, mans.if.lv, balta, ergo insurance, gjensidige, compensa, "bta ", dzīvības apdrošināšan; equals "card payment: if" |
| Pharmacy | apotheka, aptieka, benu, euroaptieka |
| Cafes and restaurants | coffee, kafe, cafe, kafejn, kebab, street food, taco, pizza, mcdonald, hesburger, lido, wolt, restor, bistro |
| Entertainment | steam, valve, wargaming, apollo kino, forum cinemas, playvibe, playstation, nintendo, kino |
| Clothing | h&m, zara, lindex, reserved, sportland, decathlon, pepco |
| Gifts | flowers, flowerful, florely, ziedi, puķ |
| Taxes and fees | valsts kase, valsts budžets, (vid), csdd, nodoklis no noguldījuma |
| Savings interest (in) | depozīta procentu |
| Salary (in) | darba alga, alga par, salary |
| Benefits (in) | vsaa, pabalsts |
| Transfer (one-sided, own untracked account) | starp saviem kontiem, krājrīk, iemaksa krājrīkā, to investment account, from investment account, to savings, from savings, krājkont, ieguldījums fondā |

Income rules apply to incoming rows only. In v1 every pattern with Latvian letters also had an
ASCII twin (krājrīk / krajrik); with diacritic-insensitive matching (§7.1) one is enough.

**Transfer keywords** used by auto-matching (§7.2): starp saviem kontiem, krājrīk, top-up,
topup, deposit, transfer, pārskaitījums, iemaksa, papildin, own account.

### 10.6 Recurring detection parameters

| Cadence | Typical gap | Tolerance | Step |
| --- | --- | --- | --- |
| weekly | 7 days | ±2 days | 7 days |
| every 2 weeks | 14 days | ±3 days | 14 days |
| monthly | 30 days | ±5 days | 1 month, same day of month |
| every 2 months | 61 days | ±7 days | 2 months |
| quarterly | 91 days | ±10 days | 3 months |
| every 6 months | 182 days | ±14 days | 6 months |
| yearly | 365 days | ±20 days | 1 year |

- At least 3 payments, one per group per day.
- At least 75% of the gaps fit 1× or 2× the period (a skipped period counts as fitting).
- Active while the last payment is less than two periods old.
- Amounts more than 5% apart are shown as "about €X".
- Group key: counterparty + description with digit-bearing tokens removed; loans by contract
  number.

### 10.7 Repayment schedule guessing (v1 heuristics)

- Rows are lines with a date; cells after the date are split as in §8.3.
- The balance column must mostly go down.
- A dated header line with no amounts is not a row.
- Without a balance column: the column that keeps falling is interest; the largest remaining
  column is principal.
- Principal may be derived as total − interest − fees; the balance from the remaining principal.
- Rows that pay nothing are dropped.
- A column that always equals another plus the interest is the total, the other one the principal.
- **Spaces** (schedules only, never statements): schedules copied from a PDF separate the columns and
  the thousands with spaces (`15.11.2025 12 640.00 182.50 47.50 0.00 0.00 230.00`). With tabs, or
  gaps of two or more spaces on most dated lines, those gaps split the columns. Otherwise a line is
  read from left to right: an amount is 1–3 digits, any number of "space + 3 digits", then `.` or
  `,` and two digits; anything else is cut at spaces. A whole number directly before an amount whose
  whole part has exactly 3 digits joins it (`30 230.00`); the column preview shows it. Guessed when
  the text has no tab, no `;`, commas only as decimals, and amounts on at least two dated lines. A
  header line whose words do not match the cells is left out of the guess; the numbers decide.

---

## 11. Milestones

Each milestone ends with something usable and is demoed at desktop and phone width. Order and
scope can change. The size is a rough guess (S / M / L).

**Done means** (for every milestone and feature, from v1's planned work):

- Backend tests for each behaviour (fake fixtures only), household isolation included.
- The full check (lint, tests, build) passes.
- Screens checked at desktop and phone width, in light and dark themes.
- Every string in `en`, `lv` and `ru`.
- The project's agent guide (AGENTS.md or similar) and README describe the new behaviour; this
  spec is updated where the build changed the plan.

**Where v1's planned work went:**

| v1 planned item | Here | Milestone |
| --- | --- | --- |
| 1. Cash-flow forecast (card built; view and discretionary estimate not) | §6.12, §7.7 | M8 |
| 2. Debt progress: actual vs plan, one-off extra payment | §6.7, §7.5 | M6 |
| 3. Price changes in recurring payments | §6.9, §7.6 | M7 |
| 4. Tags | §7.9, §6.13 | M11 |
| 5. Rule suggestions | §7.10, §6.6 | M8 |
| 6. Latvian tax refund report | §7.11, §6.14 | M12 |

### M0 Foundation (M)

The install-and-update path is built **first**, so every later milestone ships through it and
the "updates keep data" promise is tested from day one.

- Repo layout (§9.1), Taskfile, `task dev`, `task check`, CI.
- Go server with the embedded React UI, OpenAPI → generated TypeScript client.
- Data folder (§9.4), SQLite, goose migrations on start with a pre-migration backup, schema
  version check, session secret, logs.
- Login, logout, password change; a minimal first-run step (language + first user); the full
  wizard comes in M1.
- Layout: menu, header, preferences (language, theme), i18n en/lv/ru, formatters.
- Tray icon, single instance, browser opening, port choice.
- Release workflow: installer, checksums, GitHub Release; in-app update check and install
  (§9.4, §9.5); the installer smoke test.
- Foundations for a later "What's new" update wizard: `last_seen_version` per user, and release
  notes as in-app data in all three languages (§9.4). The wizard itself is optional.
- Empty pages for every section.

**Done when** a non-technical person can download the installer, start the app, create a login,
and later install v0.0.2 over it without losing anything.

### M1 People and accounts (S)

- Persons and users; Settings → Members.
- The full **first-run wizard** (§3.1): language, restore-or-start, household and first user,
  people, banks, accounts. (The rule-pack step is wired in when packs exist, M4; until then
  it is hidden.)
- Accounts with owner, bank, type, optional label, opening balance, archive; display name
  (§4.2) with collision warning; account groups (§4.4).
- Balance computation.

**Done when** accounts show as "Owner Bank Type" everywhere and collisions need a label.

### M2 Import engine and profiles (L)

- Column-mapping component (§8.3).
- Import profiles: create, edit, auto-detect; Swedbank CSV and Revolut CSV profiles as data
  files, added to every household.
- Code-parser slot; Swedbank Life XLS parser (test a Go `.xls` reader on a real file first;
  §10.3).
- Import flow (§8.2): preview, account choice with statement keys, de-duplication, opening
  balance, reconciliation, history, undo.
- Fake fixtures and tests for each format that check the balance reconciles.

**Done when** the owner can import real Swedbank and Revolut files without code changes, and a
new bank's CSV can be mapped in the UI.

### M3 Transactions and categories (M)

- Categories (seeded, tree, en/lv/ru names, icon, colour) and Settings → Categories.
- Transactions page: filters, search, paging, wide category picker (§6.4), row detail with raw
  data and provenance, notes.
- Manual categorization (locked).
- Month summary beside the transactions (§5.2; needed to see that categorization works).
- Payments in cash, written down by hand (§5.5).

**Done when** a month of imported rows can be categorized by hand on a phone without friction.

### M4 Rules engine and the wizard (L)

- Rule model with condition groups, position order, account limit, two dimensions (§7.1).
- **Rule packs** (§7.1): pack files, the first-run wizard step, Settings → Rules → "Add rule
  pack", new pack versions offered in "Needs attention", `seed_key` so deleted rules stay deleted.
- Preview endpoint over the last 1000 rows; apply endpoint.
- The wizard page (§5.4) with the **category** action; opening it from the "…" menu and the detail of a
  row (§5.3).
- Settings → Rules: list with counts, reorder, enable, edit through the wizard, delete with a
  choice, "Apply all rules" with a preview.
- Rule ↔ transaction links in both directions.
- Rules run on import.

As built: there are no condition groups (several words in one condition are "any of them", §5.4), and the account
limit is a condition like the others. The packs carry only rules that give a category; those of transfers and debts
(§10.5) join with M5 and M6. New rules of a pack are offered in Settings → Rules until "Needs attention" exists (M8).
Every change of rules can be undone, the newest one of a household.

**Done when** every classification change can be traced to a rule or a manual choice, and a new
rule's effect is visible before it is saved.

### M5 Transfers and savings (L)

- Transfer model, auto-matching, completing one-sided transfers, learned aliases.
- Marking a payment as a transfer (§5.3) and the wizard action **Transfer** (own accounts and savings).
- Mirror legs and their replacement by real statement rows.
- Reallocations (§7.4): by account groups, chained-move suggestions, manual switch.
- Cash withdrawals as transfers to a wallet (§7.2), and counting the cash (§7.12).
- Savings page (per year, per month, per person, share of income).

**Done when** a move from one person's pot to the other's does not change the savings figures,
a pot without statements still shows the right balance, and a withdrawal that is imported after the cash was counted does not
change what was counted.

### M6 Debts (L)

- Debts with estimated balance; debts overview with the payoff plan (§7.5).
- Debt page (§6.7): overview chart, schedule (import through the mapper, inline edit), payments
  matched to the schedule, rules.
- **Payment of a debt** for one payment and as an action of the wizard, including "by contract number"; seeded
  Swedbank loan rules; unknown numbers on the debts overview, later also in "Needs attention".
- Progress vs plan: plan snapshots, ahead / behind, interest paid, milestones, one-off extra
  payment what-if (§7.5).

**Done when** each debt has its own page where the schedule can be imported, edited and compared
with actual payments, and the overview says whether the plan is on track.

Tests to carry over from v1's plan: a snapshot is written on save, not on preview; actual
principal above plan → ahead; a lump sum reduces months and interest, and zero changes nothing;
interest paid counts only that year's interest rows.

### M7 Recurring series (M)

- Series model, series rules (several for one series), manual membership.
- Wizard action **Recurring payment**.
- Recurring page with month status; suggestions from detection; dismissals.
- Income series (salary), with the payday series choice.
- Changes: price up / down with "expect the new amount", probably stopped (§7.6).
- Debts in the month, from their payment and schedule.

**Done when** a payment whose text changed over time is shown as one series with the right
status, and a price rise is reported once.

Tests to carry over: 9.99 ×6 then 12.99 ×2 → one change with the right date; a one-off higher
payment in the middle → no change; a change under the threshold → none; a loan with a schedule →
never.

### M8 Dashboard and forecast (M)

- Dashboard cards (§6.2), "Needs attention" list.
- Cash-flow forecast (§7.7): card and forecast view (§6.12), include-in-forecast switch.
- Rule suggestions (§7.10), with dismissals.

**Done when** the dashboard answers "how much is free until payday" and "what needs my
attention".

Tests to carry over: with a fixed "today", an unpaid monthly bill is in the events and a paid one
is not; a loan with a schedule uses its instalment; a one-off incoming transfer is not income;
start + events add up to the last day's balance. Rule suggestions: 3 rows set by hand → suggested,
2 → not; an existing rule that already gives the result → not; dismissed → never again.

### M9 Backups, phone access, polish (M)

- Backups: daily snapshot, rotation, manual, download, restore, backup folder choice, restore
  from the first-run wizard; Settings → Backups and General (§6.11).
- Phone access on the home network: switch, firewall prompt, address and QR code (§9.3).
- Start with Windows.
- (optional) The update wizard, level 1 or 2 (§9.4); levels 3–4 when a release needs them.
- Code signing, if chosen (§9.5).
- Performance check with several years of rows; phone-width review of every screen (done in Storybook; a check keeps it).

**Done when** the app survives a backup, a restore on another PC, and a day of use from a phone
on the home Wi-Fi.

### M10 (optional) Move data from v1 (M)

Can be done any time after M7.

- Option A: re-import the original statement files (they are kept) and rebuild rules with the
  wizard. Simple, loses manual categories.
- Option B: a one-off import (e.g. "Restore from v1 database" in the first-run wizard, or a
  `moneta import-v1 <file>` command) that reads the v1 SQLite database and copies households, users,
  accounts (owner, bank, type; drops name and IBAN, maybe keeps the old name as the label when
  needed), categories, rules (as ordinary rules), transactions with their categories and lock
  flags, transfers, mirrors, debts and schedules, and payoff settings. Recurring overrides
  become series suggestions.

### M11 Tags (M)

- Tags, transaction tags, rule `add_tags`, bulk tagging, filter, Settings → Tags, tag report
  (§7.9).

**Done when** "how much did the vacation cost" is one click.

Tests: CRUD and household isolation; a rule's tag applied on import and on "apply"; the report
leaves out transfers and adds up.

### M12 Tax refund report (M)

Builds on persons (M1), savings (M5) and optionally tags (M11).

- What a category, an account and a payment count as (seeded for categories), for whom, limits by year, report and CSV
  (§6.14, §7.11).

**Done when** next year's declaration can be filled from the report.

Tests: pay-ins to a pension pot count for the pot's owner, and only once; a category without a kind is
left out; a choice for one payment wins over its category; refunds reduce the total; limits apply per person and per year;
donations use the limit first; what is over it counts in the next three years and then is gone; the CSV totals match
the screen.

### M13 (optional) Bank connection (L)

Needs the import (M2), "Needs attention" (M8) and the daily job and backups (M9). **Before any code**, Enable Banking has
to confirm that an app like Moneta may work this way (§12 question 19). If they say no, this milestone is dropped.

- Screens in Storybook first: Settings → Bank connections, the setup guide with pictures, matching accounts, the states
  (never connected, ends soon, ended, failed, paused).
- Client of Enable Banking as a package of its own, tested against a fake server.
- Keys encrypted on this PC; the page on GitHub Pages, with copying the address as a backup.
- First reading with a preview and the check against what was imported from files.
- Updates: daily and by hand, batches with undo, pause after an undo, one source for each account.
- Messages in "Needs attention": the bank's consent ends, updates fail.

Not in it: payments, loans and Swedbank Life (files stay for them), other countries, a contract or a server of our own.

**Done when** a person who follows the guide connects Swedbank and Revolut, and after a month the payments are the same as in
the bank's statements, with nothing doubled or missing.

Tests: amounts become cents with the right sign and without floats; payments that are not booked or are 0.00 are left out;
a name is found in the description; a payment that came from a file is not added again from the bank; a known payment with
a new id is asked about; undo pauses the updates; a file for a connected account is refused with a reason; a wrong, old or
used `state` is refused; ended and withdrawn consents and the bank's limit give the right message; the key is in no
database, backup or log; a connection of another household gives 404.

---

## 12. Open questions

1. **"Assigning no category" (point 2)**: *answered 2026-12-16.* Choosing a category never opens the rule
   wizard; it is opened from the "…" menu (§5.3).
2. **Wizard everywhere?** *Answered 2026-12-16.* No, and the toast does not offer it either (§5.3).
3. **Persons without logins** (children) as account owners: wanted, or are owners only the two
   adults plus "shared"?
4. **Order in the display name.** "Anna Swedbank Checking" in all languages, or "Swedbank
   Checking (Anna)"? Translated type names ("Norēķinu konts", "Расчётный")? In Latvian and Russian
   "Shared" changes with the type ("Kopīgs konts" but "Kopīga karte"): inflect it, or use a form
   that does not change?
5. **Split transactions** for single-row leasing payments: *assumed 2026-12-16, confirm later.* Not needed: the payment
   keeps how much of it was interest (§7.5).
6. **Reallocation window.** Is 7 days and ±1% right for chained moves between pots?
7. **Foreign currency** in Revolut (EUR only, or keep the original amount and currency as extra
   fields)?
8. **Rule order vs priority numbers**: is a drag-ordered list fine, or is "specific rules beat
   general ones" wanted automatically?
9. **Move data from v1** (M10): re-import, or a migration script?
10. **Forecast scope**: *assumed 2026-12-16, confirm later.* The household total, or one account; not per person.
11. **Price-change threshold**: is "at least €0.50 and 3%" right?
12. **Tax report**: *answered 2026-12-17 by the rules of the tax office.* A child has an own limit, and one parent declares it,
    once. Donations are in scope (§7.11).
13. **Tags vs categories**: should "Children" stay a category, or become a tag across
    categories (clothes, doctors, school)?
14. **Public repository**: the update check and free signing (SignPath) need a public repo with
    an open-source license. OK? The page that brings people back from their bank (§8.5) needs it too.
15. **Code signing**: start unsigned with instructions, or set up signing before the first
    public release?
16. **Login on the PC**: always ask for a password, or skip it while phone access is off?
17. **More languages**: *answered 2026-12-15.* Latvian is the third UI language, and English is the
    main one (§1, §2).
18. **Store name**: if Moneta is published to the Microsoft Store or winget, keep "Moneta" or use
    a longer name such as "Moneta Budget" to stand apart from banks with the same name?
19. **Enable Banking's permission** (M13): may an app like Moneta rely on the free access that each person registers for
    their own accounts, and how many accounts can one person link? Ask them in writing; the text is in
    [open-banking.md](open-banking.md) §9.

---

## 13. Not planned (decisions so far)

- Monthly category budgets (owner decision).
- Remote access, port exposure, auto sign-in.
- Bank data through a contract, a licence or a server of our own, and paying bills from Moneta. The optional bank
  connection (§8.5, M13) does without them; the reasons are in [open-banking.md](open-banking.md).
- A hosted service for other families. Each household installs its own copy; one install =
  one household.
- Docker images and the Home Assistant app (v1 had both; not needed for v2).
- macOS and Linux installers (Go can build them later if wanted; Windows only for now).

## 14. Backlog ideas

v1's planned-work items now have their own sections and milestones (see §11). What is left:

- **Pot valuation**: market value of investment pots next to the cash paid in (§10.3).
- **Discretionary spending in the forecast**: the "with typical spending" line (§7.7).
- **Planned lump sums** stored in the payoff plan, e.g. a yearly bonus (§7.5).
- **Generate a schedule from loan terms** (§6.7).
- **Split transactions** if not done in M6 (§7.5).
