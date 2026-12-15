# Progress and decisions

Where the build is, what was decided, and where it departs from [spec.md](spec.md). Update this
file in the same change as the work it describes.

## Current focus

**M0 Foundation**: the walking skeleton is in place; next is the data folder, SQLite and
migrations.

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
- [ ] Choose the router (TanStack Router suggested) and record it below
- [ ] Data folder (§9.4): `%LOCALAPPDATA%\Moneta`, `--data-dir`, `settings.json`, `secret.key`
- [ ] SQLite (WAL, modernc), goose migrations embedded, run on start with a pre-migration backup
- [ ] Schema version check: an older app refuses a newer database
- [ ] sqlc set up (`tools/go.mod`, `sqlc.yaml`, `task gen` runs it)
- [ ] Logs: slog to a rotating file (lumberjack) in `logs/`, console in `--dev`
- [ ] Households + users; login, logout, password change (scs sessions, bcrypt)
- [ ] Minimal first-run step: language (English preselected, Latviešu, Русский) + first user
- [ ] `last_seen_version` per user; release notes as in-app data (`internal/whatsnew/`)
- [ ] API error messages translated from `Accept-Language` (en/lv/ru, unknown → English); the UI sends the chosen language
- [ ] Layout: sidebar (collapsible, sheet on phones), header, preferences (language switch en/lv/ru, theme)
- [ ] Empty pages for every section (§6.1)
- [ ] Single instance, port choice (47800 → free port, remembered), opens the browser
- [ ] Tray icon (fyne.io/systray): Open, Phone access (disabled until M9), Open data folder, Check for updates, Quit
- [ ] Installer (Inno Setup, per user), release workflow, `checksums.txt`, GitHub Release
- [ ] Update check (GitHub Releases API, at most daily) and install with SHA-256 verification
- [ ] Installer smoke test in CI (install previous release, add data, install new, data still there)
- [ ] Playwright e2e against the built .exe (first slice)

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

## Open questions still waiting for the owner

Spec §12 questions 1–16 and 18 are still open. When the owner answers one, move it to Decisions.

## Deviations from the spec

None yet.
