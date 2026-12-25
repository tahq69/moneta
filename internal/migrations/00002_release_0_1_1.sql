-- +goose Up

-- Everything release 0.1.1 changes in a database of 0.1.0.

-- The ready-made rule for repairs looked for "depo" (the DIY store) anywhere in a payment, so it
-- also found deposits. Households have their own copy. Only a copy with the ready-made words is
-- changed: a rule people changed is theirs.
UPDATE rules
SET conditions = replace(conditions,
    '"words":["depo","optimera","ksenukai","būvmateriāl","k-rauta","ligo-"]',
    '"words":["depo-veikals","optimera","ksenukai","būvmateriāl","k-rauta","ligo-"]')
WHERE seed_key = 'latvia/repairs';

-- How many categories the group "Used lately" shows to a person; 0 leaves the group out.
ALTER TABLE users ADD COLUMN recent_categories INTEGER NOT NULL DEFAULT 4
    CHECK (recent_categories BETWEEN 0 AND 10);

-- People put their categories in their own order. It starts as the order the lists had until
-- now, that of the ids, so nothing moves by itself.
ALTER TABLE categories ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
UPDATE categories SET position = id;
