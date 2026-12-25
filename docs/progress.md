# Progress and decisions

Where the build is, and where it departs from [spec.md](spec.md). Update this file in the same change as
the work it describes. The decisions and notes for later milestones are in [decisions.md](decisions.md): read it
when a decision is in question, not at the start of a session.

## Current focus

**Release 0.1.1** ([releases/v0.1.1.md](releases/v0.1.1.md)): the bug of the long first reading of a bank (9 of the plan) and the rule
for repairs that also found deposits (1) are fixed, a filter by amount (2), a category for several payments at once (4),
categories in people's own order (5), a whole year of transactions (6), the number of categories "Used lately" shows (7)
and language and theme in the profile (8) are built; the filter by several accounts (3) is built too. It is the first
update of a published version; its migrations are one, `00002`, and it is published (2026-12-25). Left: the owner updates from inside the app. 0.1.0 is published (2026-12-24); what is left of it is step 6 of
[releases/v0.1.0.md](releases/v0.1.0.md).

**M0 Foundation**: everything is built, and `task smoke` installs 0.0.1, updates it to 0.0.2 from
inside the app and finds the data again. What is left needs a public GitHub repository (spec §12
question 14): the first release runs (`v0.0.1`, `v0.0.2`) stopped in the setup, before any build: no pnpm version was
given, and 0.0.2 has no release notes. pnpm is pinned now and CI also runs on `dev`; no version is published.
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
with their milestones; suggestions came with M8.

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
the days ahead, suggestions of rules), M9 (backups, phone access, "What is new"), M11 (tags, what they cost), M12 (tax refund; no release yet), and cash (payments written down by hand, counting it, withdrawals; M3 and M5). They take their data as props and are not in the app yet: their
milestones add the API, then `router.tsx` and `App.tsx` use them. Waiting for the owner's comments on them. Next:
the functions behind the pages, beginning with M1. The optional M13 (bank connection) is built and waits for a try with
real accounts.

## Milestones

Status: ☐ not started · ◐ in progress · ☑ done. M10 (moving data from v1) was dropped: it is not needed.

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
| M11 | Tags | M | ☑ |
| M12 | Tax refund report | M | no release yet ([releases/vx.x.x.md](releases/vx.x.x.md)) |
| M13 | (optional) Bank connection | L | ◐ |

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
- [x] Installer smoke test: `task smoke`, also in the release workflow
- [ ] Release workflow run on GitHub: written (`.github/workflows/release.yml`), has not passed yet: the first runs stopped in the setup. It also updates the previous release to the new one before it publishes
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
- [x] Migration (`00008_recurring.sql`), queries and service (`internal/service/series.go`): series, skipped days,
  dismissed suggestions, the series of a payment with its source (`series_id`, `series_source`, `series_rule_id`)
- [x] What is due in a month, changes and suggestions as pure functions, tests first (§7.6, §10.6):
  `internal/recurring`. `web/.storybook/useFakeSeries.ts` stays: Dashboard and Forecast stories still use it until M8
- [x] Series rules as a dimension of their own: a payment has a category and a series at the same time, so the link is
  not part of `state` but of `link` (`linkChange`, `applyLinks`) and goes through `finish` and its undo; the same
  preview and save as the other rules (`makePlan` → `seriesGroup`)
- [x] API: `internal/api/series.go`, `/api/series*`, `/api/transactions/{id}/series`, `series` filter of the payments
- [x] Connect the screens (`/recurring`, `/recurring/$id`, the series actions of Transactions, rules that join
  payments), tests (`internal/server/series_test.go`, with isolation), e2e (`web/e2e/recurring.spec.ts`)
- [ ] Look at the real app at desktop and phone width, light and dark

### M8 Dashboard and forecast (spec §11)

- [x] Screens in Storybook on invented data: Pages/Dashboard (what is free until payday, the month, "Needs your attention",
  what comes next, debts, savings, accounts), Pages/Look ahead (30, 60 and 90 days), suggestions in Pages/Rules
- [x] The forecast as a pure function, tests first (§7.7): `internal/forecast` (which events count, the payday, what is
  free until the day before it). The balance of every day is still added up by `web/src/lib/forecast.ts`, from the same events
- [x] Migration 00009 and service: accounts that do not count in the forecast (`accounts.in_forecast`), dismissed suggestions of
  rules (`rules_dismissed`)
- [x] "Needs attention" (`internal/service/dashboard.go`): one list from the other services, in the order of `byWeight`;
  `below` (accounts that will be short) is worked out by the page from the forecast, as in Storybook
- [x] Suggestions of rules (§7.10): `internal/service/suggestions.go`; dismissing is undoable like other changes of rules
- [x] API: `get-dashboard`, `set-account-in-forecast`, `list-rule-suggestions`, `dismiss-rule-suggestion`; the page puts the
  rest of the dashboard together from the lists it already has (payments of the newest month, debts, savings, accounts)
- [x] Connect the screens (`DashboardRoute` is the first page of the app, `ForecastRoute` is `/forecast`; suggestions in Settings →
  Rules), e2e (`web/e2e/dashboard.spec.ts`); tests in `internal/server/dashboard_test.go` with isolation
- [ ] Look at the real app at desktop and phone width, light and dark
- Known deviations: new rules of a pack stay offered in Settings → Rules (the designed `Attention` has no kind for them); a
  suggestion can give a category or a debt, not a transfer (the wizard cannot start from one). The Storybook fakes
  (`useFakeDashboard.ts`, `useFakeRules.ts`) stay for the stories

### M9 Backups, phone access, polish (spec §11)

- [x] Screens in Storybook on invented data: Pages/Backups (is the budget safe, where the backups are, look into one before
  it is restored), Pages/General (about, phone access with its code, this computer), "What is new" after an update and for
  all versions, a line about backups in "Needs your attention", Pages/Login after too many wrong passwords
- [x] Every page at phone width in the three languages: nothing moves sideways. A check in `.storybook/preview.tsx` keeps it so
- [x] Daily backup, rotation, backup folder (with the window of Windows to choose one), what is in a backup without restoring it
  (`internal/backup` list and rotation, `internal/service/backups.go`; the first one is made when the first run ends)
- [x] Restore from the list and from a file, also in the first-run wizard (one code path: `Store.Inspect` for "look", `ReplaceWith`
  for the restore; a copy of the budget is made first and all logins end)
- [x] Limit repeated wrong passwords (`internal/service/throttle.go`), then listen on the home network (`cmd/moneta/phone.go`);
  find the address and what is in the way (no network, public network, firewall); "Phone access" in the tray
- [x] Start with Windows (the Run key of the user, also written by the installer), language for new members
- [x] Release notes with links to pages (`internal/whatsnew`; a note is a sentence or `{text, to}`)
- [x] API: `internal/api/backups.go`, `computer.go`; hooks in `web/src/api/backups.ts`, `computer.ts`
- [x] Connect the screens (`BackupsRoute`, `GeneralRoute`, `NewsNotice` in `AppLayout`), e2e (`web/e2e/backups.spec.ts`)
- [ ] Performance check with several years of rows; a day of use from a real phone. Neither was done: the first needs a
  database of invented rows of several years, the second a phone on the home Wi-Fi (the §11 "done when" test)
- [ ] Not built, by choice: the update wizard above "notes" (levels 2 to 4 of §9.4) and code signing (§9.5)

### M11 Tags (spec §11)

- [x] Screens in Storybook on invented data: Pages/Reports (what each tag cost), Pages/Tag report (one tag by category and
  by month, for all time, a year or any days), Pages/Tags in Settings (new, name, colour, archive, delete)
- [x] Tags on the pages that exist: chips and a filter in Transactions, tags for one payment or for several at once,
  in the sheet of a payment, and in rules (beside a category, or as the only thing a rule does)
- [x] Migration (`00010_tags.sql`): `tags`, `transaction_tags` (one row per payment and tag, state `manual` | `rule` |
  `removed`, the rule), `rules.tags`; queries `tags.sql`
- [x] `internal/service/tags.go`: tags, marks by hand (taking one off is remembered), `tagChangesOf` (what the rules give,
  one code path for import, cash, "apply all", the preview and saving), the report (spent less what came back, transfers
  left out, payments of debts counted). Undo goes through `finish` (`undoData.Tags`, `undoData.Tag` for a deleted tag)
- [x] Rules: a rule adds tags beside its result or alone (`action = 'tags'`); preview says which payments get them
  (`Preview.Tagged`); deleting a rule keeps its tags as if people had put them
- [x] API (`internal/api/tags.go`, `tags` on payments, `tag` filter) and hooks (`web/src/api/tags.ts`); the screens are
  connected (`TagsRoute`, `ReportsRoute`, `TagReportRoute`, Transactions, Rules, Rule)
- [x] Tests (`internal/server/tags_test.go`), e2e (`web/e2e/tags.spec.ts`)

### M13 Bank connection (spec §11, §8.5)

Built before Enable Banking answered (§12 question 19): the owner lifted that condition on 2026-12-23. If they say no,
the milestone is taken out.

- [x] Client (`internal/enablebanking`), service (`internal/service/banks.go`, `bankread.go`), migration `00011_banks.sql`;
  payments go in through the same `addBatch` as a statement, so rules, transfers and undo work alike
- [x] Keys encrypted by Windows, outside the database and backups; only on this PC
- [x] Settings → Bank connections, its Storybook states, messages in "Needs your attention", a connected account
  refuses files
- [x] The return page (`pages/bank`) and the workflow that publishes it; pasting its address is the backup
- [x] **Owner:** set the repository's Pages source to "GitHub Actions"; the return page is online (2026-12-24)
- [ ] Try it with real accounts (Swedbank, Revolut): the trial's program is not the app's code. Connecting Revolut by
  pasting the address works (2026-12-24, after the paste box stopped cutting it); reading payments and Swedbank are
  still to be confirmed
- [ ] Pictures in the setup guide (it is text now)
- [ ] "Make a new account" while matching; now the guide sends people to the Accounts page first

## Decisions

The decisions taken, and the notes for later milestones, are in [decisions.md](decisions.md). Read it when a decision is in question.

## Open questions still waiting for the owner

Spec §12 questions 3, 4, 6–11, 13–16, 18 and 19 are still open (19: M13 was built without waiting for it). When the owner answers one, move it to [decisions.md](decisions.md).

The Latvian and Russian texts (UI, server messages, installer questions, release notes) were written
by the agent and need a native reader's check. The standard Latvian texts of the installer are the
unofficial translation from the Inno Setup project (`installer/Latvian.isl`).

## Deviations from the spec

- Bank connection (§8.5): the setup guide has no pictures, and matching offers existing accounts only (see M13).
- The uninstaller asks whether to delete the budget too (No is preselected) instead of showing a tick
  box (§9.4): Inno Setup has no page for it. A silent uninstall keeps the data.
- Settings has its own menu inside the page; the main menu has one "Settings" entry (§6.1 lists its
  pages, but does not say where they go). Reports are not in the menu until they exist.
