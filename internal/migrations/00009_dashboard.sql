-- +goose Up

-- Whether the money of an account counts as there to spend in the forecast (spec sections 6.12 and
-- 7.7). On for every account; people leave out a card they rarely use.
ALTER TABLE accounts ADD COLUMN in_forecast INTEGER NOT NULL DEFAULT 1 CHECK (in_forecast IN (0, 1));

-- Suggestions of rules that people said no to (spec section 7.10): the words and what the rule would
-- give, as the service writes them. They are never offered again.
CREATE TABLE rules_dismissed (
    household_id INTEGER NOT NULL REFERENCES households (id),
    key          TEXT    NOT NULL,
    PRIMARY KEY (household_id, key)
) STRICT, WITHOUT ROWID;

-- +goose Down

DROP TABLE rules_dismissed;
ALTER TABLE accounts DROP COLUMN in_forecast;
