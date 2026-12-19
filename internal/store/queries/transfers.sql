-- Transfers between own accounts (spec sections 7.2 to 7.4).

-- name: CreateTransfer :one
INSERT INTO transfers (household_id, from_account_id, to_account_id) VALUES (?, ?, ?) RETURNING id;

-- name: ListTransfers :many
SELECT * FROM transfers WHERE household_id = ? ORDER BY id;

-- A transfer whose payments are gone goes, with its mirror. A transfer that keeps one payment
-- stays: its other side may come again.
-- name: DeleteLonelyMirrors :exec
DELETE FROM transactions
WHERE transactions.household_id = sqlc.arg(household_id) AND transactions.mirror = 1 AND (
    transactions.transfer_id IS NULL OR transactions.transfer_id NOT IN (
        SELECT o.transfer_id FROM transactions o
        WHERE o.household_id = sqlc.arg(household_id) AND o.mirror = 0 AND o.transfer_id IS NOT NULL));

-- name: DeleteEmptyTransfers :exec
DELETE FROM transfers
WHERE transfers.household_id = sqlc.arg(household_id) AND transfers.id NOT IN (
    SELECT o.transfer_id FROM transactions o
    WHERE o.household_id = sqlc.arg(household_id) AND o.transfer_id IS NOT NULL);

-- One move whose other transfer is gone is no move of two any more.
-- name: ClearLonelyGroups :exec
UPDATE transfers SET reallocation_group = NULL
WHERE transfers.household_id = sqlc.arg(household_id) AND transfers.reallocation_group IS NOT NULL AND (
    SELECT count(*) FROM transfers g
    WHERE g.household_id = sqlc.arg(household_id) AND g.reallocation_group = transfers.reallocation_group) < 2;

-- name: SetTransferCounted :execrows
UPDATE transfers SET counted = ? WHERE id = ? AND household_id = ?;

-- name: SetTransferGroup :execrows
UPDATE transfers SET reallocation_group = ? WHERE id = ? AND household_id = ?;

-- name: ListChainAnswers :many
SELECT out_transfer_id, in_transfer_id FROM chain_answers WHERE household_id = ?;

-- name: AnswerChain :exec
INSERT INTO chain_answers (household_id, out_transfer_id, in_transfer_id) VALUES (?, ?, ?)
ON CONFLICT DO NOTHING;

-- name: ForgetChainAnswer :exec
DELETE FROM chain_answers WHERE household_id = ? AND out_transfer_id = ? AND in_transfer_id = ?;

-- Names an account is known by in the statements of others (spec section 4.3).

-- name: ListAccountNames :many
SELECT * FROM account_names WHERE household_id = ? ORDER BY id;

-- name: LearnAccountName :exec
INSERT INTO account_names (household_id, account_id, name, shown) VALUES (?, ?, ?, ?)
ON CONFLICT (household_id, account_id, name) DO NOTHING;

-- name: ForgetAccountName :execrows
DELETE FROM account_names WHERE id = ? AND account_id = ? AND household_id = ?;

-- Cash counts (spec section 7.12).

-- name: ListCashCounts :many
SELECT * FROM cash_counts WHERE household_id = ? ORDER BY account_id, day;

-- name: GetCashCount :one
SELECT * FROM cash_counts WHERE id = ? AND household_id = ?;

-- A second count on the same day takes the place of the first.
-- name: SaveCashCount :one
INSERT INTO cash_counts (household_id, account_id, day, amount, category_id) VALUES (?, ?, ?, ?, ?)
ON CONFLICT (account_id, day) DO UPDATE SET amount = excluded.amount, category_id = excluded.category_id
RETURNING *;

-- name: SetCashCountTransaction :exec
UPDATE cash_counts SET transaction_id = ? WHERE id = ? AND household_id = ?;

-- name: DeleteCashCount :execrows
DELETE FROM cash_counts WHERE id = ? AND household_id = ?;
