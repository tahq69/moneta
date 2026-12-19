-- +goose Up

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
    -- No foreign key, so the column can be dropped again; the service keeps it.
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

-- The recurring payment of a payment, and who said so: a rule (series_rule_id) or people. No
-- foreign keys, so the columns can be dropped again; the service keeps them.
ALTER TABLE transactions ADD COLUMN series_id INTEGER;
ALTER TABLE transactions ADD COLUMN series_source TEXT CHECK (series_source IS NULL OR series_source IN ('manual', 'rule'));
ALTER TABLE transactions ADD COLUMN series_rule_id INTEGER;

CREATE INDEX transactions_series ON transactions (series_id);

-- What a rule about recurring payments gives (action 'series'): the recurring payment.
ALTER TABLE rules ADD COLUMN series_id INTEGER;

-- +goose Down

ALTER TABLE rules DROP COLUMN series_id;
DROP INDEX transactions_series;
ALTER TABLE transactions DROP COLUMN series_rule_id;
ALTER TABLE transactions DROP COLUMN series_source;
ALTER TABLE transactions DROP COLUMN series_id;
DROP TABLE series_dismissed;
DROP TABLE series_skipped;
DROP TABLE series;
