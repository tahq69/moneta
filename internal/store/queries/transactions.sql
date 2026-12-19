-- name: ListTransactionMonths :many
SELECT DISTINCT CAST(substr(booked_on, 1, 7) AS TEXT) AS month FROM transactions
WHERE household_id = ?
ORDER BY month;

-- The payments booked from one day to another, both included, the newest first. At most
-- max_rows of them; -1 is all. With the transfer of each one (its two accounts and the payment on
-- the other side, a mirror too), and what was counted when it is the row of a count.
-- name: ListTransactionsBetween :many
SELECT t.id, t.account_id, t.batch_id, t.booked_on, t.occurred_at, t.amount, t.fee,
       t.counterparty, t.description, t.reference, t.raw, t.category_id, t.source, t.note,
       t.locked, t.classified_by_rule_id, t.classified_at, t.transfer_id, t.mirror, t.not_transfer,
       t.debt_id, t.debt_interest, t.series_id, t.series_source, t.series_rule_id,
       CAST(coalesce(b.file_name, '') AS TEXT) AS file_name,
       tr.from_account_id AS transfer_from, tr.to_account_id AS transfer_to,
       CAST(coalesce((SELECT o.id FROM transactions o
                      WHERE o.transfer_id = t.transfer_id AND o.id <> t.id AND o.mirror = 0
                      ORDER BY o.id LIMIT 1), 0) AS INTEGER) AS other_id,
       CAST(coalesce((SELECT o.id FROM transactions o
                      WHERE o.transfer_id = t.transfer_id AND o.id <> t.id AND o.mirror = 1
                      ORDER BY o.id LIMIT 1), 0) AS INTEGER) AS mirror_id,
       c.amount AS counted
FROM transactions t
LEFT JOIN import_batches b ON b.id = t.batch_id
LEFT JOIN transfers tr ON tr.id = t.transfer_id
LEFT JOIN cash_counts c ON c.transaction_id = t.id
WHERE t.household_id = sqlc.arg(household_id) AND t.booked_on >= sqlc.arg(from_day) AND t.booked_on <= sqlc.arg(to_day)
ORDER BY t.booked_on DESC, t.id DESC
LIMIT sqlc.arg(max_rows);

-- name: GetTransaction :one
SELECT * FROM transactions WHERE id = ? AND household_id = ?;

-- What a payment is (spec section 5.1): a category, a side of a transfer, a payment of a debt (with
-- the part of it that is interest), or nothing, and who chose it: people (manual, locked), a rule
-- (with its id), Moneta (auto_match), or nobody.
-- name: SetTransactionClassification :exec
UPDATE transactions SET category_id = ?, source = ?, locked = ?, classified_at = ?, classified_by_rule_id = ?,
                        transfer_id = ?, not_transfer = ?, debt_id = ?, debt_interest = ?
WHERE id = ? AND household_id = ?;

-- name: SetTransactionNote :exec
UPDATE transactions SET note = ? WHERE id = ? AND household_id = ?;

-- Payments in cash (spec section 5.5): people write them down, so they have no import batch.
-- The rows of cash counts are made the same way.
-- name: CreateOwnTransaction :one
INSERT INTO transactions (household_id, account_id, booked_on, amount, counterparty,
                          category_id, source, locked, classified_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING id;

-- name: UpdateOwnTransaction :execrows
UPDATE transactions SET account_id = ?, booked_on = ?, amount = ?, counterparty = ?
WHERE id = ? AND household_id = ? AND batch_id IS NULL AND mirror = 0;

-- name: GetCountOfTransaction :one
SELECT id FROM cash_counts WHERE transaction_id = ? AND household_id = ?;

-- name: DeleteOwnTransaction :execrows
DELETE FROM transactions WHERE id = ? AND household_id = ? AND batch_id IS NULL AND mirror = 0;

-- name: SetTransactionAmount :exec
UPDATE transactions SET amount = ? WHERE id = ? AND household_id = ?;

-- A mirror or the row of a count, which Moneta keeps itself.
-- name: DeleteTransaction :exec
DELETE FROM transactions WHERE id = ? AND household_id = ?;

-- The other side of a transfer, in an account that never had a statement (spec section 7.3).
-- name: CreateMirror :exec
INSERT INTO transactions (household_id, account_id, booked_on, occurred_at, amount, counterparty, description,
                          external_id, transfer_id, mirror, source)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'auto_match');

-- name: ListMirrors :many
SELECT id, account_id, transfer_id, booked_on, amount, external_id FROM transactions
WHERE household_id = ? AND mirror = 1;

-- name: CountTransferSides :one
SELECT count(*) FROM transactions WHERE transfer_id = ? AND household_id = ? AND mirror = 0;
