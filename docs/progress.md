# Progress and decisions

Where the build is, what was decided, and where it departs from [spec.md](spec.md). Update this
file in the same change as the work it describes.

## Current focus

**M0 Foundation**: everything is built, and `task smoke` installs 0.0.1, updates it to 0.0.2 from
inside the app and finds the data again. What is left needs a public GitHub repository (spec §12
question 14): the CI and release workflows have never run on GitHub, and no version is published.
Then: release 0.0.1 and 0.0.2, install the first by hand, update, and close M0.

**UI prototype in Storybook** (owner's decision, before M1): design the pages with fake data first,
then build the functions behind them. Done: Storybook with everything that exists; the Aura look
on the menu, the header and all existing pages; the screens of M1 (accounts, members, first-run wizard),
M2 (import, statement formats), M3 (transactions with the month summary, categories) and M4 (rules, the page that
makes a rule from a payment, ready-made rules). They take their data as props and are not in the app yet: their
milestones add the API, then `router.tsx` and `App.tsx` use them. Waiting for the owner's comments on them. Next:
the screens of M5 (transfers and savings), then the later pages.

## Milestones

Status: ☐ not started · ◐ in progress · ☑ done

| | Milestone | Size | Status |
| --- | --- | --- | --- |
| M0 | Foundation | M | ◐ |
| M1 | People and accounts | S | ◐ |
| M2 | Import engine and profiles | L | ◐ |
| M3 | Transactions and categories | M | ◐ |
| M4 | Rules engine and the wizard | L | ◐ |
| M5 | Transfers and savings | L | ☐ |
| M6 | Debts | L | ☐ |
| M7 | Recurring series | M | ☐ |
| M8 | Dashboard and forecast | M | ☐ |
| M9 | Backups, phone access, polish | M | ☐ |
| M10 | (optional) Move data from v1 | M | ☐ |
| M11 | Tags | M | ☐ |
| M12 | Tax refund report | M | ☐ |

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
- [ ] Migration, queries, service and API: persons, accounts, balances; the wizard's answers in one transaction
- [ ] Restore from a backup file in the first run
- [ ] Connect the screens, replace `SetupPage` with `SetupWizard`, e2e

### M2 Import engine and profiles (spec §11)

- [x] Screens in Storybook on invented data: Pages/Import (file or pasted text, unknown file, columns, check and
  account, result, history with undo), Pages/Statement formats, Blocks/ColumnMapper
- [ ] Reading files on the server (CSV, XLSX, pasted text), formats as data (Swedbank, Revolut), detection
- [ ] Swedbank Life XLS as a built-in format
- [ ] Import: accounts by statement key, duplicates, opening balance, comparison with the bank, history, undo
- [ ] Show the learned statement keys in the account, with "forget" (§4.3): not designed yet
- [ ] Connect the screens, e2e

### M3 Transactions and categories (spec §11)

- [x] Screens in Storybook on invented data: Pages/Transactions (list, filters, search, choosing a category, one payment
  with its note and raw line, month summary), Pages/Categories, Blocks/CategoryPicker
- [ ] Migration with the default categories (§10.4) in three languages, each with a picture and a colour
  (proposal: `web/.storybook/fakeTransactions.ts`)
- [ ] Queries, service and API: categories (delete with "move to"), transactions (filters, search, pages of 100),
  category and note of a payment (locked), month summary, last used categories
- [ ] Connect the screens (the filters are the search part of the address: `readFilters`), e2e on a phone. Keep the
  old month on the page while the next one is loading, or the ring has nothing to turn from

### M4 Rules engine and the wizard (spec §11)

- [x] Screens in Storybook on invented data: Pages/Rule (from a payment, new, change; on phones in two steps),
  Pages/Rules (order, search, one rule, ready-made rules, apply all), the step "Starter rules" of the first-run wizard,
  and the ways in from Pages/Transactions and from the last page of an import
- [ ] Migration, queries and service: rules with conditions and order; the engine as a pure function, tests first
- [ ] Rule packs as data files (`internal/packs/`), `seed_key`, new rules of a pack offered after an update
- [ ] API: check a draft over the last 1000 payments, save and apply with undo, apply all, order, delete with a
  choice. The shapes the screens expect are in `web/src/lib/rules.ts`; `web/.storybook/useFakeRules.ts` shows what
  each action has to do
- [ ] Rules run on import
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
| 2026-12-15 | Look of the app: the "Aura" direction (soft light that takes the colour of the chosen category, one glass panel, a floating icon menu, Geologica). On phones the menu shows icons without labels | Owner decision, after comparing candidates in Storybook (`web/src/stories/directions/`). The sketch there stays until the real dashboard replaces it |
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
| 2026-12-15 | Choosing a category saves at once, and the message offers "Undo" (assumed, confirm later). A payment that had none opens the page of a rule instead, see below | Two presses per payment on a phone |
| 2026-12-15 | Until M5 and M6 the filter by kind has only money in and money out. Choosing many rows at once stays an idea (§5.2) | There is nothing behind them yet |
| 2026-12-15 | The first category of a payment opens the page of a rule, with "Only this payment" beside "Create the rule"; changing a category that is there saves at once, and its message offers "Make it a rule" and "Undo" (assumed, confirm later: the spec's reading of the owner's request, §5.3) | Every new shop becomes a rule, quick fixes stay quick |
| 2026-12-15 | Words of the payment are buttons: press them to say what the rule looks for. Several words in one condition mean "any of them"; all conditions together must fit (assumed, confirm later) | No separate "or" groups to explain; series (M7) can still have them in the data |
| 2026-12-15 | A rule is called by what it does ("Corner Shop → Groceries") until somebody types a name (assumed, confirm later) | One field less, and the name follows the language and the words |
| 2026-12-15 | The check before saving has a group "No longer fit" when a rule is made narrower: its payments go to the other rules or lose their category (assumed, confirm later) | Otherwise payments would change without being shown |
| 2026-12-15 | New rules of the family go below its other ones and above the ready-made ones; "Put it first" moves one to the top (assumed, confirm later) | What people decide wins over what we ship, and an old rule does not stop working because of a new one |
| 2026-12-15 | The UI says "ready-made rules", not "rule packs". Adding them changes no payments by itself: "Apply all rules" does, after showing what changes (assumed, confirm later) | "Pack" says nothing to a family, and nothing changes unseen |
| 2026-12-15 | Deleting a rule that sorted payments offers two ways in one dialog: keep their categories or clear them | Spec §6.6 |
| 2026-12-15 | The "…" menu of a row is only where the list is wide enough; on phones and small windows a press on the payment opens its sheet with the same actions (assumed, confirm later) | No room, and small targets next to each other |
| 2026-12-15 | Dragging uses dnd-kit (`SortableList`): mouse, touch and keyboard, with spoken messages in three languages | The order of rules decides, so everybody must be able to change it |

## Open questions still waiting for the owner

Spec §12 questions 1–16 and 18 are still open. When the owner answers one, move it to Decisions.

The Latvian and Russian texts (UI, server messages, installer questions, release notes) were written
by the agent and need a native reader's check. The standard Latvian texts of the installer are the
unofficial translation from the Inno Setup project (`installer/Latvian.isl`).

## Notes for later milestones

- M5–M7: the page of a rule has only the action "category" now. Transfers, debts and series add a choice at its top
  (`RulePage`) and their entries to `TransactionMenu` and `TransactionSheet`. Suggestions (§7.10) are M8.
- M1: the first-run step (`SetupPage`, `service.Auth.Setup`) grows into the wizard of spec §3.1.
- M9, before phone access: limit repeated wrong passwords. While the app only listens on
  127.0.0.1 the slow bcrypt check is enough. Backup rotation is also M9; pre-update backups are
  kept forever until then.

## Deviations from the spec

- The uninstaller asks whether to delete the budget too (No is preselected) instead of showing a tick
  box (§9.4): Inno Setup has no page for it. A silent uninstall keeps the data.
- Settings has its own menu inside the page; the main menu has one "Settings" entry (§6.1 lists its
  pages, but does not say where they go). Reports are not in the menu until they exist.
