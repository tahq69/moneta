# Moneta: agent guide

Moneta is a household budget app for Windows: one Go program (`moneta.exe`) that serves a JSON
API and an embedded React UI on `127.0.0.1`, with a tray icon, an installer and in-app updates.
Users are non-technical families (first ones in Latvia). Priorities: pay off debts, see where
the money goes, plan savings.

## Sources of truth

- **[docs/spec.md](docs/spec.md)**: the product spec and milestones M0–M13 (without M10, dropped, and M12, which has
  no release yet). Read the sections
  a task touches before writing code (each milestone in §11 lists them). It is a living
  document: when the build changes the plan, update the spec in the same change.
- **docs/releases/**: `v<version>.md` is the work plan of a release; [vx.x.x.md](docs/releases/vx.x.x.md) has the features
  without a release (with the tax refund, M12). Build from it only what the owner moved into a release.
- **[docs/progress.md](docs/progress.md)**: where the build is now (milestone checklist), open questions and
  known deviations. Read it at the start of every session; update it when a task is done.
- **[docs/decisions.md](docs/decisions.md)**: the decisions taken (incl. answers to the spec's §12 open questions)
  and notes for later milestones. Read it when a decision is in question; add to it when one is made.
- This file: how to work in the repo. Keep it current when conventions change.

## Commands (go-task; run from the repo root)

| Command | What |
| --- | --- |
| `task setup` | pnpm install + download Go modules and tools |
| `task dev` | Go API with live reload on :8080 + Vite on :5173 → open http://localhost:5173 |
| `task storybook` | Every component, block and page with fake data → http://localhost:6006. No Go server needed |
| `task gen` | Regenerate the sqlc code (`internal/store/db`) and `web/src/api/openapi.json` + `schema.d.ts`. **Run after any API, query or migration change** |
| `task test` | `go test ./...` + Vitest, incl. every story in light and dark (in Edge) |
| `task lint` | go vet, golangci-lint, oxlint, tsc |
| `task fmt` | gofumpt + goimports |
| `task vuln` | govulncheck (needs the network); the release workflow runs it |
| `task build` | `bin/moneta.exe` (GUI subsystem, UI embedded); `task build:console` keeps a console |
| `task e2e` | Playwright (Edge, desktop + phone size) against `bin/moneta-console.exe` |
| `task check` | Generated types up to date, lint, test, build, e2e. **Must pass before a commit**: CI on a push has no stories, e2e or installer (only a release runs them) |
| `task smoke` | Installs, updates and uninstalls "Moneta Test" with real installers. Run it when the installer, update, start or quit code changes; a release always does |
| `task release VERSION=1.2.3 REPOSITORY=owner/name` | Installer + `checksums.txt` in `bin/release`; normally only the release workflow runs it |

Single Go test: `go test ./internal/server -run TestHealth`. Single web test:
`pnpm --dir web exec vitest run src/lib/format.test.ts`.

Environment: Windows 11, PowerShell and Git Bash. Go and Task were installed with winget; a
new shell may be needed for them to be on PATH (Go: `C:\Program Files\Go\bin`). Go dev tools
(air, golangci-lint, sqlc) are pinned in `tools/go.mod` and run as
`go tool -modfile=tools/go.mod <tool>`; add new ones with
`go get -modfile=tools/go.mod -tool <pkg>@latest`. Never install them globally.

## Layout

```text
cmd/moneta/          main.go: flags (--dev, --addr, --data-dir), `moneta openapi <file>`, dev and desktop
                     mode, --background, --quit; app.go: start/stop of database + server, port choice;
                     phone.go: the sockets on the home network (phone access); winres/: icon and version of the .exe
internal/api/        Huma handlers, thin: validate → call service → respond. Register in api.Register
internal/server/     mux wiring: /api/* → Huma, unknown /api/* → 404, everything else → embedded SPA;
                     host and cross-site guards. The API tests live here (helpers_test.go)
internal/service/    business logic: auth.go (first run, logins), people.go, accounts.go, imports.go, categories.go,
                     transactions.go (month summary, cash), rules.go (preview and save in one plan, undo, packs),
                     classify.go (what a payment is: state, apply, settle), transfers.go (marks, answers, savings,
                     counts), debts.go (debts, plan, schedule), debtrules.go (which debt a rule gives),
                     series.go (recurring payments: month, suggestions, links of payments, rules about them),
                     tags.go (tags, marks of payments, what rules add, the report of a tag),
                     dashboard.go (the forecast and "Needs your attention" put together from the other services),
                     suggestions.go (rules people would make: what is chosen by hand again and again),
                     backups.go (list, make, look, restore, folder, the daily job), computer.go (phone access, start with
                     Windows, language for new members, release notes), throttle.go (wrong passwords wait)
internal/rules/      the rules engine: conditions, Fits, Decide; pure functions, no database
internal/transfers/  the matcher, withdrawals to wallets, counted cash, chains of savings; pure functions
internal/debts/      the payoff plan, what is left, payments matched to a schedule, progress; pure functions
internal/recurring/  what is due in a month, price changes, stopped payments, detection of suggestions; pure functions
internal/forecast/   which expected payments count, the payday, what is free until payday; pure functions
internal/enablebanking/ client of Enable Banking (bank connections, spec §8.5). Only reads; tests use a fake server
pages/               GitHub Pages: the page a bank sends the browser back to; it sends only to this PC
internal/session/    logins behind a cookie (scs + our store)
internal/store/      Open (backup → migrate → version check), Tx; queries/*.sql → generated db/
internal/migrations/ goose SQL files, embedded
internal/sqlitedb/   how SQLite files are opened (WAL, foreign keys, immediate transactions)
internal/backup/     make, check, list, copy and restore snapshots; which ones rotation removes (pure, tested by table)
internal/datadir/    data folder, settings.json, secret.key
internal/i18n/       server texts (API errors, tray, start errors): locales/{en,lv,ru}.json
internal/desktop/    Windows only: single instance, tray, message box, opening the browser, quit request,
                     starting the installer; host_windows.go and powershell_windows.go: start with Windows (Run key),
                     the folders offered for backups, the folder window, what stands in the way of phones
internal/logging/    slog to file or console
internal/whatsnew/   release notes as data: notes/<version>.json = `{date, notes: {en, lv, ru}}`, a note is a sentence or
                     `{text, to}` (a page to open)
internal/update/     update check (GitHub Releases), checked download of the installer
internal/importer/   statement parser, pure functions, no database; golden files in testdata/, schedules of lenders (schedule.go)
internal/packs/      ready-made statement formats, categories and rules (rules/*.json) as JSON data, embedded. A
                     ready-made rule's key never changes: households remember it
web/                 React app (Vite); web/embed.go embeds web/dist into the Go binary; web/licenses.ts writes
                     licenses.txt of what ships into the build
web/.storybook/      Storybook setup; fakeApi.ts answers the API calls of the stories
testdata/            invented statements; db/ invented rows of each released version (.sql), for the upgrade test
installer/           Inno Setup script, build.ps1, smoke test, release notes for GitHub
tools/               separate Go module pinning dev tools
docs/                spec.md, progress.md, decisions.md, releases/ (plans), open-banking.md (research behind M13)
```

Follow spec §9.1 for new packages. Packages marked "to come" are created by the milestone that
needs them; don't make empty ones.

## Rules that are never broken (spec §2)

- **Money is integer cents** (`int64` in Go, `number` checked with `Number.isInteger` in TS).
  Negative = money out. Never floats, never `cents / 100` outside the formatter.
  Balance = `opening_balance + sum(amount - fee)`.
- **Household isolation.** Every query filters by the current user's household. An object from
  another household returns **404** (not 403). Every endpoint gets an isolation test.
- **Traceable decisions.** Anything the app classifies records its source (`manual` | `rule` |
  `auto_match` | `import`), the rule id, and `locked` for manual choices.
- **Preview uses the same code path as the real run.** Implement the operation once with a
  "dry run" switch; never a separate preview implementation.
- **Manual choices win.** Rules and re-runs never touch locked rows.
- **Imports are undoable** as a batch, including everything derived (transfers, mirrors, links).
- **Updates never lose data.** Migrations are append-only (never edit a released migration),
  run on start after a backup, and an older app refuses a newer schema.
- **Privacy.** Real statements, databases, names, IBANs and amounts never go into git, tests,
  docs, logs, commit messages or chat output. Fixtures are invented. `slog` lines never contain
  personal data (no counterparties, descriptions, amounts, names).
- **i18n.** Every UI string exists in `en.json`, `lv.json` and `ru.json` (`web/src/locales/`).
  English is the main language: write it first; it is the default and the fallback. Plurals:
  English `_one/_other`, Latvian `_zero/_one/_other` (`_zero` also covers 10–20, 30 …), Russian
  `_one/_few/_many/_other`. API error messages are translated on the server from
  `Accept-Language` (unknown → English). No hard-coded user-facing text in components
  or Go errors shown to users.
- **Non-technical users.** No jargon in the UI; every error says what to do next.
- **Phone first for daily tasks** (~390px wide): classify transactions, dashboard.

## Backend conventions (Go)

- Stdlib `net/http` + Huma v2 (`humago` adapter). Operation IDs are kebab-case
  (`get-health`, `list-transactions`); paths live under `/api/`. The generated TS client depends
  on these, so renaming one is an API change.
- SQLite (`modernc.org/sqlite`, pure Go, WAL), **sqlc** for queries, **goose** for migrations.
  No ORM. Use transactions for multi-row writes.
- Errors: wrap with `fmt.Errorf("doing x: %w", err)`. A problem the user can fix is a
  `*service.Error` with a text key from `internal/i18n`; handlers return errors as they are, and
  `api/errors.go` translates them, picks the status, and logs and hides everything unknown.
- Every operation needs a login unless it is wrapped in `public()` (and listed in
  `TestOperationsNeedLogin`). Handlers get the user with `mustUser(ctx)`; pass its `HouseholdID`
  to every query.
- Tables are `STRICT`; times are UTC text `2026-03-05T10:00:00Z`; booleans are 0/1 with a CHECK and
  a sqlc override to `bool`.
- What a payment is (a category, a side of a transfer, or nothing, with source, lock, rule and `not_transfer`) is one
  `state` (`internal/service/classify.go`), written only by `apply`; `complete` makes the other side of a transfer
  follow. Changes people can undo go through `finish` (`internal/service/rules.go`): rules, marks of transfers,
  answers. It keeps the undo (only the newest one of a household; rows changed since are left alone). A category chosen
  by hand is `manual`, locked, and has no rule id.
- Derived rows are never decisions: after every write `settle` deletes and makes again the lines Moneta adds in accounts
  without statements (`mirror`) and the rows of cash counts. Call it after anything that changes payments or accounts.
- Importers and domain calculations (rules engine, transfers, payoff, recurring detection, forecast) are
  pure functions with table-driven tests. Importers get golden-file tests over fake statements
  (`testdata/statements`); `go test ./internal/importer -update` rewrites the golden files: read the diff.
- API tests: `httptest` + a temporary SQLite file per test with the real migrations.
- Requests in tests use `httptest.NewRequestWithContext(t.Context(), …)` (noctx linter).
- Formatting: gofumpt + goimports via `task fmt`; the linter config is `.golangci.yml`.

## Frontend conventions (web/)

- React 19, TypeScript 7 (native `tsc`), Vite 8, Tailwind CSS 4, shadcn/ui (`radix-nova`
  style, lucide icons), TanStack Query, i18next, Vitest + Testing Library, oxlint. pnpm only.
- Imports use the `@/` alias for `web/src`.
- **API**: only through `@/api/client` (openapi-fetch) with types from `schema.d.ts`, generated by
  `task gen`. Never hand-write API types. Don't edit `openapi.json` or `schema.d.ts` by hand.
  Wrap calls in `unwrap()`: it throws errors whose `message` is translated and can be shown as it
  is. Hooks per area live next to it (`@/api/session`).
- **shadcn**: add components with `pnpm --dir web dlx shadcn@latest add <name>`; never edit the
  files in `src/components/ui/`. Compose them in `src/components/`.
- A choice must not look like a button. In forms one choice is a `RadioList` (a `RadioGrid` for pictures), several are
  checkboxes in a list, on or off is a `SwitchField`. `TogglePill` is only for switching views and filtering what is shown.
- Theme tokens only (`bg-background`, `text-muted-foreground`, `text-positive`,
  `text-negative`, `warning`); light and dark. Charts: palette `--series-1..8` in a fixed order
  by entity, one y-axis, and every chart has a table view.
- Money via `formatMoney(cents, lang)`, dates via `formatDate` (`@/lib/format`), locale from the
  UI language (en-GB / lv-LV / ru-RU). Never a fixed locale, never `toFixed` on money.
- Confirmations: AlertDialog, never `window.confirm`. Notifications: sonner toasts.
- Pickers: the shadcn `Combobox` for every list, never a native `<select>`, also on phones; categories use
  `CategoryField` in forms and one `CategoryPicker` for a list of rows (spec §6.4); months use `MonthPicker`, never
  `<input type="month">`.
- Page content is left-aligned next to the menu (`AppDock`), max width 100rem. In `Columns` the side keeps its width
  and the list gets the rest. Rows that change their layout ask how wide the list is (`@container`), not the window.
- **Colours**: only from `src/palette.css` (look at Directions/Palette in Storybook first). `src/index.css`
  gives the steps their jobs (`--positive: var(--mint-700)`), components use only the jobs. A new colour
  is a new step in the palette; a test fails on colours written anywhere else in `index.css`. Messages:
  a `-soft` surface with normal text and an icon in the full colour, never a solid bright fill.
- Look ("Aura", spec §9.2): `src/index.css` has the jobs of the colours, the light behind the page and the `glass`
  utility. Glass is for the menu and one `Panel` per page, never inside another; divide a panel with
  `PanelSection`, not with cards. A page about one category sets `--tint` to its colour. Sizes of the
  generated shadcn parts are changed there too, by `data-slot`. The hand cursor of everything that can be pressed
  is one rule there: no `cursor-pointer` is needed on a button. `src/theme.test.ts` checks that text is
  readable on the light in every tint: run it after changing a colour.
- Router: TanStack Router, routes in code in `src/router.tsx`; `staticData.title` is the i18n key
  of the header title. `App.tsx` shows the first run or the login instead of the router.
- Pages in `src/pages/`, shared parts in `src/components/`, sections of the menus in `src/lib/nav.ts`.
- What belongs to the computer (folders, phone access, start with Windows) is shown only there: `onThisPc()` (`@/lib/device`),
  passed to pages as `here`.
- Forms: `TextField`, `MoneyField` (cents), `PercentField` (rates), `DateField` (never `<input type="date">`), `SelectField` (short
  lists), `SwitchField`, `FileField`, `SourceField` (a file or pasted text), `AccountField` (the other side of a
  transfer), `DebtField`, `SeriesField` (a recurring payment), `RadioGrid` (pictures, colours), `RadioList` (one choice out of a few,
  with or without details),
  `SearchField`, `FormError`, `SubmitButton`. Creating and changing a thing happens in a `FormSheet` with a `SheetForm`; `ConfirmDialog` asks before deleting. Lists are made of `ListRow` (a long one in a
  `LongList`). Names of accounts come only from `@/lib/accounts`, names and colours of categories from `useCategories`
  (`@/lib/categories`). Something to know about what is shown is a `Message`; a problem with a form is a `FormError`.
- A list people put in order is a `SortableList` (dnd-kit: mouse, touch, keyboard). Rules are described and named only by
  `describeRule` and `ruleName` (`@/lib/rules`). Scripts that move things ask
  `reducedMotion()` (`@/lib/motion`). Going to another month moves everything the same way: `useTurn` says the
  direction and keeps the old month while it leaves, `useCounted` runs amounts to their new value.
- Pages with the numbers on the light and one `Panel` beside them use `Columns`. Steps that follow each other in one
  place: `usePages` with `StepTitle`, `GrowingPanel` and `Slide` (see `ImportPage`, `WizardFrame`).
- What a table in a file means: `ColumnMapper` (shared), `StatementMapper` on top of it for statements. Debts over time:
  `BalanceChart` with `DebtYears` as its table. Recurring payments: `DueCalendar` (a month), `PeriodDots` (how regular),
  `AmountChart` (how much each time; the list beside it is its table). `MoneyRing` is the ring of the dashboard and, as
  `MonthSummary`, of a month. The days ahead: `ForecastChart` with the `ForecastRow`s beside it as its table
  (`@/lib/forecast` works out balances by day). An address for the camera is a `QrCode`. Tags are `TagChips` on a row, a `TagsField` in a form, one `TagPicker` for a
  list of rows; a tag is made and changed with `useTagSheet`. What something cost by month is `MonthBars` (with its own table). How much of a limit is used is a `LimitBar` with the numbers beside it. What counts for the tax refund and for whom: `TaxPaymentSheet` for one payment, `TaxQuestionsSheet` for what Moneta cannot know, kinds and colours from `@/lib/tax`. Cash: `useCash` opens the sheets to write down a payment and to count what is there, on any page. What a payment is called is `paymentName` (`@/lib/transactions`). Several rows at once: `tick` of `TransactionRow` and a `SelectionBar`. Something new that needs people is a kind of `Attention`
  (`@/lib/dashboard`), shown by `AttentionList`. "in 3 days" is `formatInDays`, "today, 08:12" is `formatWhen`, "2.4 MB" is `formatSize`. The app says "recurring payment", the code `series`. An answer that is asked again while people type: `useAnswer`.
- Pages whose API does not exist yet take data and actions as props; `.storybook/PrototypeStory.tsx` runs them on
  the invented family of `.storybook/fakeHousehold.ts`, the statements of `fakeStatements.ts`, the payments of
  `fakeTransactions.ts` (transfers have ids from 201), the rules of `fakeRules.ts`, the savings of `fakeSavings.ts`, the debts of `fakeDebts.ts` (with a simple payoff plan) and the recurring payments of
  `fakeSeries.ts` (with older payments, ids from 5001). `today` of `PrototypeStory` is the last day that has happened.
  `fakeTags.ts` has the tags and older payments with them (ids from 7001), `useFakeTags.ts` adds up what they cost.
  `fakeTax.ts` has payments for the tax refund (ids from 8001) and the limits, `useFakeTax.ts` works out the report.
  `fakeCash.ts` has payments in cash (ids from 9001) and works out what a count found, `useFakeCash.ts` has the wallets.
  `fakeTransfers.ts` joins and frees the two sides of a transfer. `useFakeDashboard.ts` works out the days ahead and what
  needs people from all of them. `useFakeComputer.ts` (`fakeComputer.ts`) has the backups, the phone access and the releases;
  `onPhone` of `PrototypeStory` is a person on a phone at home.
  Their milestone connects them and deletes that part.
- **Storybook**: every component, block and page has stories, for each state people can meet (empty,
  error, waiting, phone). Groups: `UI/` (shadcn parts), `Components/`, `Blocks/`, `Pages/`.
  - `X.stories.tsx` sits next to `X.tsx`; for the generated shadcn files it is in `src/stories/ui/`.
  - Format: `import preview from '#.storybook/preview'`, `preview.meta({…})`, `meta.story({…})`.
    Always `export const X = meta.story(…)` or `X.extend(…)`: `export const X = other` is left out of the tests without a word.
  - A page that needs the app's layout and links uses `PageStory` with a `path`. Other answers of the
    server: `parameters.api`, e.g. `{ 'GET /api/update': fails('…') }`; it is typed by the schema, and `{id}` in a path
    matches any id. By default the people and accounts are the family of `fakeHousehold.ts`, and changes last until the
    story restarts.
  - Stories that call the API or open dialogs get `docs: { story: { inline: false, height } }`.
  - Every story is also a test: it must render, pass its `play` and have no accessibility problems,
    in light and dark. One story file: `pnpm --dir web exec vitest run src/pages/LoginPage.stories.tsx`.
  - In a phone story with `layout: 'fullscreen'` nothing may be wider than the screen (`afterEach` in `preview.tsx`).
  - Stories run with reduced motion in tests. Give every animation a `prefers-reduced-motion` answer, so people who
    turned animations off, and the tests, see the result at once.
  - Data is invented, like everywhere (see Privacy).

## How to work on a task

1. Read `docs/progress.md`, then the spec sections for the task (the spec's Contents lists them; search
   with `Grep` before reading whole files, to keep token use down).
2. If the spec is ambiguous or touches an open question (§12) not yet answered in decisions.md,
   ask the owner rather than guessing; if a sensible default exists, take it and record it in
   decisions.md as a decision ("assumed, confirm later").
3. Domain logic: write the tests first (spec §11 lists tests to carry over per milestone).
4. Implement in small vertical slices: migration → sqlc query → service → handler → `task gen`
   → UI → strings in all three locales.
5. Run `task check`. Check screens at desktop and ~390px width, in light and dark.
6. Update `docs/progress.md` (tick items) and `docs/decisions.md` (add decisions), and the spec or this file if the plan or a
   convention changed.
7. Commit only when asked. Branch first if on `main` once the repo has a remote. Conventional
   commit messages (`feat(import): …`, `fix(rules): …`, `chore: …`).

**Releasing** (only when the owner asks): write `internal/whatsnew/notes/<version>.json` in three
languages, commit, push the tag `v<version>`. `.github/workflows/release.yml` does the rest.

**Done means** (spec §11): backend tests for each behaviour incl. household isolation; `task
check` passes; screens checked at desktop and phone width in both themes; every string in en,
lv and ru; this guide, the README and the spec updated where behaviour or plan changed.

## Gotchas

- `internal/store/queries/*.sql` must be plain ASCII, comments too: sqlc silently cuts the end
  off a query after a non-ASCII character (a test checks this).
- Tests that run the program need `--dev` (no tray, no browser, exact `--addr`).
- A damaged database (`store.ErrDamaged`) is replaced only from `cmd/moneta/recover.go`, after a yes. Crashes are in
  `logs/crash.log`.
- `web/dist/.gitkeep` must exist for `//go:embed all:dist` to compile; `pnpm build` recreates
  it after Vite empties the folder. Without a built UI the server answers 503 with a hint.
- `go vet ./...` and the linter walk into `web/`, because `web/embed.go` is a Go package. Keep
  other Go files out of `web/`.
- openapi-typescript needs the TypeScript 5 compiler API, so `task gen` runs it pinned through
  `pnpm dlx` with `typescript@5.9.3`; the app itself uses TypeScript 7. The same applies to any
  other tool that imports `typescript` as a library.
- gofumpt needs `module-path: moneta` (set in `.golangci.yml`) because the module path has no dot.
- `-H=windowsgui` builds have no stdout: use `task build:console` or `--dev` to see logs.
- `bin\moneta.exe` without options is the real app: it uses `%LOCALAPPDATA%\Moneta`. Pass
  `--data-dir` when you try things out.
- Never change the `AppId` in `installer/moneta.iss`: Windows would install the next version as a
  second program.
- Updates are off in every build without a repository (`REPOSITORY`), so also in `task dev`.
- The return address of a bank (`service.BankReturnPage`) is registered by every person at Enable Banking: never
  change it. A change of `pages/` is published by `.github/workflows/pages.yml`.
- Keys of bank connections are files in `<data>/bank-keys`, encrypted by Windows for this account: never in the
  database, a backup or a log. Payments from a bank come in through `addBatch`, like those of a statement.
- What belongs to the computer (folder choice, phone switch, start with Windows, opening folders) is guarded in the API by
  `onlyOnPc` (`internal/api/login.go`): a request from a phone gets 403. Tests make a phone with `app.phoneClient()`.
- Tests of the server get `fakeHost` and `fakePhone` (`helpers_test.go`) instead of Windows and the sockets. A new app has no
  backup, so "Needs your attention" asks for one: call `app.backedUp()` in a test that expects an empty dashboard.
- The shadcn combobox has no names for screen readers on its arrow and its popup: use `showTrigger={false}`
  with your own named `ComboboxTrigger`, and `aria-label` on `ComboboxContent` (see its stories).
- Lists that open inside a sheet must be inside its element (`useSheetElement`, done in `SelectField`): the dialog
  blocks everything outside.
- The full story run is slow (both themes side by side), so stories must wait for what they need: a list that is still
  opening ignores presses, one that is still closing takes the next one. Testing Library waits 5 s in stories
  (`.storybook/preview.tsx`). axe's `scrollable-region-focusable` is off for combobox lists only (`.storybook/a11y.ts`):
  their options are reached with the arrow keys from the field. A story is tried a second time before it fails
  (`retry: 1` in `web/vite.config.ts`); one that fails alone is a real problem.
- Storybook reads props with `react-docgen`, because its own reader needs the TypeScript 6 compiler API.
- Default ports: 47800 for the installed app, 8080 for `--dev` (Vite proxies `/api` to it), 5173 for Vite,
  6006 for Storybook.
