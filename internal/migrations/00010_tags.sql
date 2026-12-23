-- +goose Up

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

-- The tags a rule adds, as a list of ids (JSON), next to what it gives otherwise. A rule that gives
-- nothing else has the action 'tags'. The service takes a tag out of the lists when it is deleted.
ALTER TABLE rules ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';

-- +goose Down

ALTER TABLE rules DROP COLUMN tags;
DROP TABLE transaction_tags;
DROP TABLE tags;
