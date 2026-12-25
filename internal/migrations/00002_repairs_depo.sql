-- +goose Up

-- The ready-made rule for repairs looked for "depo" (the DIY store) anywhere in a payment, so it
-- also found deposits. Households have their own copy. Only a copy with the ready-made words is
-- changed: a rule people changed is theirs.
UPDATE rules
SET conditions = replace(conditions,
    '"words":["depo","optimera","ksenukai","būvmateriāl","k-rauta","ligo-"]',
    '"words":["depo-veikals","optimera","ksenukai","būvmateriāl","k-rauta","ligo-"]')
WHERE seed_key = 'latvia/repairs';
