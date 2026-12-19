-- +goose Up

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
    CHECK ((statement_balance IS NULL) = (moneta_balance IS NULL))
) STRICT;

CREATE INDEX import_batches_household ON import_batches (household_id);
CREATE INDEX import_batches_account ON import_batches (account_id);

-- Payments (spec section 5.1). Balance = opening_balance + sum(amount - fee).
-- Classification, series and notes come with the milestones that need them.
CREATE TABLE transactions (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    account_id   INTEGER NOT NULL REFERENCES accounts (id),
    -- NULL for a payment that people write down themselves.
    batch_id     INTEGER REFERENCES import_batches (id),
    -- "2026-03-05"
    booked_on    TEXT    NOT NULL,
    -- The bank's local time if the statement has it: "2026-03-05T18:03:00".
    occurred_at  TEXT,
    -- Cents; negative = money out. The fee is what the bank took on top.
    amount       INTEGER NOT NULL,
    fee          INTEGER NOT NULL DEFAULT 0 CHECK (fee >= 0),
    currency     TEXT    NOT NULL DEFAULT 'EUR',
    counterparty TEXT    NOT NULL DEFAULT '',
    description  TEXT    NOT NULL DEFAULT '',
    reference    TEXT    NOT NULL DEFAULT '',
    -- Unique per account, so a statement imported again adds nothing twice.
    external_id  TEXT,
    -- JSON: the line of the statement, for finding out why it was read as it was.
    raw          TEXT,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (account_id, external_id)
) STRICT;

CREATE INDEX transactions_household_booked ON transactions (household_id, booked_on);
CREATE INDEX transactions_batch ON transactions (batch_id);

-- +goose Down

DROP TABLE transactions;
DROP TABLE import_batches;
DROP TABLE account_statement_keys;
DROP TABLE import_formats;
