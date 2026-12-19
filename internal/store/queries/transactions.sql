-- name: ListTransactionMonths :many
SELECT DISTINCT CAST(substr(booked_on, 1, 7) AS TEXT) AS month FROM transactions
WHERE household_id = ?
ORDER BY month;

-- The payments booked from one day to another, both included, the newest first. At most
-- max_rows of them; -1 is all.
-- name: ListTransactionsBetween :many
SELECT t.id, t.account_id, t.batch_id, t.booked_on, t.occurred_at, t.amount, t.fee,
       t.counterparty, t.description, t.reference, t.raw, t.category_id, t.source, t.note,
       t.locked, t.classified_by_rule_id, t.classified_at,
       CAST(coalesce(b.file_name, '') AS TEXT) AS file_name
FROM transactions t
LEFT JOIN import_batches b ON b.id = t.batch_id
WHERE t.household_id = sqlc.arg(household_id) AND t.booked_on >= sqlc.arg(from_day) AND t.booked_on <= sqlc.arg(to_day)
ORDER BY t.booked_on DESC, t.id DESC
LIMIT sqlc.arg(max_rows);

-- name: GetTransaction :one
SELECT * FROM transactions WHERE id = ? AND household_id = ?;

-- Who chose the category: people (manual, locked), a rule (with its id), or nobody.
-- name: SetTransactionCategory :exec
UPDATE transactions SET category_id = ?, source = ?, locked = ?, classified_at = ?, classified_by_rule_id = ?
WHERE id = ? AND household_id = ?;

-- name: SetTransactionNote :exec
UPDATE transactions SET note = ? WHERE id = ? AND household_id = ?;

-- Payments in cash (spec section 5.5): people write them down, so they have no import batch.
-- name: CreateOwnTransaction :one
INSERT INTO transactions (household_id, account_id, booked_on, amount, counterparty,
                          category_id, source, locked, classified_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING id;

-- name: UpdateOwnTransaction :execrows
UPDATE transactions SET account_id = ?, booked_on = ?, amount = ?, counterparty = ?,
                        category_id = ?, source = ?, locked = ?, classified_at = ?, classified_by_rule_id = ?
WHERE id = ? AND household_id = ? AND batch_id IS NULL;

-- name: DeleteOwnTransaction :execrows
DELETE FROM transactions WHERE id = ? AND household_id = ? AND batch_id IS NULL;
