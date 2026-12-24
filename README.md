# Moneta

**See where your family's money goes, pay off debts and plan savings.** Moneta is a free budget app for Windows, in
English, Latvian and Russian. Your budget stays on your own computer: there is no account to create with us.

[**Download Moneta**](https://github.com/tahq69/moneta/releases/latest) · [How to install](#install) ·
[Report a problem](#report-a-problem)

![The first page of Moneta: how much money is free until payday, what needs your attention and what has to be paid next](docs/screenshots/dashboard.jpg)

The pictures show an invented family.

## What you can do

### Know where the money went

Download a statement from your internet bank and give it to Moneta. It sorts the payments into groups such as
groceries or housing, and learns how you want the rest sorted.

![The payments of a month, with a ring that shows how much was spent on what](docs/screenshots/transactions.jpg)

### Get out of debt sooner

Enter your loans and cards. Moneta shows when you will be free of them, and how much sooner if you pay a little more.

![Debts, the month when they are all paid off and a chart of how they shrink](docs/screenshots/debts.jpg)

### Not forget a bill

See what still has to be paid this month, and notice when a price goes up.

![A calendar of the month with the bills that are still to pay](docs/screenshots/recurring.jpg)

### Watch your savings grow

See what you have put aside and where it is.

![Savings, what was paid in and taken out each month](docs/screenshots/savings.jpg)

### Look on your phone

At home, you can also open Moneta on your phone, over your own Wi-Fi.

<p>
  <img src="docs/screenshots/phone-dashboard.jpg" width="300" alt="The first page of Moneta on a phone">
  <img src="docs/screenshots/phone-transactions.jpg" width="300" alt="The payments of a month on a phone">
</p>

## Which banks work

- **Swedbank and Revolut** statements (CSV files) are recognised by themselves.
- **Other banks:** download a CSV file and show Moneta once which column is which.
- **If you want,** payments can also arrive from your bank by themselves. This goes through
  [Enable Banking](https://enablebanking.com), a licensed company; each adult registers there for free with their own
  accounts. Moneta can only read them. It cannot send money.

## Install

You need a computer with Windows.

1. Download `Moneta-Setup-<version>.exe` from the [latest release](https://github.com/tahq69/moneta/releases/latest)
   and open it.
2. Windows may say "Windows protected your PC", because the file is not signed yet. Choose **More info**, then
   **Run anyway**.
3. Moneta opens in your web browser and asks for your name and a password.

**Write the password down. It cannot be recovered.**

Moneta tells you when there is a new version, and makes a backup of your budget before it updates.

## Report a problem

Write at [GitHub Issues](https://github.com/tahq69/moneta/issues), in English, Latvian or Russian (you need a free
GitHub account), and attach the log, a file that says what went wrong:

- **Moneta runs:** right-click its icon near the clock, choose "Open data folder", open `logs` and take `moneta.log`
  (and `crash.log` if Moneta closed by itself).
- **Moneta does not start:** press Windows+R, paste `%LOCALAPPDATA%\Moneta\logs` and press Enter.

Everyone can read what is written there. Never attach your budget, backups, bank statements or key files, and read
through a log before you send it.

## License

Moneta is free software under the [MIT license](LICENSE). The licenses of the libraries it uses are in
Settings > General.

---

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

The pictures above are stories of `task storybook` (Pages > Dashboard, Transactions, Debts, Recurring, Savings) in the
light theme: take them again when those pages change a lot.

### Releasing a version

1. Write what is new, in three languages, in `internal/whatsnew/notes/<version>.json`.
2. Commit, then push a tag such as `v0.1.0`.

GitHub then tests the version, builds the installer and publishes it as a release. Installed apps
offer the update within a day.

Real bank statements and databases must never be committed: tests use made-up data only.
