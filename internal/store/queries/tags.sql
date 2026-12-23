-- Tags (spec sections 6.13 and 7.9).
-- name: ListTags :many
SELECT * FROM tags WHERE household_id = ? ORDER BY id;

-- name: GetTag :one
SELECT * FROM tags WHERE id = ? AND household_id = ?;

-- name: CreateTag :one
INSERT INTO tags (household_id, name, color) VALUES (?, ?, ?)
RETURNING *;

-- name: UpdateTag :exec
UPDATE tags SET name = ?, color = ? WHERE id = ? AND household_id = ?;

-- name: SetTagArchived :exec
UPDATE tags SET archived = ? WHERE id = ? AND household_id = ?;

-- Undo puts a deleted tag back with its id, so what pointed to it can again.
-- name: PutTag :exec
INSERT INTO tags (id, household_id, name, color, archived, created_at) VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT (id) DO NOTHING;

-- Its marks on the payments go with it.
-- name: DeleteTag :execrows
DELETE FROM tags WHERE id = ? AND household_id = ?;

-- name: ListTransactionTags :many
SELECT tt.transaction_id, tt.tag_id, tt.state, tt.rule_id
FROM transaction_tags tt JOIN tags g ON g.id = tt.tag_id
WHERE g.household_id = ?
ORDER BY tt.transaction_id, tt.tag_id;

-- name: ListTagMarks :many
SELECT transaction_id, state, rule_id FROM transaction_tags WHERE tag_id = ?;

-- name: PutTransactionTag :exec
INSERT INTO transaction_tags (transaction_id, tag_id, state, rule_id) VALUES (?, ?, ?, ?)
ON CONFLICT (transaction_id, tag_id) DO UPDATE SET state = excluded.state, rule_id = excluded.rule_id;

-- name: DeleteTransactionTag :exec
DELETE FROM transaction_tags WHERE transaction_id = ? AND tag_id = ?;

-- The tags a rule adds, as a list of ids (JSON).
-- name: SetRuleTags :exec
UPDATE rules SET tags = ? WHERE id = ? AND household_id = ?;

-- The payments of a deleted rule keep their tags as if people had put them.
-- name: KeepRuleTags :exec
UPDATE transaction_tags SET state = 'manual', rule_id = NULL
WHERE rule_id = ? AND state = 'rule'
  AND transaction_id IN (SELECT id FROM transactions WHERE household_id = ?);

-- How many payments each rule tagged, and the day of the newest.
-- name: RuleTagUse :many
SELECT tt.rule_id AS rule_id, count(DISTINCT tt.transaction_id) AS payments, CAST(max(t.booked_on) AS TEXT) AS last_day
FROM transaction_tags tt JOIN transactions t ON t.id = tt.transaction_id
WHERE t.household_id = ? AND tt.state = 'rule' AND tt.rule_id IS NOT NULL
GROUP BY tt.rule_id;
