-- +goose Up

-- Rules (spec section 7.1). The order of the list is the order in which they decide: the first
-- rule that fits a payment and is on gives it its category. Conditions are JSON
-- (internal/rules.Condition); all of them must fit.
CREATE TABLE rules (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households (id),
    position     INTEGER NOT NULL,
    enabled      INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    -- Only a name that people typed; without one the app calls it by what it does.
    name         TEXT    NOT NULL DEFAULT '',
    conditions   TEXT    NOT NULL,
    -- What it does. Only category exists so far; the others come with their milestones
    -- (transfer M5, debt M6, series M7, tags M11) and add the columns of their targets.
    action       TEXT    NOT NULL CHECK (action IN ('category', 'transfer', 'debt', 'series', 'tags')),
    category_id  INTEGER REFERENCES categories (id),
    -- Ready-made: the pack it came with and its key there ("latvia/groceries"), so a rule that
    -- was deleted is never added again.
    pack         TEXT,
    seed_key     TEXT,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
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

-- The rule that gave a payment its category (spec section 7.1, provenance). No foreign key, so
-- the column can be dropped again; the service clears it before a rule is deleted.
ALTER TABLE transactions ADD COLUMN classified_by_rule_id INTEGER;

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

-- +goose Down

DROP TABLE undos;
DROP INDEX transactions_rule;
ALTER TABLE transactions DROP COLUMN classified_by_rule_id;
DROP TABLE pack_rules_seen;
DROP TABLE rules;
