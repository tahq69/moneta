-- +goose Up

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

ALTER TABLE households ADD COLUMN categories_seeded INTEGER NOT NULL DEFAULT 0
    CHECK (categories_seeded IN (0, 1));

-- The category of a payment and who chose it (spec section 5.1). Without a category there is
-- no source. locked: chosen by hand, so rules never change it.
ALTER TABLE transactions ADD COLUMN category_id INTEGER REFERENCES categories (id);
ALTER TABLE transactions ADD COLUMN source TEXT
    CHECK (source IS NULL OR source IN ('manual', 'rule', 'auto_match', 'import'));
ALTER TABLE transactions ADD COLUMN locked INTEGER NOT NULL DEFAULT 0 CHECK (locked IN (0, 1));
-- When the category was chosen, for the categories used last: UTC with milliseconds
-- ("2026-03-05T10:00:00.123Z"), so choices in one second keep their order.
ALTER TABLE transactions ADD COLUMN classified_at TEXT;
-- What people wrote about it.
ALTER TABLE transactions ADD COLUMN note TEXT NOT NULL DEFAULT '';

CREATE INDEX transactions_category ON transactions (category_id);

-- +goose Down

-- A column with a foreign key cannot be dropped, so the table is made again as in 00003.
CREATE TABLE transactions_before (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    account_id   INTEGER NOT NULL REFERENCES accounts (id),
    batch_id     INTEGER REFERENCES import_batches (id),
    booked_on    TEXT    NOT NULL,
    occurred_at  TEXT,
    amount       INTEGER NOT NULL,
    fee          INTEGER NOT NULL DEFAULT 0 CHECK (fee >= 0),
    currency     TEXT    NOT NULL DEFAULT 'EUR',
    counterparty TEXT    NOT NULL DEFAULT '',
    description  TEXT    NOT NULL DEFAULT '',
    reference    TEXT    NOT NULL DEFAULT '',
    external_id  TEXT,
    raw          TEXT,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (account_id, external_id)
) STRICT;

INSERT INTO transactions_before
SELECT id, household_id, account_id, batch_id, booked_on, occurred_at, amount, fee, currency,
       counterparty, description, reference, external_id, raw, created_at
FROM transactions;

DROP TABLE transactions;
ALTER TABLE transactions_before RENAME TO transactions;
CREATE INDEX transactions_household_booked ON transactions (household_id, booked_on);
CREATE INDEX transactions_batch ON transactions (batch_id);

ALTER TABLE households DROP COLUMN categories_seeded;
DROP TABLE categories;
