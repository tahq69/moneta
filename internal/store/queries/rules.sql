-- Rules in their order: the first one that fits decides (spec section 7.1).
-- name: ListRules :many
SELECT * FROM rules WHERE household_id = ? ORDER BY position, id;

-- name: GetRule :one
SELECT * FROM rules WHERE id = ? AND household_id = ?;

-- name: CreateRule :one
INSERT INTO rules (household_id, position, enabled, name, conditions, action, category_id, transfer_to, pack, seed_key,
                   debt_id, debt_by_reference, debt_part, series_id, tags)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: UpdateRule :exec
UPDATE rules SET name = ?, conditions = ?, action = ?, category_id = ?, transfer_to = ?,
                 debt_id = ?, debt_by_reference = ?, debt_part = ?, series_id = ?, tags = ?,
                 updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE id = ? AND household_id = ?;

-- name: SetRuleEnabled :execrows
UPDATE rules SET enabled = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE id = ? AND household_id = ?;

-- name: SetRulePosition :exec
UPDATE rules SET position = ? WHERE id = ? AND household_id = ?;

-- name: DeleteRule :execrows
DELETE FROM rules WHERE id = ? AND household_id = ?;

-- Undo puts a rule back as it was, with its id, so the payments it sorted point to it again.
-- name: PutRule :exec
INSERT INTO rules (id, household_id, position, enabled, name, conditions, action, category_id, transfer_to, pack,
                   seed_key, created_at, updated_at, debt_id, debt_by_reference, debt_part, series_id, tags)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (id) DO UPDATE SET
    position = excluded.position, enabled = excluded.enabled, name = excluded.name,
    conditions = excluded.conditions, action = excluded.action, category_id = excluded.category_id,
    transfer_to = excluded.transfer_to, updated_at = excluded.updated_at, debt_id = excluded.debt_id,
    debt_by_reference = excluded.debt_by_reference, debt_part = excluded.debt_part, series_id = excluded.series_id,
    tags = excluded.tags;

-- Rules about a debt that goes are deleted with it; the service keeps their payments.
-- name: ListDebtRules :many
SELECT * FROM rules WHERE household_id = ? AND action = 'debt' ORDER BY position, id;

-- How many payments each rule sorted, and the day of the newest.
-- name: RuleUse :many
SELECT CAST(rule_id AS INTEGER) AS rule_id, CAST(sum(payments) AS INTEGER) AS payments,
       CAST(max(last_day) AS TEXT) AS last_day
FROM (
    SELECT classified_by_rule_id AS rule_id, count(*) AS payments, max(booked_on) AS last_day
    FROM transactions a
    WHERE a.household_id = sqlc.arg(household_id) AND a.classified_by_rule_id IS NOT NULL
    GROUP BY a.classified_by_rule_id
    UNION ALL
    SELECT b.series_rule_id, count(*), max(b.booked_on)
    FROM transactions b
    WHERE b.household_id = sqlc.arg(household_id) AND b.series_rule_id IS NOT NULL
    GROUP BY b.series_rule_id
)
GROUP BY rule_id;

-- The payments of a deleted rule keep their category as if it was chosen by hand.
-- name: KeepRulePayments :exec
UPDATE transactions SET source = 'manual', locked = 1, classified_by_rule_id = NULL
WHERE classified_by_rule_id = ? AND household_id = ?;

-- name: CountRulesByCategory :many
SELECT category_id, count(*) AS rules FROM rules
WHERE household_id = ? AND category_id IS NOT NULL
GROUP BY category_id;

-- The rules of a deleted category give another one.
-- name: MoveCategoryRules :exec
UPDATE rules SET category_id = sqlc.arg(to_id), updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE category_id = sqlc.arg(from_id) AND household_id = sqlc.arg(household_id);

-- name: ListPackRulesSeen :many
SELECT seed_key, added FROM pack_rules_seen WHERE household_id = ?;

-- A rule that was added once stays added: deleting it later must not offer it again.
-- name: SeePackRule :exec
INSERT INTO pack_rules_seen (household_id, seed_key, added) VALUES (?, ?, ?)
ON CONFLICT (household_id, seed_key) DO UPDATE SET added = max(added, excluded.added);

-- Only the newest change of a household can be undone, so the older ones go.
-- name: DeleteUndos :exec
DELETE FROM undos WHERE household_id = ?;

-- name: CreateUndo :one
INSERT INTO undos (household_id, data) VALUES (?, ?) RETURNING id;

-- name: GetUndo :one
SELECT data FROM undos WHERE id = ? AND household_id = ?;

-- Suggestions of rules that people said no to (spec section 7.10).
-- name: ListRulesDismissed :many
SELECT key FROM rules_dismissed WHERE household_id = ? ORDER BY key;

-- name: AddRulesDismissed :exec
INSERT OR IGNORE INTO rules_dismissed (household_id, key) VALUES (?, ?);

-- name: DeleteRulesDismissed :exec
DELETE FROM rules_dismissed WHERE household_id = ? AND key = ?;
