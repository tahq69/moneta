-- +goose Up

-- Times are UTC text ("2026-03-05T10:00:00Z"); they sort and compare as strings.

CREATE TABLE households (
    id                INTEGER PRIMARY KEY,
    name              TEXT    NOT NULL,
    currency          TEXT    NOT NULL DEFAULT 'EUR',
    language          TEXT    NOT NULL,
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    categories_seeded INTEGER NOT NULL DEFAULT 0 CHECK (categories_seeded IN (0, 1))
) STRICT;

-- People of the household (spec section 3). A row of users is a person; the login is
-- optional, so children can own accounts. "Has or had a login": a username and a
-- password hash. "The login works": active.
CREATE TABLE users (
    id                INTEGER PRIMARY KEY,
    household_id      INTEGER NOT NULL REFERENCES households (id),
    -- Stored trimmed and in lower case, so logins ignore case in any alphabet.
    username          TEXT    UNIQUE,
    display_name      TEXT    NOT NULL,
    password_hash     TEXT,
    language          TEXT    NOT NULL,
    theme             TEXT    NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
    active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    -- Goes up on a password change; sessions from before it stop working.
    session_version   INTEGER NOT NULL DEFAULT 1,
    -- The newest app version whose "What's new" this user has seen (spec section 9.4).
    last_seen_version TEXT    NOT NULL DEFAULT '',
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK ((username IS NULL) = (password_hash IS NULL)),
    CHECK (active = 0 OR username IS NOT NULL)
) STRICT;

CREATE INDEX users_household ON users (household_id);

CREATE TABLE sessions (
    -- HMAC of the cookie's token, so a copy of the database holds no usable logins.
    token_hash BLOB    PRIMARY KEY,
    data       BLOB    NOT NULL,
    expires_at INTEGER NOT NULL -- Unix seconds
) STRICT;

CREATE INDEX sessions_expires_at ON sessions (expires_at);

-- Accounts (spec section 4). The name is put together from owner, bank and type.
CREATE TABLE accounts (
    id              INTEGER PRIMARY KEY,
    household_id    INTEGER NOT NULL REFERENCES households (id),
    -- NULL: shared by the household.
    owner_id        INTEGER REFERENCES users (id),
    -- Empty for cash.
    bank            TEXT    NOT NULL,
    type            TEXT    NOT NULL CHECK (type IN ('checking', 'card', 'savings', 'investment', 'cash', 'loan')),
    label           TEXT    NOT NULL DEFAULT '',
    -- Cents; negative when money is owed.
    opening_balance INTEGER NOT NULL DEFAULT 0,
    -- Cash only: the day of the opening balance, "2026-03-05".
    since           TEXT    CHECK (since IS NULL OR type = 'cash'),
    -- Investment only: what is paid in may give income tax back (spec section 7.11).
    tax             TEXT    CHECK (tax IS NULL OR (tax IN ('pension', 'life') AND type = 'investment')),
    archived        INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    -- Whether the money of an account counts as there to spend in the forecast (spec sections 6.12 and
    -- 7.7). On for every account; people leave out a card they rarely use.
    in_forecast     INTEGER NOT NULL DEFAULT 1 CHECK (in_forecast IN (0, 1)),
    CHECK ((bank = '') = (type = 'cash'))
) STRICT;

CREATE INDEX accounts_household ON accounts (household_id);
CREATE INDEX accounts_owner ON accounts (owner_id);

-- Statement formats (spec section 8.1; the code calls them import formats). A ready-made one
-- comes from internal/packs and has its seed_key; the household may change it.
CREATE TABLE import_formats (
    id              INTEGER PRIMARY KEY,
    household_id    INTEGER NOT NULL REFERENCES households (id),
    name            TEXT    NOT NULL,
    -- The bank it belongs to, for new accounts; may be empty.
    bank            TEXT    NOT NULL DEFAULT '',
    -- Ready-made: the name of its file in internal/packs, and the version it was copied from.
    seed_key        TEXT,
    seed_version    INTEGER NOT NULL DEFAULT 0,
    -- A ready-made one whose columns the household changed: newer versions are only offered.
    changed         INTEGER NOT NULL DEFAULT 0 CHECK (changed IN (0, 1)),
    -- JSON: the names of the columns in its files, and how to read them (importer.Settings).
    headers         TEXT    NOT NULL,
    settings        TEXT    NOT NULL,
    -- The account of the last file read with it, offered when a file has no statement key.
    last_account_id INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
    last_used       TEXT,
    UNIQUE (household_id, seed_key),
    CHECK (changed = 0 OR seed_key IS NOT NULL)
) STRICT;

-- Statement keys (spec section 4.3): the account number a file names, learned when the file is
-- imported into an account.
CREATE TABLE account_statement_keys (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    account_id   INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    -- Upper case without spaces, for matching; shown as it was in the file.
    key          TEXT    NOT NULL,
    shown        TEXT    NOT NULL,
    UNIQUE (household_id, key)
) STRICT;

CREATE INDEX account_statement_keys_account ON account_statement_keys (account_id);

-- One import of a statement (spec section 8.2, step 7). Undo deletes it with its payments.
CREATE TABLE import_batches (
    id                INTEGER PRIMARY KEY,
    household_id      INTEGER NOT NULL REFERENCES households (id),
    account_id        INTEGER NOT NULL REFERENCES accounts (id),
    file_name         TEXT    NOT NULL,
    -- The name of the format then; the format may be renamed or deleted later.
    format_name       TEXT    NOT NULL,
    date_from         TEXT    NOT NULL,
    date_to           TEXT    NOT NULL,
    added             INTEGER NOT NULL,
    known             INTEGER NOT NULL,
    skipped           INTEGER NOT NULL,
    -- Cents: the closing balance of the statement and Moneta's balance on its last day.
    statement_balance INTEGER,
    moneta_balance    INTEGER,
    -- The first import of an account sets its opening balance; undo puts this one back.
    opening_before    INTEGER,
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    -- The connected account an import came from; NULL: from a file. Not a foreign key: the
    -- number stays after a disconnect, so a later file is compared with what the bank brought.
    bank_account_id   INTEGER,
    CHECK ((statement_balance IS NULL) = (moneta_balance IS NULL))
) STRICT;

CREATE INDEX import_batches_household ON import_batches (household_id);
CREATE INDEX import_batches_account ON import_batches (account_id);

-- Payments (spec section 5.1). Balance = opening_balance + sum(amount - fee).
-- Classification, series and notes come with the milestones that need them.
CREATE TABLE transactions (
    id                    INTEGER PRIMARY KEY,
    household_id          INTEGER NOT NULL REFERENCES households (id),
    account_id            INTEGER NOT NULL REFERENCES accounts (id),
    -- NULL for a payment that people write down themselves.
    batch_id              INTEGER REFERENCES import_batches (id),
    -- "2026-03-05"
    booked_on             TEXT    NOT NULL,
    -- The bank's local time if the statement has it: "2026-03-05T18:03:00".
    occurred_at           TEXT,
    -- Cents; negative = money out. The fee is what the bank took on top.
    amount                INTEGER NOT NULL,
    fee                   INTEGER NOT NULL DEFAULT 0 CHECK (fee >= 0),
    currency              TEXT    NOT NULL DEFAULT 'EUR',
    counterparty          TEXT    NOT NULL DEFAULT '',
    description           TEXT    NOT NULL DEFAULT '',
    reference             TEXT    NOT NULL DEFAULT '',
    -- Unique per account, so a statement imported again adds nothing twice.
    external_id           TEXT,
    -- JSON: the line of the statement, for finding out why it was read as it was.
    raw                   TEXT,
    created_at            TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    -- The category of a payment and who chose it (spec section 5.1). Without a category there is
    -- no source. locked: chosen by hand, so rules never change it.
    category_id           INTEGER REFERENCES categories (id),
    source                TEXT    CHECK (source IS NULL OR source IN ('manual', 'rule', 'auto_match', 'import')),
    locked                INTEGER NOT NULL DEFAULT 0 CHECK (locked IN (0, 1)),
    -- When the category was chosen, for the categories used last: UTC with milliseconds
    -- ("2026-03-05T10:00:00.123Z"), so choices in one second keep their order.
    classified_at         TEXT,
    -- What people wrote about it.
    note                  TEXT    NOT NULL DEFAULT '',
    -- The rule that gave a payment its category (spec section 7.1, provenance). No foreign key: the
    -- service clears it before a rule is deleted.
    classified_by_rule_id INTEGER,
    -- A payment that is a side of a transfer has no category; who made it a transfer is its source.
    -- No foreign key: the service deletes transfers without sides.
    transfer_id           INTEGER,
    -- Moneta added it as the other side of a transfer, in an account without statements.
    mirror                INTEGER NOT NULL DEFAULT 0 CHECK (mirror IN (0, 1)),
    -- People said it is no transfer: no rule and no matching makes it one again, and nobody asks.
    not_transfer          INTEGER NOT NULL DEFAULT 0 CHECK (not_transfer IN (0, 1)),
    -- A payment of a debt has no category; what is not interest makes the debt smaller. No foreign
    -- key: the service keeps it.
    debt_id               INTEGER,
    -- Cents of the payment that are interest (and fees): 0 to the whole amount.
    debt_interest         INTEGER NOT NULL DEFAULT 0 CHECK (debt_interest >= 0),
    -- The recurring payment of a payment, and who said so: a rule (series_rule_id) or people. No
    -- foreign keys: the service keeps them.
    series_id             INTEGER,
    series_source         TEXT    CHECK (series_source IS NULL OR series_source IN ('manual', 'rule')),
    series_rule_id        INTEGER,
    UNIQUE (account_id, external_id)
) STRICT;

CREATE INDEX transactions_household_booked ON transactions (household_id, booked_on);
CREATE INDEX transactions_batch ON transactions (batch_id);

-- Categories (spec sections 6.5 and 10.4): a tree of two levels. A household gets the ready-made
-- ones of internal/packs the first time it needs them (households.categories_seeded).
CREATE TABLE categories (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    parent_id    INTEGER REFERENCES categories (id),
    -- Chosen when it is made, never changed: past months would turn around.
    kind         TEXT    NOT NULL CHECK (kind IN ('spending', 'income')),
    -- At least one name; where one is missing the app shows another.
    name_en      TEXT    NOT NULL DEFAULT '',
    name_lv      TEXT    NOT NULL DEFAULT '',
    name_ru      TEXT    NOT NULL DEFAULT '',
    icon         TEXT    NOT NULL,
    -- One of the eight --series-* colours; a child has the colour of its parent.
    color        INTEGER NOT NULL CHECK (color BETWEEN 1 AND 8),
    -- Spending only: what its payments are for the tax refund (spec section 7.11).
    tax          TEXT    CHECK (tax IS NULL OR (kind = 'spending' AND
                                tax IN ('health', 'learning', 'donation', 'pension', 'life', 'ask'))),
    -- Ready-made: its key in internal/packs, for the rule packs.
    seed_key     TEXT,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (household_id, seed_key),
    CHECK (name_en <> '' OR name_lv <> '' OR name_ru <> '')
) STRICT;

CREATE INDEX categories_household ON categories (household_id);
CREATE INDEX categories_parent ON categories (parent_id);

CREATE INDEX transactions_category ON transactions (category_id);

-- Rules (spec section 7.1). The order of the list is the order in which they decide: the first
-- rule that fits a payment and is on gives it its category. Conditions are JSON
-- (internal/rules.Condition); all of them must fit.
CREATE TABLE rules (
    id                INTEGER PRIMARY KEY,
    household_id      INTEGER NOT NULL REFERENCES households (id),
    position          INTEGER NOT NULL,
    enabled           INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    -- Only a name that people typed; without one the app calls it by what it does.
    name              TEXT    NOT NULL DEFAULT '',
    conditions        TEXT    NOT NULL,
    -- What it does. Its target stands in one of the columns below.
    action            TEXT    NOT NULL CHECK (action IN ('category', 'transfer', 'debt', 'series', 'tags')),
    category_id       INTEGER REFERENCES categories (id),
    -- Ready-made: the pack it came with and its key there ("latvia/groceries"), so a rule that
    -- was deleted is never added again.
    pack              TEXT,
    seed_key          TEXT,
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    -- The account a rule sends payments to (action 'transfer'); NULL: one that is not in Moneta. No
    -- foreign key: the service checks it.
    transfer_to       INTEGER,
    -- What a rule about debts gives (action 'debt'): a debt, or the one whose contract number stands
    -- in the payment (debt_by_reference), and what is in the payment.
    debt_id           INTEGER,
    debt_by_reference INTEGER NOT NULL DEFAULT 0 CHECK (debt_by_reference IN (0, 1)),
    debt_part         TEXT    CHECK (debt_part IS NULL OR debt_part IN ('principal', 'interest', 'both')),
    -- What a rule about recurring payments gives (action 'series'): the recurring payment.
    series_id         INTEGER,
    -- The tags a rule adds, as a list of ids (JSON), next to what it gives otherwise. A rule that gives
    -- nothing else has the action 'tags'. The service takes a tag out of the lists when it is deleted.
    tags              TEXT    NOT NULL DEFAULT '[]',
    UNIQUE (household_id, seed_key),
    CHECK (action <> 'category' OR category_id IS NOT NULL),
    CHECK ((pack IS NULL) = (seed_key IS NULL))
) STRICT;

CREATE INDEX rules_household ON rules (household_id, position);
CREATE INDEX rules_category ON rules (category_id);

-- Ready-made rules a household was shown when it added rules of their pack, and whether it
-- took them. A pack with rules that are not here has news (spec section 7.1).
CREATE TABLE pack_rules_seen (
    household_id INTEGER NOT NULL REFERENCES households (id),
    seed_key     TEXT    NOT NULL,
    added        INTEGER NOT NULL CHECK (added IN (0, 1)),
    PRIMARY KEY (household_id, seed_key)
) STRICT, WITHOUT ROWID;

CREATE INDEX transactions_rule ON transactions (classified_by_rule_id);

-- What a change of rules was before, so it can be undone (JSON, internal/service/rules.go).
-- Only the newest one of a household can be undone.
CREATE TABLE undos (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    data         TEXT    NOT NULL,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE INDEX undos_household ON undos (household_id, id);

-- Money that moved between own accounts (spec sections 7.2 to 7.4). Its sides are payments whose
-- transfer_id is this one: one or two of them. A side without a payment: the account is not in
-- Moneta (its account here is NULL), or its statement is not here yet. Moneta adds a mirror side
-- in an account that never had a statement.
CREATE TABLE transfers (
    id                 INTEGER PRIMARY KEY,
    household_id       INTEGER NOT NULL REFERENCES households (id),
    from_account_id    INTEGER REFERENCES accounts (id),
    to_account_id      INTEGER REFERENCES accounts (id),
    -- 0: people do not want it in the sums of savings.
    counted            INTEGER NOT NULL DEFAULT 1 CHECK (counted IN (0, 1)),
    -- Transfers with the same group are one move of savings through another account; the group is
    -- the id of one of them.
    reallocation_group INTEGER,
    created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK (from_account_id IS NOT NULL OR to_account_id IS NOT NULL)
) STRICT;

CREATE INDEX transfers_household ON transfers (household_id);

CREATE INDEX transactions_transfer ON transactions (transfer_id);

-- Names of an account in the statements of other accounts (spec section 4.3), learned when people
-- say that a payment went there. Folded for matching; shown as it was.
CREATE TABLE account_names (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    account_id   INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    name         TEXT    NOT NULL,
    shown        TEXT    NOT NULL,
    UNIQUE (household_id, account_id, name)
) STRICT;

-- Two transfers that people said are two moves of savings, not one (spec section 7.4).
CREATE TABLE chain_answers (
    household_id    INTEGER NOT NULL REFERENCES households (id),
    out_transfer_id INTEGER NOT NULL,
    in_transfer_id  INTEGER NOT NULL,
    PRIMARY KEY (household_id, out_transfer_id, in_transfer_id)
) STRICT, WITHOUT ROWID;

-- What people counted in a wallet at the end of a day (spec section 7.12). The difference to
-- what Moneta knew is one payment, worked out again whenever an earlier payment changes.
CREATE TABLE cash_counts (
    id             INTEGER PRIMARY KEY,
    household_id   INTEGER NOT NULL REFERENCES households (id),
    account_id     INTEGER NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    -- "2026-03-05"
    day            TEXT    NOT NULL,
    amount         INTEGER NOT NULL CHECK (amount >= 0),
    -- What people said the difference was, when they counted; NULL: what Moneta takes by itself.
    category_id    INTEGER REFERENCES categories (id) ON DELETE SET NULL,
    -- The payment it made; NULL while it found what Moneta expected. No foreign key: the service
    -- keeps it.
    transaction_id INTEGER,
    created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (account_id, day)
) STRICT;

CREATE INDEX cash_counts_household ON cash_counts (household_id);

-- Debts (spec sections 6.7 and 7.5). What is left today is worked out: the balance "as of" its
-- day, less what the payments of the debt booked after that day paid back.
CREATE TABLE debts (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    name         TEXT    NOT NULL,
    kind         TEXT    NOT NULL CHECK (kind IN ('loan', 'mortgage', 'card', 'leasing', 'personal', 'other')),
    -- Empty: nobody said.
    lender       TEXT    NOT NULL DEFAULT '',
    -- The number of the contract as it stands in statements; empty: there is none.
    reference    TEXT    NOT NULL DEFAULT '',
    -- What was borrowed; NULL: nobody said.
    original     INTEGER CHECK (original IS NULL OR original > 0),
    -- What was left to pay at the end of the day as_of ("2026-03-05").
    balance      INTEGER NOT NULL CHECK (balance >= 0),
    as_of        TEXT    NOT NULL,
    -- Hundredths of a percent a year: 12.9% is 1290.
    rate         INTEGER NOT NULL CHECK (rate >= 0),
    -- The smallest payment of a month, without fees.
    payment      INTEGER NOT NULL CHECK (payment >= 0),
    -- The day of the month it is due.
    day          INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
    -- The day it was paid off; NULL: open.
    closed_on    TEXT,
    -- Deleted debts stay until the undo is gone, so the undo can bring them back.
    deleted      INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE INDEX debts_household ON debts (household_id);

-- The schedule of the lender: one row for each instalment. What is left after a row is the sum
-- of the principal of the rows after it.
CREATE TABLE debt_instalments (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    debt_id      INTEGER NOT NULL REFERENCES debts (id) ON DELETE CASCADE,
    -- "2026-03-05"
    due_on       TEXT    NOT NULL,
    principal    INTEGER NOT NULL CHECK (principal >= 0),
    interest     INTEGER NOT NULL CHECK (interest >= 0),
    fee          INTEGER NOT NULL CHECK (fee >= 0)
) STRICT;

CREATE INDEX debt_instalments_debt ON debt_instalments (debt_id, due_on);

-- The payoff plan of a household, each time it was saved (spec section 7.5, progress). The
-- newest one is the plan; the others are its history.
CREATE TABLE debt_plans (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    strategy     TEXT    NOT NULL CHECK (strategy IN ('rate', 'size', 'one')),
    -- Cents a month on top of the usual payments.
    extra        INTEGER NOT NULL CHECK (extra >= 0),
    -- The debt that gets the extra with 'one'. No foreign key: debts are deleted.
    debt_id      INTEGER,
    -- The day it was saved: "2026-03-05".
    saved_on     TEXT    NOT NULL,
    -- JSON: what was left of each open debt on that day ({"3": 120000}), and what the plan wanted
    -- to be left at the end of each month ([{"month": "2026-04", "left": {"3": 110000}}]).
    start_left   TEXT    NOT NULL,
    months       TEXT    NOT NULL,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE INDEX debt_plans_household ON debt_plans (household_id, id);

CREATE INDEX transactions_debt ON transactions (debt_id);

-- Recurring payments (spec sections 6.9 and 7.6): money out (a bill), money in (a salary) or money
-- moved between own accounts, which comes again and again. A payment belongs to one of them
-- through a rule or by hand; what is due in a month, and what changed, is worked out.
CREATE TABLE series (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    name         TEXT    NOT NULL,
    kind         TEXT    NOT NULL CHECK (kind IN ('out', 'in', 'move')),
    every        TEXT    NOT NULL CHECK (every IN ('week', 'twoWeeks', 'month', 'twoMonths', 'quarter', 'halfYear', 'year')),
    -- The day of one that is due: all others are stepped from it ("2026-12-26").
    next_on      TEXT    NOT NULL,
    -- Cents without a sign: about the usual amount when it varies.
    amount       INTEGER NOT NULL CHECK (amount > 0),
    varies       INTEGER NOT NULL DEFAULT 0 CHECK (varies IN (0, 1)),
    -- No foreign key: the service keeps it.
    account_id   INTEGER,
    -- For income: the month begins with it. One for each household.
    payday       INTEGER NOT NULL DEFAULT 0 CHECK (payday IN (0, 1)),
    ended_on     TEXT,
    -- The day of the last payment when a note about a change was answered.
    answered_on  TEXT,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK (kind = 'in' OR payday = 0)
) STRICT;

CREATE INDEX series_household ON series (household_id);

-- Days of which people said that nothing comes this time.
CREATE TABLE series_skipped (
    series_id INTEGER NOT NULL REFERENCES series (id) ON DELETE CASCADE,
    day       TEXT    NOT NULL,
    PRIMARY KEY (series_id, day)
) STRICT, WITHOUT ROWID;

-- Suggestions that people said no to, by their key (the name in the statement).
CREATE TABLE series_dismissed (
    household_id INTEGER NOT NULL REFERENCES households (id),
    key          TEXT    NOT NULL,
    PRIMARY KEY (household_id, key)
) STRICT, WITHOUT ROWID;

CREATE INDEX transactions_series ON transactions (series_id);

-- Suggestions of rules that people said no to (spec section 7.10): the words and what the rule would
-- give, as the service writes them. They are never offered again.
CREATE TABLE rules_dismissed (
    household_id INTEGER NOT NULL REFERENCES households (id),
    key          TEXT    NOT NULL,
    PRIMARY KEY (household_id, key)
) STRICT, WITHOUT ROWID;

-- Tags (spec sections 6.13 and 7.9): labels that cut across categories, to answer "how much did
-- this cost in total?". A payment can have any number of them.
CREATE TABLE tags (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    name         TEXT    NOT NULL,
    -- A step of the palette --series-1 .. --series-8.
    color        INTEGER NOT NULL CHECK (color BETWEEN 1 AND 8),
    archived     INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE INDEX tags_household ON tags (household_id);

-- The tags of a payment, and who put them there: people ("manual") or a rule. "removed" is a tag
-- that people took off: the payment does not have it and no rule adds it again. They go with
-- either side. No foreign key to the rule, as for the other things rules give; the service keeps it.
CREATE TABLE transaction_tags (
    transaction_id INTEGER NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
    tag_id         INTEGER NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    state          TEXT    NOT NULL CHECK (state IN ('manual', 'rule', 'removed')),
    rule_id        INTEGER,
    PRIMARY KEY (transaction_id, tag_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX transaction_tags_tag ON transaction_tags (tag_id);

-- Bank connections (spec section 8.5). Keys are not here: they are files outside the
-- database, encrypted by Windows, so that backups never hold them.

-- The application a person registered at Enable Banking.
CREATE TABLE bank_access (
    user_id      INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    household_id INTEGER NOT NULL REFERENCES households (id),
    app_id       TEXT    NOT NULL
) STRICT;

-- One agreed login of a person at a bank.
CREATE TABLE bank_connections (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    user_id      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    bank         TEXT    NOT NULL,
    session_id   TEXT    NOT NULL,
    valid_until  TEXT    NOT NULL,
    UNIQUE (user_id, bank)
) STRICT;

CREATE INDEX bank_connections_household ON bank_connections (household_id);

CREATE TABLE bank_accounts (
    -- AUTOINCREMENT: imports keep the number after a disconnect, so it is never given twice.
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    household_id  INTEGER NOT NULL REFERENCES households (id),
    connection_id INTEGER NOT NULL REFERENCES bank_connections (id) ON DELETE CASCADE,
    uid           TEXT    NOT NULL,
    -- What stays the same when the person logs in again.
    hash          TEXT    NOT NULL,
    iban          TEXT    NOT NULL,
    name          TEXT    NOT NULL,
    currency      TEXT    NOT NULL,
    -- The account in Moneta; NULL: this one is not read.
    account_id    INTEGER REFERENCES accounts (id) ON DELETE SET NULL,
    -- The first reading, the one with a preview, was done.
    started       INTEGER NOT NULL DEFAULT 0 CHECK (started IN (0, 1)),
    auto          INTEGER NOT NULL DEFAULT 1 CHECK (auto IN (0, 1)),
    paused        INTEGER NOT NULL DEFAULT 0 CHECK (paused IN (0, 1)),
    -- The day until which the payments are in Moneta; the next reading starts a little before it.
    read_through  TEXT,
    updated_at    TEXT,
    tried_at      TEXT,
    -- Why the last reading failed: '', 'ended', 'limit', 'key' or 'failed'.
    problem       TEXT    NOT NULL DEFAULT '' CHECK (problem IN ('', 'ended', 'limit', 'key', 'failed')),
    UNIQUE (connection_id, hash)
) STRICT;

CREATE UNIQUE INDEX bank_accounts_account ON bank_accounts (account_id) WHERE account_id IS NOT NULL;

-- Payments of the bank that were not added: asked about (left_out = 0), or known to be in
-- Moneta under another id, or left out by people (left_out = 1).
CREATE TABLE bank_held (
    id              INTEGER PRIMARY KEY,
    household_id    INTEGER NOT NULL REFERENCES households (id),
    bank_account_id INTEGER NOT NULL REFERENCES bank_accounts (id) ON DELETE CASCADE,
    external_id     TEXT    NOT NULL,
    booked_on       TEXT    NOT NULL,
    amount          INTEGER NOT NULL,
    currency        TEXT    NOT NULL,
    counterparty    TEXT    NOT NULL,
    description     TEXT    NOT NULL,
    reference       TEXT    NOT NULL,
    raw             TEXT    NOT NULL,
    left_out        INTEGER NOT NULL DEFAULT 0 CHECK (left_out IN (0, 1)),
    UNIQUE (bank_account_id, external_id)
) STRICT;

-- +goose Down

DROP TABLE bank_held;
DROP TABLE bank_accounts;
DROP TABLE bank_connections;
DROP TABLE bank_access;
DROP TABLE transaction_tags;
DROP TABLE tags;
DROP TABLE rules_dismissed;
DROP TABLE series_dismissed;
DROP TABLE series_skipped;
DROP TABLE series;
DROP TABLE debt_plans;
DROP TABLE debt_instalments;
DROP TABLE debts;
DROP TABLE cash_counts;
DROP TABLE chain_answers;
DROP TABLE account_names;
DROP TABLE transfers;
DROP TABLE undos;
DROP TABLE pack_rules_seen;
DROP TABLE rules;
DROP TABLE categories;
DROP TABLE transactions;
DROP TABLE import_batches;
DROP TABLE account_statement_keys;
DROP TABLE import_formats;
DROP TABLE accounts;
DROP TABLE sessions;
DROP TABLE users;
DROP TABLE households;
