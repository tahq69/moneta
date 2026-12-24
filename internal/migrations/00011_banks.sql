-- +goose Up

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

-- The connected account an import came from; NULL: from a file. Not a foreign key: the
-- number stays after a disconnect, so a later file is compared with what the bank brought.
ALTER TABLE import_batches ADD COLUMN bank_account_id INTEGER;
