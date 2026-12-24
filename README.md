# Moneta

A household budget app for Windows. Import your bank statements, see where the money goes, pay
off debts faster and plan savings. Everything stays on your own PC. The app is in English,
Latvian and Russian.

Optional: payments can also arrive from your bank by themselves (Settings, Bank connections). This goes through
[Enable Banking](https://enablebanking.com), a licensed company; each adult registers there for free with their own
accounts. It only reads.

It does: accounts of the whole family, import of bank statements, categories and rules, transfers and savings,
debts with a payoff plan, recurring payments, a forecast until payday, tags, backups, and use from a phone at home.

## Install

1. Download `Moneta-Setup-<version>.exe` from the [latest release](https://github.com/tahq69/moneta/releases/latest)
   and open it.
2. The file is not signed yet, so Windows may say "Windows protected your PC": choose **More info**, then
   **Run anyway**.
3. Moneta opens in your browser and asks for your name and a password. Write the password down: it cannot be recovered.

Updates are offered inside the app. Your data is backed up before each one.

## Report a problem

Write at [GitHub Issues](https://github.com/tahq69/moneta/issues), in English, Latvian or Russian, and attach the log:

- Moneta runs: right-click its icon near the clock, choose "Open data folder", open `logs` and take `moneta.log`
  (and `crash.log` if Moneta closed by itself).
- Moneta does not start: press Windows+R, paste `%LOCALAPPDATA%\Moneta\logs` and press Enter.

Issues are public. Never attach your budget, backups, bank statements or key files, and read through a log before
you send it.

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
