# Progress and decisions

Where the build is, what was decided, and where it departs from [spec.md](spec.md). Update this
file in the same change as the work it describes.

## Current focus

**M0 Foundation**: everything is built, and `task smoke` installs 0.0.1, updates it to 0.0.2 from
inside the app and finds the data again. What is left needs a public GitHub repository (spec §12
question 14): the CI and release workflows have never run on GitHub, and no version is published.
Then: release 0.0.1 and 0.0.2, install the first by hand, update, and close M0.

**M1 People and accounts**: the first-run wizard, Settings → Members and the page of accounts work on the server,
with restore from a backup in the first run. Left: a look at the real app at both widths and in both themes.

**M2 Import engine and profiles**: statements are read on the server (`internal/importer`, pure, golden tests over
invented Swedbank, Revolut and debit/credit files in `testdata/statements`). The ready-made Swedbank and Revolut formats
are data (`internal/packs/formats`); a new bank is mapped on the import page and saved as a format of its own. Imports
find the account by its statement key, skip what is already there, set the opening balance on the first import,
compare the balance with the bank and can be undone. Import and Settings → Statement formats work on the server. Left:
the Swedbank Life XLS parser, which needs a real file first (§10.3), and with it reading `.xlsx`; the owner's real
Swedbank and Revolut files; a look at both widths and themes.

**M3 Transactions and categories**: the ready-made categories are data (`internal/packs/categories.json`, three
languages, picture, colour, tax kind) and every household gets them the first time it opens categories. Settings →
Categories and Transactions work on the server: filters in the address, search without marks over letters, pages of
100, the month summary, choosing a category by hand (locked) with undo, notes, the raw line of the statement. Payments in
cash are written down, changed and deleted on the server, only in cash accounts, also from Accounts; statements are
refused in cash accounts. e2e: a month is sorted on a phone; checked in the real app at both widths and in both themes. Counting cash
and withdrawals came with M5.

**M4 Rules engine and the wizard**: rules give categories on the server. The engine is a pure package
(`internal/rules`); the preview and saving use one plan (`internal/service/rules.go`). A rule is made from a payment
or in Settings → Rules, with its effect shown first; it can be changed, ordered, switched off, deleted (keep or clear)
and every change can be undone. "Apply all rules", "Let the rules decide", rules on import and on cash payments, the
ready-made rules (Swedbank, Revolut, Latvian shops) in the first-run wizard and in Settings. The other results of a rule (transfers, debts, recurring payments, tags) come
with their milestones; suggestions with M8.

**M5 Transfers and savings**: money between own accounts is neither spending nor income on the server. The matcher,
withdrawals to wallets, counted cash and chains of savings are pure functions (`internal/transfers`). Imports join clear
pairs and send cash to its wallet; what is not clear is asked at the top of Transactions. People mark and unmark transfers
(also to an account that is not in Moneta) with undo; accounts without statements get the other side from Moneta, and
lose it when their first statement comes. Rules and ready-made rules make transfers; Moneta learns the names of own
accounts from them. Cash is counted from Transactions and Accounts. The page of savings works on the server (moves of a
year, income by month, "one move?" hints, split, leave out). e2e and a look at both widths and themes.

**M6 Debts**: debts, their schedules and the payoff plan work on the server. The plan, what is left, the matching of payments to a schedule and the progress are pure functions (`internal/debts`); a schedule is read by `internal/importer` (`ReadSchedule`). Payments of debts are one part "Debts" of the month summary. Rules give debts, also by the contract number; numbers that no debt has are offered as unknown loans. Debts, plans and schedules can be closed, deleted and changed with undo. The ready-made rules "Swedbank: loans". The screens are connected and `web/e2e/debts.spec.ts` passes. Left: a look at the real app at both widths and in
both themes.

**UI prototype in Storybook** (owner's decision, before M1): design the pages with fake data first,
then build the functions behind them. Done: Storybook with everything that exists; the Aura look
on the menu, the header and all existing pages; the screens of M1 (accounts, members, first-run wizard),
M2 (import, statement formats), M3 (transactions with the month summary, categories), M4 (rules, the page that
makes a rule from a payment, ready-made rules), M5 (transfers between own accounts, savings), M6 (debts with the
plan, the page of one debt, the schedule of a lender), M7 (recurring payments by month, the page of one), M8 (dashboard,
the days ahead, suggestions of rules), M9 (backups, phone access, "What is new"), M11 (tags, what they cost), M12 (tax refund), and cash (payments written down by hand, counting it, withdrawals; M3 and M5). They take their data as props and are not in the app yet: their
milestones add the API, then `router.tsx` and `App.tsx` use them. Waiting for the owner's comments on them. Next:
the functions behind the pages, beginning with M1; or the screens of the last, optional milestone (M13 bank
connection).

## Milestones

Status: ☐ not started · ◐ in progress · ☑ done

| | Milestone | Size | Status |
| --- | --- | --- | --- |
| M0 | Foundation | M | ◐ |
| M1 | People and accounts | S | ◐ |
| M2 | Import engine and profiles | L | ◐ |
| M3 | Transactions and categories | M | ◐ |
| M4 | Rules engine and the wizard | L | ◐ |
| M5 | Transfers and savings | L | ◐ |
| M6 | Debts | L | ◐ |
| M7 | Recurring series | M | ◐ |
| M8 | Dashboard and forecast | M | ◐ |
| M9 | Backups, phone access, polish | M | ◐ |
| M10 | (optional) Move data from v1 | M | ☐ |
| M11 | Tags | M | ◐ |
| M12 | Tax refund report | M | ◐ |
| M13 | (optional) Bank connection | L | ☐ |

### M0 Foundation (spec §11)

- [x] Repo layout, Taskfile (`dev`, `gen`, `test`, `lint`, `build`, `check`), CI workflow
- [x] Go server (`net/http` + Huma) with the React UI embedded, SPA fallback, `/api/health`
- [x] OpenAPI → generated TypeScript types (`task gen`), openapi-fetch client
- [x] Web: Vite, Tailwind 4, shadcn/ui, TanStack Query, i18next (en/lv/ru, English default), `formatMoney`/`formatDate`
- [x] Choose the router (TanStack Router suggested) and record it below
- [x] Data folder (§9.4): `%LOCALAPPDATA%\Moneta`, `--data-dir`, `settings.json`, `secret.key`
- [x] SQLite (WAL, modernc), goose migrations embedded, run on start with a pre-migration backup
- [x] Schema version check: an older app refuses a newer database
- [x] sqlc set up (`tools/go.mod`, `sqlc.yaml`, `task gen` runs it)
- [x] Logs: slog to a rotating file (lumberjack) in `logs/`, console in `--dev`
- [x] Households + users; login, logout, password change (scs sessions, bcrypt)
- [x] Minimal first-run step: language (English preselected, Latviešu, Русский) + first user
- [x] `last_seen_version` per user; release notes as in-app data (`internal/whatsnew/`)
- [x] API error messages translated from `Accept-Language` (en/lv/ru, unknown → English); the UI sends the chosen language
- [x] Layout: floating icon menu (a bar at the bottom on phones), header, preferences (language switch en/lv/ru, theme)
- [x] Empty pages for every section (§6.1)
- [x] Single instance, port choice (47800 → free port, remembered), opens the browser
- [x] Tray icon (fyne.io/systray): Open, Phone access (disabled until M9), Open data folder, Check for updates, Quit
- [x] `moneta.exe --quit` (the installer closes a running app with it) and `--background` (start without opening the browser: "start with Windows", after an update)
- [x] Program icon and version inside the .exe (go-winres, `cmd/moneta/winres/`)
- [x] Installer (Inno Setup, per user, en/lv/ru) and `checksums.txt`: `task release`
- [x] Update check (GitHub Releases API, at most daily) and install with SHA-256 verification; Settings → General and a notice above the page
- [x] Installer smoke test: `task smoke`, also in CI
- [ ] Release workflow run on GitHub: written (`.github/workflows/release.yml`), never run. It also updates the previous release to the new one before it publishes
- [ ] 0.0.1 installed by hand from GitHub and updated to 0.0.2 (the wizard's look, the tray menu and the SmartScreen warning can only be checked by a person)
- [x] Playwright e2e against the built .exe (first slice)

**Done when** a non-technical person can download the installer, start the app, create a login,
and later install v0.0.2 over it without losing anything.

### M1 People and accounts (spec §11)

- [x] Screens in Storybook on invented data: Pages/Accounts, Pages/Members, Pages/First-run wizard
- [x] Names of accounts (`accountName` in `web/src/lib/accounts.ts`), with a warning when two would be the same
- [x] Migration, queries, service and API: persons, accounts, balances; the wizard's answers in one transaction
- [x] Restore from a backup file in the first run
- [x] Connect the screens, replace `SetupPage` with `SetupWizard`, e2e
- [ ] Check the screens at desktop and phone width in both themes in the real app (Storybook covers them on fake data)

### M2 Import engine and profiles (spec §11)

- [x] Screens in Storybook on invented data: Pages/Import (file or pasted text, unknown file, columns, check and
  account, result, history with undo), Pages/Statement formats, Blocks/ColumnMapper
- [x] Reading files on the server (CSV and pasted text in UTF-8, UTF-16 or Windows-1257), formats as data
  (Swedbank, Revolut), detection, a guess of the columns for an unknown bank; golden tests over invented statements
- [ ] Reading `.xlsx` (excelize), the fallback of the next item (§10.3)
- [ ] Swedbank Life XLS as a built-in format: try a Go `.xls` reader on a real file first
- [x] Import: accounts by statement key, duplicates, opening balance, comparison with the bank, history, undo
- [x] Learn and forget the statement keys of an account (§4.3). The names learned from transfers come with M5
- [x] Connect the screens, e2e (`web/e2e/import.spec.ts`)
- [ ] Import the owner's real Swedbank and Revolut files (the "done when" of §11)

### M3 Transactions and categories (spec §11)

- [x] Screens in Storybook on invented data: Pages/Transactions (list, filters, search, choosing a category, one payment
  with its note and raw line, month summary), Pages/Categories, Blocks/CategoryPicker
- [x] Payments in cash (spec §5.5): "Cash payment" in Pages/Transactions and in the sheet of a cash account,
  Blocks/CashPaymentSheet
- [x] Payments in cash in the service and API: make, change, delete with undo, only in cash accounts, never later than
  today or before the wallet starts. Statements cannot be imported into a cash account
- [x] Migration 00004 with categories and the category, source, lock and note of a payment; the default categories
  (§10.4) are data in `internal/packs/categories.json`, given to each household once
- [x] Queries, service and API: categories (delete with "move to"), transactions (filters, search, pages of 100),
  category and note of a payment (locked), month summary, last used categories
- [x] Connect the screens (the filters are the search part of the address: `readFilters`), e2e on a phone
  (`web/e2e/transactions.spec.ts`). The old month stays on the page while the next one is loading
- [x] Look at the real app at desktop and phone width, light and dark

### M4 Rules engine and the wizard (spec §11)

- [x] Screens in Storybook on invented data: Pages/Rule (from a payment, new, change; on phones in two steps),
  Pages/Rules (order, search, one rule, ready-made rules, apply all), the step "Starter rules" of the first-run wizard,
  and the ways in from Pages/Transactions and from the last page of an import
- [x] Migration 00005 (rules, ready-made rules seen, `classified_by_rule_id`, undos), queries and service; the engine
  is a pure package (`internal/rules`), tests first
- [x] Rule packs as data files (`internal/packs/rules/*.json`: Swedbank, Revolut, Latvian shops), `seed_key`, new
  rules of a pack offered in Settings → Rules. Only rules that give a category: those of transfers and debts (§10.5)
  join the packs with M5 and M6. "Needs your attention" shows them with M8
- [x] API: check a draft over the last 1000 payments, save and apply with undo, apply all, order, on/off, delete with
  a choice, let the rules decide again, one payment (`get-transaction`), payments of a rule (`?rule=`)
- [x] Rules run on import, and on a payment in cash written down without a category
- [x] Connect the screens (Settings → Rules, `/rules/new`, `/rules/$id`, the actions of Transactions, the step
  "Starter rules" of the first-run wizard), e2e (`web/e2e/rules.spec.ts`, `first-run.spec.ts`)
- [x] Look at the real app at desktop and phone width, light and dark

### M5 Transfers and savings (spec §11)

- [x] Screens in Storybook on invented data: Pages/Savings (balance, year, months, people, pots, history), transfers in
  Pages/Transactions (one line for both sides, the filter "Between own accounts", marking and unmarking, "Is it a
  transfer?"), rules that make transfers in Pages/Rule and Pages/Rules, transfers found by an import, what an account is
  known by
- [x] Cash: "Whose cash is it?" for withdrawals and "Count the cash" (Blocks/WithdrawalsSheet, Blocks/CashCountSheet)
- [x] Withdrawals to wallets (spec §7.2) and counted cash (§7.12) as pure functions, tests first
  (`internal/transfers`: `WalletOf`, `Settle`)
- [x] Migration 00006, queries and service: transfers with one or two sides, `reallocation_group`, "do not count",
  learned names, answers about chains, cash counts. What a payment is (category, side of a transfer or nothing) is one
  state, written only by `apply` (`internal/service/classify.go`); changes that can be undone go through `finish`, so
  marks, answers and rules share one undo
- [x] The matcher as a pure function, tests first: pairs after an import, the second side that comes later, what is not
  clear goes to "Is it a transfer?" and is not asked again after "No"
- [x] Lines that Moneta adds in accounts without statements, and their replacement by a real statement line. They are
  derived (`syncMirrors` in `settle`), so undoing an import brings them back by itself
- [x] Rules about transfers; the packs "Swedbank/Revolut: fees, cash and savings" have the texts of §10.5
- [x] API for a year of savings (`get-savings`); two transfers as one move, split, count
- [x] Learned names of accounts, with "forget" (`?from=transfer`)
- [x] Connect the screens (Savings in `router.tsx`, the transfer actions of Transactions, counting cash, rules that make
  transfers), e2e (`web/e2e/transfers.spec.ts`)
- [x] Look at the real app at desktop and phone width, light and dark

### M6 Debts (spec §11)

- [x] Screens in Storybook on invented data: Pages/Debts (what is left, the plan with its three ways, what-if, progress,
  unknown loans), Pages/Debt (payments, schedule, rules), Pages/Schedule (bring in a schedule); payments of debts in
  Pages/Transactions, Pages/Rule and Pages/Rules, and the ready-made rules "Swedbank: loans"
- [x] Migration, queries and service: debts, schedules, the debt of a payment with its interest, plan snapshots
- [x] The payoff plan as a pure function, tests first (§7.5). `simulate` in `web/.storybook/fakeDebts.ts` is a simple
  one: it does not use the amounts of a schedule
- [x] Payments matched to the schedule: paid, partly, late, missing, extra
- [x] Reading a schedule (§10.7). `readSchedule` in `web/.storybook/useFakeDebts.ts` shows what the page expects
- [x] Rules about debts, "by contract number" too; payments whose number no debt has
- [x] API: the shapes the screens expect are in `web/src/lib/debts.ts`
- [x] Connect the screens (`/debts`, `/debts/$id`, `/debts/$id/schedule`, the debt actions of Transactions, rules that
  give debts), e2e (`web/e2e/debts.spec.ts`)
- [ ] Look at the real app at desktop and phone width, light and dark

### M7 Recurring payments (spec §11)

- [x] Screens in Storybook on invented data: Pages/Recurring (the month with its calendar, changes, suggestions, the
  first time), Pages/Recurring payment (amounts, payments, rules); "Recurring payment" in Pages/Transactions and
  "Mark as recurring" in Pages/Rule
- [ ] Migration, queries and service: series, skipped days, dismissed suggestions, the series of a payment with its source
- [ ] What is due in a month, changes and suggestions as pure functions, tests first (§7.6, §10.6).
  `web/.storybook/useFakeSeries.ts` is a simple version of them (`patternOf`, `look`, `dueOf`)
- [ ] Series rules as a dimension of their own in the rules engine, with the same preview
- [ ] API: the shapes the screens expect are in `web/src/lib/recurring.ts`
- [ ] Connect the screens, e2e

### M8 Dashboard and forecast (spec §11)

- [x] Screens in Storybook on invented data: Pages/Dashboard (what is free until payday, the month, "Needs your attention",
  what comes next, debts, savings, accounts), Pages/Look ahead (30, 60 and 90 days), suggestions in Pages/Rules
- [ ] The forecast as a pure function, tests first (§7.7). `web/.storybook/useFakeDashboard.ts` is a simple version of it;
  `web/src/lib/forecast.ts` has what the screens work out themselves (balances by day, the lowest point, accounts below zero)
- [ ] Migration and service: accounts that do not count in the forecast, dismissed suggestions of rules
- [ ] "Needs attention": one query for each kind, in the order of `byWeight` (`web/src/lib/dashboard.ts`)
- [ ] Suggestions of rules (§7.10). `web/.storybook/useFakeRules.ts` is a simple version
- [ ] API: the shapes the screens expect are in `web/src/lib/dashboard.ts`, `forecast.ts` and `rules.ts`
- [ ] Connect the screens (`DashboardPage` replaces the first page of the app, `/forecast` is new), e2e

### M9 Backups, phone access, polish (spec §11)

- [x] Screens in Storybook on invented data: Pages/Backups (is the budget safe, where the backups are, look into one before
  it is restored), Pages/General (about, phone access with its code, this computer), "What is new" after an update and for
  all versions, a line about backups in "Needs your attention", Pages/Login after too many wrong passwords
- [x] Every page at phone width in the three languages: nothing moves sideways. A check in `.storybook/preview.tsx` keeps it so
- [ ] Daily backup, rotation, backup folder (with the window of Windows to choose one), what is in a backup without restoring it
- [ ] Restore from the list and from a file, also in the first-run wizard
- [ ] Limit repeated wrong passwords, then listen on the home network; find the address and what is in the way (no network,
  public network, firewall); "Phone access" in the tray
- [ ] Start with Windows, language for new members
- [ ] Release notes with links to pages (`internal/whatsnew`)
- [ ] API: the shapes the screens expect are in `web/src/lib/backups.ts` and `computer.ts`
- [ ] Connect the screens (`GeneralPage` replaces `AboutMoneta` in `router.tsx`), e2e
- [ ] Performance check with several years of rows; a day of use from a real phone

### M11 Tags (spec §11)

- [x] Screens in Storybook on invented data: Pages/Reports (what each tag cost), Pages/Tag report (one tag by category and
  by month, for all time, a year or any days), Pages/Tags in Settings (new, name, colour, archive, delete)
- [x] Tags on the pages that exist: chips and a filter in Transactions, tags for one payment or for several at once,
  in the sheet of a payment, and in rules (beside a category, or as the only thing a rule does)
- [ ] Tags and tags of payments in the database, with who added them and which ones were taken away by hand
- [ ] `add_tags` in the rules engine: on import, on "apply", in the preview
- [ ] The report, API: the shapes the screens expect are in `web/src/lib/tags.ts`
- [ ] Connect the screens, e2e

### M12 Tax refund report (spec §11)

- [x] Screens in Storybook on invented data: Pages/Tax refund (what comes back, the limits of each person, the payments by
  kind, questions, how to get it back, the file), and a row for each year in Pages/Reports
- [x] "Tax refund" on the pages that exist: in a category, in an investment account, in the "…" and the sheet of a payment
- [x] The rules read in the guide of the tax office for 2025 (spec §7.11 has them and the address)
- [ ] The limits of the years as data, **checked on vid.gov.lv**; those of 2026 were not found in an official source yet
- [ ] What a category, an account and a payment count as, and for whom, in the database; the kinds of the default categories
- [ ] The report and its CSV file, API: the shapes the screens expect are in `web/src/lib/tax.ts`
- [ ] Connect the screens, e2e

## Decisions

Answers to the spec's open questions (§12) and other choices. Mark assumptions that still need
the owner's confirmation.

| Date | Decision | Why |
| --- | --- | --- |
| 2026-12-14 | Agent guide is `CLAUDE.md` (the spec's "AGENTS.md or similar") | Read automatically by Claude Code |
| 2026-12-14 | Go dev tools pinned in a separate `tools/go.mod`, run with `go tool -modfile` | Keeps the app's `go.mod` free of tool dependencies; no global installs |
| 2026-12-14 | Web toolchain: React 19, TypeScript 7, Vite 8, Tailwind 4, shadcn `radix-nova`, oxlint | Current versions from `create-vite` and `shadcn init` at setup |
| 2026-12-14 | openapi-typescript runs through `pnpm dlx` with TypeScript 5.9 | It needs the TS 5 compiler API, which TS 7 does not ship |
| 2026-12-14 | API client: `openapi-fetch` | The "small fetch wrapper" from spec §9.2, typed by the generated `paths` |
| 2026-12-15 | UI languages: English (main, default and fallback), Latvian, Russian; switchable at any time (spec §12 question 17) | Owner decision |
| 2026-12-15 | A user's own category needs one name; the other languages are optional and fall back to it (assumed, confirm later) | The spec required Russian and English; three required names are too much typing. Default categories ship translated |
| 2026-12-15 | Router: TanStack Router with routes in code (`web/src/router.tsx`) | Typed links; no file generator needed for a small number of pages |
| 2026-12-15 | Sessions: scs with our own small store instead of its SQLite store; the database keeps an HMAC of the cookie's token, keyed with `secret.key` | A copied database or backup cannot be used to log in, and it avoids a cleanup goroutine and one dependency |
| 2026-12-15 | The PC always asks for a login; a login lasts 30 days per browser (assumed, confirm later: spec §12 question 16) | The safe choice until phone access exists |
| 2026-12-15 | Passwords: at least 8 characters, no way to recover a lost one (assumed, confirm later) | There is no e-mail or server to recover through; a second user could reset it in M1 (Members) |
| 2026-12-15 | Usernames ignore case in any alphabet and contain no spaces | Easier to type on a phone |
| 2026-12-15 | Requests through a domain name and from other web sites are refused | Any web page open in the browser can reach 127.0.0.1 |
| 2026-12-15 | Until a real logo exists, the icon is a teal coin with an "M" (`web/public/favicon.svg`, `internal/desktop/moneta.ico`) | Replaces the Vite template logo |
| 2026-12-15 | Playwright drives the Edge that is part of Windows | No browser download, here or in CI |
| 2026-12-15 | Start without code signing (assumed, confirm later: spec §12 question 15) | Costs nothing and blocks nothing; SmartScreen warns on the first install. The app checks the SHA-256 of updates either way |
| 2026-12-15 | The GitHub repository is stamped into the .exe by the release workflow; every other build has none and never looks for updates | The name is not decided yet, and developer builds must not replace themselves |
| 2026-12-15 | Download addresses are built by the app from the repository name and version, never taken from GitHub's answer | A wrong answer cannot point the app at another file |
| 2026-12-15 | A release carries `whatsnew.json`, the in-app notes of that version | The old version can show what the new one brings, in the user's language |
| 2026-12-15 | Inno Setup 7 comes from NuGet with a fixed SHA-256 (`installer/build.ps1`) | Same compiler here and in CI, nothing to install |
| 2026-12-15 | The smoke test uses its own program, "Moneta Test" (other AppId, temporary folders) | It can run on a PC that has the real Moneta |
| 2026-12-15 | The UI is prototyped in Storybook before the functions are built | Owner decision |
| 2026-12-15 | Stories use a small typed fake of the API (`web/.storybook/fakeApi.ts`), not MSW | The Storybook addon for MSW does not support its current version; our client needs only `fetch` replaced |
| 2026-12-15 | Stories run as tests in Edge, in light and dark, with an accessibility check that fails the build | Keeps the stories working. It found that the red text was too pale, so `--destructive` is a bit darker in light and lighter in dark than shadcn's |
| 2026-12-15 | Look of the app: the "Aura" direction (soft light that takes the colour of the chosen category, one glass panel, a floating icon menu, Geologica). On phones the menu shows icons without labels | Owner decision, after comparing candidates in Storybook (`web/src/stories/directions/`). The sketch was removed when the real dashboard was designed (M8) |
| 2026-12-15 | No native selects: every picker is the shadcn Combobox, also on phones | Owner decision; the native list ignores our look |
| 2026-12-15 | One palette for all colours (`web/src/palette.css`, Storybook: Directions/Palette); messages use soft surfaces, not solid fills | Owner decision; solid green and red did not fit the rest |
| 2026-12-15 | Persons without a login own accounts (assumed, confirm later: spec §12 question 3) | The spec's own proposal; children need it |
| 2026-12-15 | Names of accounts are "Owner Bank Type" in every language, and "shared" is inflected: "Kopīgs … konts", "Kopīga … karte" (assumed, confirm later: spec §12 question 4) | One text per type is enough for it |
| 2026-12-15 | Lists grouped by owner leave the owner out of the name ("Swedbank Checking" under "Anna"); everywhere else the full name (assumed, confirm later) | The heading says it already, and phones are narrow |
| 2026-12-15 | A label is always shown when an account has one, not only when two names are the same (assumed, confirm later) | A name that changes because of another account is confusing |
| 2026-12-15 | Each person has a colour (`--series-*` by id); choosing a person in Accounts gives the light that colour | Same idea as the categories |
| 2026-12-15 | The opening balance of a loan is typed as the amount owed, without a minus | Nobody thinks of a loan as a negative balance |
| 2026-12-15 | Pages of a wizard (`WizardFrame`) keep the steps, the title and the top of the glass at one place; the pages slide in the direction people go, and the glass changes its size between them | Owner decision: the line with the steps jumped from page to page |
| 2026-12-15 | The UI says "statement format", not "import profile" (assumed, confirm later) | "Profile" is already the user's own page in Settings, and the word says nothing to a family |
| 2026-12-15 | Checking a statement and choosing its account are one page (assumed, confirm later) | What is new depends on the account, and it is one step less every month |
| 2026-12-15 | Lines that cannot be read do not stop an import: they are shown with the reason and left out (assumed, confirm later) | One broken line should not block a month; the comparison with the bank's balance shows what is missing |
| 2026-12-15 | The columns of a format are changed only with a file at hand, on the import page (assumed, confirm later) | Without examples nobody can tell if a column is right |
| 2026-12-15 | The month summary of M3 is not a page of its own: it stands beside the payments, and choosing a part of it filters them (assumed, confirm later) | The numbers and what they are made of are in one place. The reports of §7.8 come later |
| 2026-12-15 | The ring is what came in, and its open end is what is left. It shows the six largest categories and "Everything else"; the list beside it has them all (assumed, confirm later) | More parts cannot be told apart |
| 2026-12-15 | Transactions opens on the newest month that has payments, not on the current one (assumed, confirm later) | Statements are imported after a month ends, so the current month is often empty |
| 2026-12-15 | A category has one of the eight colours; one inside another takes the colour of its parent. The family can change it (assumed, confirm later) | The light, the ring and the pictures need the same colour everywhere |
| 2026-12-15 | The kind (spending or income) of a category is chosen once, when it is made (assumed, confirm later) | Changing it would turn past months around |
| 2026-12-15 | A category with others inside cannot be deleted until they are moved or deleted; one that is used asks where its payments and rules go (assumed, confirm later) | Nothing disappears by surprise |
| 2026-12-15 | Choosing a category saves at once, and the message offers "Undo" | Two presses per payment on a phone |
| 2026-12-15 | Until M6 the filter by kind has money out, money in and transfers between own accounts, savings among them. Choosing many rows at once stays an idea (§5.2) | There is nothing behind debts yet; savings have their own page |
| 2026-12-15 | Words of the payment are buttons: press them to say what the rule looks for. Several words in one condition mean "any of them"; all conditions together must fit (assumed, confirm later) | No separate "or" groups to explain; series (M7) can still have them in the data |
| 2026-12-15 | A rule is called by what it does ("Corner Shop → Groceries") until somebody types a name (assumed, confirm later) | One field less, and the name follows the language and the words |
| 2026-12-15 | The check before saving has a group "No longer fit" when a rule is made narrower: its payments go to the other rules or lose their category (assumed, confirm later) | Otherwise payments would change without being shown |
| 2026-12-15 | New rules of the family go below its other ones and above the ready-made ones; "Put it first" moves one to the top (assumed, confirm later) | What people decide wins over what we ship, and an old rule does not stop working because of a new one |
| 2026-12-15 | The UI says "ready-made rules", not "rule packs". Adding them changes no payments by itself: "Apply all rules" does, after showing what changes (assumed, confirm later) | "Pack" says nothing to a family, and nothing changes unseen |
| 2026-12-15 | Deleting a rule that sorted payments offers two ways in one dialog: keep their categories or clear them | Spec §6.6 |
| 2026-12-15 | The "…" menu of a row is only where the list is wide enough; on phones and small windows a press on the payment opens its sheet with the same actions (assumed, confirm later) | No room, and small targets next to each other |
| 2026-12-15 | Dragging uses dnd-kit (`SortableList`): mouse, touch and keyboard, with spoken messages in three languages | The order of rules decides, so everybody must be able to change it |
| 2026-12-16 | Choosing a category never opens the page of a rule and does not offer one, also not for a payment that had none. "Make a rule from it" is in the "…" menu of a row, and in the payment itself, where phones have it (spec §12 questions 1 and 2) | Owner decision, after trying it in Storybook |
| 2026-12-16 | "Transfer between own accounts" opens a small sheet about this one payment, and not the page of a rule. A rule for transfers is made with "Make a rule from it", like any other (assumed, confirm later) | The same as for categories: a rule only when people ask for it |
| 2026-12-16 | One action "Transfer" covers own accounts and savings: the account that is chosen decides how it counts, and the sheet says so (assumed, confirm later) | Spec §5.4 had two actions that ask the same question |
| 2026-12-16 | A transfer with both sides is one line in the list of all accounts, without a sign and not in the month summary. In the list of one account it is what came or left there (assumed, confirm later) | Two lines of the same money look like spending and income |
| 2026-12-16 | Moneta adds the other side itself in every account that never had a statement, cash too, and not only in savings (assumed, confirm later) | Cash in a wallet has the same problem as a pension fund |
| 2026-12-16 | An own account can also be one "that is not in Moneta" | Then the transfer has one side, and no account has to be made for it |
| 2026-12-16 | Unclear pairs are asked about at the top of Transactions ("1 payment may be a transfer"). "No" is remembered (assumed, confirm later) | They change the sums of the month that is shown there |
| 2026-12-16 | "It is not a transfer" frees both sides. The rule that marked it must leave this payment alone from then on (assumed, confirm later) | Otherwise the next run of the rules would mark it again |
| 2026-12-16 | A rule made from a transfer looks at what it was for, and only in this account (assumed, confirm later) | The name on it is often your own, and both adults pay to their own savings with the same text (§7.3) |
| 2026-12-16 | Savings are one page: people and pots filter everything on it, a month of the chart filters the history. The share of income is only for the whole household (assumed, confirm later) | Income belongs to the household, not to one pot |
| 2026-12-16 | Loans are not offered as the other side of a transfer | Paying them back is a debt payment (M6) |
| 2026-12-16 | **Payments of debts count as spent**: they are one part "Debts" in the month summary, interest and what is paid back together (confirmed by the owner; the spec kept what is paid back out of the spending before) | Otherwise the summary says there is money left that is already gone |
| 2026-12-16 | One action "Payment of a debt" instead of two. Its sheet asks which debt, and what is in the payment: only paying back, only interest, or both (assumed, confirm later) | Families do not know the words "principal" and "interest payment", and leasing has both in one payment |
| 2026-12-16 | No split transactions (spec §12 question 5): a payment of a debt keeps how much of it was interest. Moneta works it out from the rate, and people can correct it (assumed, confirm later) | Leasing is right without parent and child rows |
| 2026-12-16 | The category "Debt interest" stays for interest without a debt in Moneta; a payment of a debt has no category | It already says what it is |
| 2026-12-16 | The ways to pay are called "The most expensive first", "The smallest first" and "One that you choose". Each shows its month and its interest (assumed, confirm later) | Nobody has to know "avalanche" and "snowball" |
| 2026-12-16 | Another plan is shown at once on the whole page and saved only with the button. A new plan starts the comparison afresh. One more payment is only a "what if" (assumed, confirm later) | Trying out must not change anything |
| 2026-12-16 | Progress is said in words ("You owe €248.02 less than planned"), with a table by month. No second chart (assumed, confirm later) | Two lines that lie on each other show nothing |
| 2026-12-16 | Contract numbers in payments that no debt has are offered at the top of the list of debts | The lender and the number are known already |
| 2026-12-16 | The first lines of the page of a debt are its overview, so there are three parts beside it: payments, schedule, rules | The chart and the numbers stay in view |
| 2026-12-16 | A schedule shows what it changes in the debt (what is left, payment, rate, day) before it is saved | It overwrites what people typed |
| 2026-12-16 | A rule that is made from a payment of a debt looks for the contract number. When the bank takes the interest as a payment of its own, it also looks for the words beside it (assumed, confirm later) | Both payments have the same number |
| 2026-12-16 | The app says "recurring payment" everywhere, never "series" (Latvian "regulārs maksājums", Russian "регулярный платёж") | No jargon |
| 2026-12-16 | A recurring payment can have several rules, one for each way it is written, instead of "or" groups inside a rule. They are on its own page and not in Settings → Rules, where a line says so (assumed, confirm later) | One kind of rule to understand, and the order of these rules matters to nobody |
| 2026-12-16 | "Recurring payment" in the "…" menu opens a small sheet about this payment. The switch "Find the others by itself" makes the rule (assumed, confirm later) | Like transfers and debts; most people never need to see the rule |
| 2026-12-16 | Debts are in the month by themselves, without a series, and their payments have no "recurring" action (assumed, confirm later) | Moneta knows their day and payment already; two lists of the same thing would differ |
| 2026-12-16 | Moves between own accounts can be recurring, but stand in a group of their own and in no sum (assumed, confirm later) | That money is not spent |
| 2026-12-16 | People say when the next one comes, not "day 24 of the month". Seven choices of how often, from every week to once a year (assumed, confirm later) | One date says the day, the month and the year |
| 2026-12-16 | A suggestion is added by one press, with its rule and an undo. While there is nothing yet, the suggestions are the whole page (assumed, confirm later) | The best start is what Moneta already found |
| 2026-12-16 | A price change is answered with "Expect the new amount" or "Only this time"; a late one with "Not this time"; one that stopped with "Yes, it has ended" or "No, it goes on". Moneta never changes it by itself (assumed, confirm later) | What is still to pay must not change without a word |
| 2026-12-16 | Going to another month in Recurring moves like in Transactions: the weeks push the old ones aside in the direction people go, the dots and the lines follow, the sums count | Owner's wish |
| 2026-12-16 | The payday is a switch on one income (assumed, confirm later) | The forecast (M8) needs one day to count to |
| 2026-12-16 | The dashboard begins with one ring: the money for every day (what is there now and what comes before payday), what is still to pay by category, and the open end is what is free until payday. A second button shows the newest month in the same ring (assumed, confirm later) | One picture answers the first question of the app; the month looks the same as in Transactions |
| 2026-12-16 | A part of the ring filters "Coming up" to what is in it, and the page takes its colour | Same behaviour as in Transactions |
| 2026-12-16 | "Needs your attention" shows four lines, missing money first, the rest behind one press. Every line leads to the page where people can do something. The notes on those pages (transfers, contract numbers, recurring payments) stay (assumed, confirm later) | A long list looks like work; people also come to the pages directly |
| 2026-12-16 | A line says that the newest payment is old after 14 days without one (assumed, confirm later) | The numbers are only as good as the last import |
| 2026-12-16 | The forecast is for the whole household, and a press on an account shows only that one (spec §12 question 10; assumed, confirm later) | Two parents share the money; an account below zero is named in any case |
| 2026-12-16 | Which accounts count is chosen on the page that looks ahead, not in the form of the account (assumed, confirm later) | That is where people see what it changes |
| 2026-12-16 | Without a payday the largest income is it; without any income the end of the month is the line (assumed, confirm later) | Same as §7.7 |
| 2026-12-16 | What people pay on top of their debts by the plan is not in the forecast (assumed, confirm later) | It is a wish, not a bill: it is paid from what is free |
| 2026-12-16 | Suggestions of rules stand above the list of rules, three at a time. "Make the rule" opens the page of a new rule with everything filled in; "No" has an undo (assumed, confirm later) | Nothing changes before people see what would |
| 2026-12-16 | Backups begin with one answer: is the budget safe? It is not when the last backup is older than 3 days or the folder is missing. That is also a line in "Needs your attention" (assumed, confirm later) | Nobody opens this page to check it |
| 2026-12-16 | When the backup folder is missing, new backups go to Moneta's own folder until it is back (assumed, confirm later) | A USB stick is often not connected |
| 2026-12-16 | Places for backups have names: OneDrive, USB stick or another disk, Documents, Moneta's own folder. Any other one is chosen in the window of Windows. The backups people have are copied to the new place (assumed, confirm later) | Paths say nothing to most people |
| 2026-12-16 | Kept: 14 daily, 8 weekly, those before an update or a restore for 90 days, own ones until they are deleted (spec §9.4 said 90 days for own ones too; assumed, confirm later) | What people made themselves must not disappear |
| 2026-12-16 | Before a backup is restored people see what is in it beside what is there now, how many payments would be missing, and whether it is the budget of another household. Afterwards everybody logs in again (assumed, confirm later) | It replaces everything, users too |
| 2026-12-16 | Phone access, folders and start with Windows can be changed only on the computer (assumed, confirm later) | A phone would lock itself out, and folders are there |
| 2026-12-16 | The code for the camera is dark on light in both themes; made in the browser with `uqr` | Many cameras read nothing else; no service sees the address |
| 2026-12-16 | "What is new": levels 1 and 2 of spec §9.4, in a sheet on the dashboard after an update and from Settings → General (assumed, confirm later) | The steps that ask something wait for a release that needs them |
| 2026-12-16 | A bank connection is planned as the last, optional milestone (M13, spec §8.5): each person uses their own free access to Enable Banking. It starts only after they confirm in writing that this is allowed (spec §12 question 19) | Owner decision, after a trial in which Swedbank and Revolut matched their statements ([open-banking.md](open-banking.md) §9) |
| 2026-12-16 | Bank connection: the browser comes back through a small page on GitHub Pages; copying the address is the backup | Owner decision. Enable Banking accepts only `https://` addresses, and a certificate of our own would show a security warning |
| 2026-12-16 | Bank connection: one automatic update a day, which can be switched off; only the first reading has a preview; undoing an update pauses the automatic ones of that account | Owner decision. Without the pause the payments would be back the next day |
| 2026-12-16 | Bank connection: an account gets its payments from files or from the bank, not from both | Owner decision. The ids differ, so payments could be doubled |
| 2026-12-16 | Bank connection: the key is encrypted on the PC and never in backups; on a new PC people add it again | Owner decision. Backups may be in OneDrive |
| 2026-12-16 | Bank connection: all banks that Enable Banking has for Latvia are offered; those that were not tried say so | Owner decision |
| 2026-12-16 | The day of a payment in a Revolut file is "Started Date", the day of paying (spec §10.2, M2) | Owner decision. The bank connection gives the same day; "Completed Date" is usually one day later |
| 2026-12-17 | Reports is a section of the menu. It shows what each tag cost; the tax refund (M12) joins it. Settings → Tags is only for names, colours and the archive (assumed, confirm later) | "How much did the vacation cost" is one press from anywhere |
| 2026-12-17 | What a tag cost = what was spent less what came back (a returned deposit, a refund). Both are shown (assumed, confirm later) | A deposit that came back did not cost anything |
| 2026-12-17 | Transfers can have a tag, but the report does not count them; payments of debts count | Spec §7.9; the same as everywhere else |
| 2026-12-17 | A rule can do nothing but add tags. Such a rule never competes with others, so its place in the list does not matter (assumed, confirm later) | "Everything from the music school is for Mia", whatever the category is |
| 2026-12-17 | Tags of a rule also reach payments that were sorted by hand. A tag that people take away is not added again by a rule (assumed, confirm later) | The choice by hand was about the category; taking a tag away is a choice too |
| 2026-12-17 | Rules of recurring payments add no tags (assumed, confirm later) | They have a page of their own with what they cost |
| 2026-12-17 | "Choose several" in Transactions is for tags only, and only for what is on the page; a button chooses a whole day (assumed, confirm later) | Nobody should change a payment without seeing it; a trip is a few whole days |
| 2026-12-17 | A tag is archived when it is over, and deleted when it was a mistake. Deleting keeps the payments, can be taken back, and removes rules that would do nothing without it (assumed, confirm later) | The vacation of last year should not be offered any more, but still be known |
| 2026-12-17 | "vacation" and "Vacation " are the same name. A tag made while choosing gets the colour that is used least (assumed, confirm later) | Two tags for one thing would split what it cost |
| 2026-12-17 | Tax refund: a limit belongs to the person the payment was **for**. A child has an own limit, and one parent puts it into their declaration, once. Donations are in scope, inside the same limit as health and education | Answers spec §12 question 12. This is how the tax office does it (guide for 2025) |
| 2026-12-17 | Tax refund: medicines do not count, so Pharmacy is not a part of it, only Doctors. The category Children is "ask me" | The spec said otherwise, the guide of the tax office is clear. Hobby classes count, kindergarten does not |
| 2026-12-17 | Tax refund: Moneta asks only what it cannot know: whom a payment from a shared account was for, and whether it counts in an "ask me" category. One answer is for all payments to that payee, also later ones (assumed, confirm later) | A family goes to the same few clinics and classes |
| 2026-12-17 | Tax refund: any payment can be put in or left out by hand, whatever its category (assumed, confirm later) | A course may be in "Other"; a new category for one payment would spoil the budget |
| 2026-12-17 | Tax refund: an investment account says whether it is a pension fund or life insurance. What is paid in counts for its owner; when the owner is a child, for the person who paid (assumed, confirm later) | The name of a bank does not say what the account is. Only own payments can be declared |
| 2026-12-17 | Tax refund: what is over the limit for health and education moves to the next three years by itself | The rule of the tax office. Moneta knows only the years that are in it |
| 2026-12-17 | Tax refund: the amount is "about". That it depends on the income and on the tax that was paid is said in words, not worked out (assumed, confirm later) | Moneta sees wages after tax, so it knows neither |
| 2026-12-17 | Tax refund: the limits come with Moneta and its updates, and people cannot change them. Until the rules of a new year are there, those of the year before are used, and the page says so (assumed, confirm later) | Nobody should have to look up a law |
| 2026-12-17 | Payments in cash are written down by hand, and only in cash accounts (spec §5.5) | Owner's wish. In an account with statements the next import would bring them again |
| 2026-12-17 | When the family has a cash account, a withdrawal is a transfer to the wallet of its owner, not spending. Moneta asks when it is not clear whose cash it is | Agreed with the owner. Otherwise the same money counts twice: at the cash machine and at the market |
| 2026-12-17 | "Count the cash": what is missing becomes one row, "Cash, not recorded". More than expected is taken for money from an own account whose statement is not here yet, not for income (assumed, confirm later) | Nobody writes down every coffee, and statements come weeks later |
| 2026-12-17 | The row of a count is worked out again when something from before it is added. A payment of the same day counts as one from before (assumed, confirm later) | A forgotten payment or a late statement must not change what was counted |
| 2026-12-17 | A cash account has a day on which it starts. Withdrawals from before stay in their category (assumed, confirm later) | That money is in the opening balance already |
| 2026-12-17 | The fee of a transfer counts as spent, in "Bank fees" (assumed, confirm later) | The 1.50 of a cash machine is gone, although the 50 are not |
| 2026-12-17 | A person is a row of `users` whose login is optional (no username and password hash). Accounts shared by the household have no owner (spec §3, "whichever is simpler") | One table for people and logins; a child is a person who never logged in |
| 2026-12-17 | A person who owns accounts cannot be removed; nobody can switch off or remove their own login (assumed, confirm later) | Accounts must keep an owner, and a household must not lock itself out |
| 2026-12-17 | Two accounts with the same owner, bank, type and label are refused; letter case does not count, in any alphabet (spec §4.2) | The screen already warns; the server makes sure |
| 2026-12-17 | Restoring in the first run copies the backup into the open database and updates it to this version, without a restart. Only files with a household are taken; afterwards everybody logs in with the logins in the backup (assumed, confirm later) | One way for every place that restores; a file that is not a budget must not become an empty one |
| 2026-12-17 | Until M4 the first-run wizard ends with the accounts, whose button says "Finish" (spec §11 M1) | The step for rules has nothing to show yet |
| 2026-12-18 | Every household gets all ready-made formats, not only those of the banks chosen in the wizard (assumed, confirm later) | There are two; a format that is never used does no harm, and the wizard does not ask about banks |
| 2026-12-18 | A ready-made format that the household did not change follows the newer version of Moneta by itself; a changed one is offered it ("There is a newer version") | Spec §8.1 |
| 2026-12-18 | The id of a payment is a hash of all cells of its line, plus a counter for equal lines in one file, also for Swedbank (spec §10.1 said archive code + hash) | The archive code is one of the cells, and one rule for every format is simpler |
| 2026-12-18 | A statement with payments in several currencies keeps those in the one most of them have; the others are left out with the reason (assumed, confirm later: spec §12 foreign currency) | Moneta counts in one currency until the question is answered |
| 2026-12-18 | Without a balance line the opening and closing balance come from the column "balance after" (Revolut); the dates tell whether the newest line is first or last | One way for every bank |
| 2026-12-18 | Moneta's balance in the comparison is the one on the last day of the statement, so later payments do not make a difference | A statement of October imported in December must still match |
| 2026-12-18 | An account with payments cannot be deleted, only archived. Undoing its imports frees it again | Spec §6.1 |
| 2026-12-18 | The file goes to the server as base64 in JSON, with how to read it in the same request; nothing is kept between reading and importing | One request each time, and the import reads exactly what was shown |
| 2026-12-18 | The ready-made categories are data in `internal/packs`, given to a household the first time categories are asked for, and only once: those it deletes stay deleted | A migration cannot know the households of a restored backup; the rule packs (M4) find them by their key |
| 2026-12-18 | A payment without a category counts by its sign in the month summary: money in is income, money out is spending (assumed, confirm later) | Wages that are not sorted yet are still money that came in |
| 2026-12-18 | Money back in a spending category makes that category smaller instead of being income (assumed, confirm later) | A returned purchase did not cost anything |
| 2026-12-18 | "Last used categories" are the four chosen by hand last | Spec §6.4; rules choose many at once and would push them out |
| 2026-12-18 | Two categories in the same place may not share a name in the same language; letter case does not count | Two "Groceries" could not be told apart in the picker |
| 2026-12-18 | A payment in cash may be no later than today and no earlier than the day its wallet starts; a statement cannot be imported into a cash account | Spec §5.5 |
| 2026-12-19 | Every change of rules can be undone (save, delete, apply all, let the rules decide), but only the newest one of a household. Undo leaves payments alone whose category changed since (assumed, confirm later) | The message offers "Undo" right after; older changes may have been built on |
| 2026-12-19 | Switching a rule off and moving it change no payments; "Apply all rules" does, after showing what changes (assumed, confirm later) | Nothing changes unseen; the same as adding ready-made rules |
| 2026-12-19 | "Apply all rules" gives each payment not chosen by hand the category of the first rule that fits; payments no rule fits keep what they have (assumed, confirm later) | A rule switched off must not empty months that were sorted |
| 2026-12-19 | A payment whose category is the same as the new rule's counts as "already like this", and from then on is the rule's when no rule before it fits | Spec §5.4 "nothing to do"; the count of the rule is still right |
| 2026-12-19 | A payment in cash asks the rules only when it is written down without a category, not when it is changed (assumed, confirm later) | Taking a category away by hand must not bring one back at once |
| 2026-12-19 | Rules made since a change that is undone are deleted; their payments keep their categories as chosen by hand | Nothing changes unseen |
| 2026-12-19 | New rules of a pack are found by their keys (`pack_rules_seen`), not by a version number. Rules that were shown and not ticked are no news | Adding a rule to a file is all that is needed |
| 2026-12-19 | A ready-made word may end with a space ("bite ", "dus "): it is a word of its own then. Words people type are trimmed | Spec §10.5; "tet" would find "tete" |
| 2026-12-19 | The names of packs follow the language of the page; the rules of the first run always give the ready-made category of their pack | The categories do not exist before the first run ends |
| 2026-12-19 | The preview of a rule works before its category is chosen ("2 payments fit"); saving needs one | People see what their words find while they choose them |
| 2026-12-19 | `transactions.classified_by_rule_id` has no foreign key; the service clears it before a rule goes | So the migration can be undone without making the table again |
| 2026-12-19 | A payment is one of three things: it has a category, it is a side of a transfer, or nothing. All of it is one state that only `apply` writes; marking, answering, "not a transfer", rules and their undo all go through it | The two sides and the derived lines then always agree |
| 2026-12-19 | Lines that Moneta adds (mirrors) are never stored as decisions: after every change they are made again for transfers with one real side whose other account never had a statement. A count of the cash is worked out again in the same step (`settle`) | Undoing an import, changing an account type or a late statement put them right by themselves |
| 2026-12-19 | When a side of a transfer goes (a category chosen by hand, an import undone), the other side is a plain payment again if Moneta had joined them, and waits for a new side if people had (assumed, confirm later) | What Moneta guessed should not outlive the reason; what people said should |
| 2026-12-19 | "No" to "Is it a transfer?", "Nobody follows it" for a withdrawal, and "It is not a transfer" are remembered on the payment (`not_transfer`); no rule and no matching makes it a transfer again. They are undone like the changes of rules (assumed, confirm later) | Spec §7.2: never asked again |
| 2026-12-19 | Lines added by Moneta, the line of a count, payments in locked state and those Moneta joined are left alone by rules ("chosen by hand" in the preview) | They follow something else, so a rule would be overwritten at once |
| 2026-12-19 | Moneta joins pairs and sends withdrawals to wallets by itself only on import, and only when a new payment is part of it; "Is it a transfer?" is worked out when a month is shown (assumed, confirm later) | Old months must not change without anybody importing anything |
| 2026-12-19 | Counting the cash: what is missing goes to "Cash, not recorded", more than expected is a transfer from an own account that is not in Moneta, unless people chose a category. A second count of a day takes the place of the first, and the undo brings the first back | Decision of 2026-12-17; the transfer keeps it out of income |
| 2026-12-19 | Ready-made transfer rules (Swedbank: "starp saviem kontiem", "krājrīk…"; Revolut: savings) mark transfers to an own account that is not in Moneta, because a pack knows no accounts of the household (assumed, confirm later) | They keep the month right from the first import; people point them at an account later |
| 2026-12-19 | "Two moves" in the hints of Savings is remembered; "one move" joins the two transfers (`reallocation_group`) and can be split again | Spec §7.4 |
| 2026-12-19 | The plan is kept only as plan snapshots (`debt_plans`): the newest is the plan, the older ones its history. Saving the same plan again writes nothing | Spec §7.5: a snapshot only when strategy, extra or its debt changes |
| 2026-12-19 | A rule that goes by the contract number fits only when a debt has that number; otherwise the next rules decide, and the number is shown under "Unknown loans" (assumed, confirm later) | A payment should not wait without a category for a debt that may never be added |
| 2026-12-19 | Rules about debts fit only money out (assumed, confirm later) | Money back from a lender is rare and should be looked at by hand |
| 2026-12-19 | The interest of a payment that a rule gives is the interest and fees of that month's instalment, else what the rate gives on the balance; never more than the payment. An interest that people corrected stays while the same rule gives the same debt (assumed, confirm later) | Spec §7.5, leasing paid as one row |
| 2026-12-19 | Closing and deleting a debt can be undone. A deleted debt stays hidden until its undo is gone; its payments are plain payments again and its rules are deleted (assumed, confirm later) | Nothing disappears by surprise, the same as rules |
| 2026-12-19 | "It does not pay a debt" leaves the payment without anything, as chosen by hand: rules leave it alone (assumed, confirm later) | Otherwise the next "Apply all rules" would mark it again |
| 2026-12-19 | A payment is for the earliest instalment not paid yet whose day is at most 10 days after it; more than 5 days after the day is late; a payment with no such instalment is extra. Instalments from before the first payment in Moneta count as paid (assumed, confirm later) | Statements often start after a loan did |
| 2026-12-19 | Importing a schedule reads the file again on saving, exactly as shown, and sets the balance (as of the day before the first instalment), the rate (the interest of the first year), the payment and the day (of the next instalment) | Spec §7.5; the same as statements (decision of 2026-12-18) |
| 2026-12-19 | What is left after an instalment is the sum of the principal of the instalments after it; it is not stored | Editing one row cannot make the rest wrong |
| 2026-12-19 | The ready-made rules "Swedbank: loans" are a pack of their own (`loans`), by the contract number | They are useful only to families with a Swedbank loan |
| 2026-12-19 | The fake debts of Storybook (`fakeDebts.ts`, `useFakeDebts.ts`) stay: the prototypes of M7, M8, M11 and M12 and many component stories use them | CLAUDE.md says a milestone deletes its fakes; these are still needed |
| 2026-12-19 | The money on top of a plan is the extra, plus the usual payment of every debt the plan has finished. An open debt pays only what it asks for that month (its schedule may ask less than its payment): that difference is not money on top | One debt with 0 on top ended sooner than without a plan |
| 2026-12-19 | Money on top shortens a loan with a schedule: it keeps paying the instalment of the schedule, and its interest follows what is really left. Without extra it is the bank's schedule exactly (spec §7.5) | Paying more almost always means "finish sooner"; lowering the instalments moved the end date by a few months only |
| 2026-12-19 | "What happens" (`PlanSteps`) says the plan in steps: "From now on" what to pay on top and for which debt; each debt paid off, where its money goes and (quieter) its interest and what the plan saves on it; the end with the interest in total and the saving. No row for a debt that never ends: the warning above the chart says it | People could not follow the chart without the numbers; "Interest on the way" did not say what the plan achieves |
| 2026-12-19 | Schedules can be split by spaces (`internal/importer/spaces.go`, spec §10.7): an amount takes its space-separated thousands, everything else is cut at spaces; gaps of two or more spaces or tabs win when the text has them. Statements do not offer it | Schedules copied from a PDF have spaces between the columns and in the amounts; descriptions of statements are full of spaces |

## Open questions still waiting for the owner

Spec §12 questions 3, 4, 6–11, 13–16, 18 and 19 are still open. When the owner answers one, move it to Decisions.

The Latvian and Russian texts (UI, server messages, installer questions, release notes) were written
by the agent and need a native reader's check. The standard Latvian texts of the installer are the
unofficial translation from the Inno Setup project (`installer/Latvian.isl`).

## Notes for later milestones

- M2: the invented Revolut format of the prototype (`web/.storybook/fakeStatements.ts`) still uses "Completed Date" as the
  day. The real one uses "Started Date" (see Decisions).
- `TransactionsPage` offers an action only when it gets its handler: recurring payments (M7), tags (M11)
  and the tax refund (M12). The Transactions route passes only what exists.
- M7, M11: `RuleRoute` (`web/src/pages/RulePage.tsx`) offers `READY` results (categories, transfers and debts) and no
  tags; the service knows `action = 'category'`, `'transfer'` and `'debt'` (the table allows the others). Add each result
  there, in `decide`/`byRule` of `internal/service/rules.go`, in `state` of `classify.go` when it is a kind of its own, and
  in the packs. Tags of the rules list come from `Rules` in `RulesPage.tsx`.
- M8: suggestions of rules (`suggestions: []`, `onDismiss`) and new ready-made rules in "Needs your attention"; the
  payments that may be transfers and the withdrawals of a month (in the answer of `list-transactions`) join it too.
- M5 leftovers: Pages/App/Savings and Pages/App/Transactions show "could not load" in Storybook, because
  `.storybook/fakeApi.ts` has no answers for them (the designed pages have their own stories on the fakes).
- M9, before phone access: limit repeated wrong passwords. While the app only listens on
  127.0.0.1 the slow bcrypt check is enough. Backup rotation is also M9; pre-update backups are
  kept forever until then.

## Deviations from the spec

- The uninstaller asks whether to delete the budget too (No is preselected) instead of showing a tick
  box (§9.4): Inno Setup has no page for it. A silent uninstall keeps the data.
- Settings has its own menu inside the page; the main menu has one "Settings" entry (§6.1 lists its
  pages, but does not say where they go). Reports are not in the menu until they exist.
