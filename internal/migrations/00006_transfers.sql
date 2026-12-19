-- +goose Up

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

-- A payment that is a side of a transfer has no category; who made it a transfer is its source.
-- No foreign key, so the column can be dropped again; the service deletes transfers without sides.
ALTER TABLE transactions ADD COLUMN transfer_id INTEGER;
-- Moneta added it as the other side of a transfer, in an account without statements.
ALTER TABLE transactions ADD COLUMN mirror INTEGER NOT NULL DEFAULT 0 CHECK (mirror IN (0, 1));
-- People said it is no transfer: no rule and no matching makes it one again, and nobody asks.
ALTER TABLE transactions ADD COLUMN not_transfer INTEGER NOT NULL DEFAULT 0 CHECK (not_transfer IN (0, 1));

CREATE INDEX transactions_transfer ON transactions (transfer_id);

-- The account a rule sends payments to (action 'transfer'); NULL: one that is not in Moneta. No
-- foreign key, for the same reason; the service checks it.
ALTER TABLE rules ADD COLUMN transfer_to INTEGER;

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

-- +goose Down

DROP TABLE cash_counts;
DROP TABLE chain_answers;
DROP TABLE account_names;
ALTER TABLE rules DROP COLUMN transfer_to;
DELETE FROM transactions WHERE mirror = 1;
DROP INDEX transactions_transfer;
ALTER TABLE transactions DROP COLUMN not_transfer;
ALTER TABLE transactions DROP COLUMN mirror;
ALTER TABLE transactions DROP COLUMN transfer_id;
DROP TABLE transfers;
