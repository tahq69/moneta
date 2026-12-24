# Moneta

A household budget app for Windows. Import your bank statements, see where the money goes, pay
off debts faster and plan savings. Everything stays on your own PC. The app is in English,
Latvian and Russian.

Optional: payments can also arrive from your bank by themselves (Settings, Bank connections). This goes through
[Enable Banking](https://enablebanking.com), a licensed company; each adult registers there for free with their own
accounts. It only reads.

> Status: early development (milestones M0–M4: accounts, import, categories and rules). Not ready for use yet.

## For developers

Requirements: Windows (with Edge, for the end-to-end tests), Go (see `go.mod`), Node.js with
pnpm, and [Task](https://taskfile.dev).

```sh
task setup     # install dependencies
task dev       # API on :8080 with live reload + UI on http://localhost:5173
task storybook # every component, block and page with fake data, on http://localhost:6006
task check     # lint, tests, build and end-to-end tests; CI runs the quick part of it
task build     # bin/moneta.exe with the UI built in
task smoke     # build test installers, install, update and uninstall them
```

- Product spec and milestones: [docs/spec.md](docs/spec.md)
- Progress and decisions: [docs/progress.md](docs/progress.md)
- Conventions for contributors and AI agents: [CLAUDE.md](CLAUDE.md)

### Releasing a version

1. Write what is new, in three languages, in `internal/whatsnew/notes/<version>.json`.
2. Commit, then push a tag such as `v0.1.0`.

GitHub then tests the version, builds the installer and publishes it as a release. Installed apps
offer the update within a day. The installer is not signed yet, so Windows warns on the first
install: "More info", then "Run anyway".

Real bank statements and databases must never be committed: tests use made-up data only.
