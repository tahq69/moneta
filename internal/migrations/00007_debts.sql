-- +goose Up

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

-- A payment of a debt has no category; what is not interest makes the debt smaller. No foreign
-- key, so the column can be dropped again; the service keeps it.
ALTER TABLE transactions ADD COLUMN debt_id INTEGER;
-- Cents of the payment that are interest (and fees): 0 to the whole amount.
ALTER TABLE transactions ADD COLUMN debt_interest INTEGER NOT NULL DEFAULT 0 CHECK (debt_interest >= 0);

CREATE INDEX transactions_debt ON transactions (debt_id);

-- What a rule about debts gives (action 'debt'): a debt, or the one whose contract number stands
-- in the payment (debt_by_reference), and what is in the payment.
ALTER TABLE rules ADD COLUMN debt_id INTEGER;
ALTER TABLE rules ADD COLUMN debt_by_reference INTEGER NOT NULL DEFAULT 0 CHECK (debt_by_reference IN (0, 1));
ALTER TABLE rules ADD COLUMN debt_part TEXT CHECK (debt_part IS NULL OR debt_part IN ('principal', 'interest', 'both'));

-- +goose Down

ALTER TABLE rules DROP COLUMN debt_part;
ALTER TABLE rules DROP COLUMN debt_by_reference;
ALTER TABLE rules DROP COLUMN debt_id;
DROP INDEX transactions_debt;
ALTER TABLE transactions DROP COLUMN debt_interest;
ALTER TABLE transactions DROP COLUMN debt_id;
DROP TABLE debt_plans;
DROP TABLE debt_instalments;
DROP TABLE debts;
