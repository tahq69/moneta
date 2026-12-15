# Moneta

A household budget app for Windows. Import your bank statements, see where the money goes, pay
off debts faster and plan savings. Everything stays on your own PC. The app is in English,
Latvian and Russian.

> Status: early development (milestone M0). Not ready for use yet.

## For developers

Requirements: Windows (with Edge, for the end-to-end tests), Go (see `go.mod`), Node.js with
pnpm, and [Task](https://taskfile.dev).

```sh
task setup   # install dependencies
task dev     # API on :8080 with live reload + UI on http://localhost:5173
task check   # lint, tests, build and end-to-end tests, as in CI
task build   # bin/moneta.exe with the UI built in
```

- Product spec and milestones: [docs/spec.md](docs/spec.md)
- Progress and decisions: [docs/progress.md](docs/progress.md)
- Conventions for contributors and AI agents: [CLAUDE.md](CLAUDE.md)

Real bank statements and databases must never be committed: tests use made-up data only.
