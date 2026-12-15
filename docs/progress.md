# Progress and decisions

Where the build is, what was decided, and where it departs from [spec.md](spec.md). Update this
file in the same change as the work it describes.

## Current focus

**M0 Foundation**: the app itself is done (data folder, database, login, layout, tray). What is
left is getting it to people: installer, release workflow, update check and the installer smoke
test. They need a GitHub repository first (spec §12 questions 14 and 15).

## Milestones

Status: ☐ not started · ◐ in progress · ☑ done

| | Milestone | Size | Status |
| --- | --- | --- | --- |
| M0 | Foundation | M | ◐ |
| M1 | People and accounts | S | ☐ |
| M2 | Import engine and profiles | L | ☐ |
| M3 | Transactions and categories | M | ☐ |
| M4 | Rules engine and the wizard | L | ☐ |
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
- [x] Layout: sidebar (collapsible, sheet on phones), header, preferences (language switch en/lv/ru, theme)
- [x] Empty pages for every section (§6.1)
- [x] Single instance, port choice (47800 → free port, remembered), opens the browser
- [x] Tray icon (fyne.io/systray): Open, Phone access (disabled until M9), Open data folder, Check for updates (disabled until the update check exists), Quit
- [ ] Way for the installer to close a running app before it replaces the files (e.g. `moneta.exe --quit`), and a start without opening the browser for "start with Windows"
- [ ] Program icon and version inside the .exe (only the tray has the icon now)
- [ ] Installer (Inno Setup, per user), release workflow, `checksums.txt`, GitHub Release
- [ ] Update check (GitHub Releases API, at most daily) and install with SHA-256 verification
- [ ] Installer smoke test in CI (install previous release, add data, install new, data still there)
- [x] Playwright e2e against the built .exe (first slice)

**Done when** a non-technical person can download the installer, start the app, create a login,
and later install v0.0.2 over it without losing anything.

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

## Open questions still waiting for the owner

Spec §12 questions 1–16 and 18 are still open. When the owner answers one, move it to Decisions.

The Latvian and Russian texts (UI, server messages, release notes) were written by the agent and need
a native reader's check.

## Notes for later milestones

- M1: the first-run step (`SetupPage`, `service.Auth.Setup`) grows into the wizard of spec §3.1.
- M9, before phone access: limit repeated wrong passwords. While the app only listens on
  127.0.0.1 the slow bcrypt check is enough. Backup rotation is also M9; pre-update backups are
  kept forever until then.

## Deviations from the spec

- Settings has its own menu inside the page; the sidebar has one "Settings" entry (§6.1 lists its
  pages, but does not say where they go). Reports are not in the sidebar until they exist.
- The phone menu's hidden title for screen readers ("Sidebar") is English: it is inside the
  generated shadcn component, which we do not edit.
