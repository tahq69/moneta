-- Statement formats

-- name: ListImportFormats :many
SELECT * FROM import_formats WHERE household_id = ? ORDER BY seed_key IS NULL, name COLLATE NOCASE, id;

-- name: GetImportFormat :one
SELECT * FROM import_formats WHERE id = ? AND household_id = ?;

-- name: CreateImportFormat :one
INSERT INTO import_formats (household_id, name, bank, seed_key, seed_version, headers, settings)
VALUES (?, ?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: RenameImportFormat :one
UPDATE import_formats SET name = ? WHERE id = ? AND household_id = ? RETURNING *;

-- name: SetImportFormatColumns :one
UPDATE import_formats SET name = ?, headers = ?, settings = ?, changed = seed_key IS NOT NULL
WHERE id = ? AND household_id = ?
RETURNING *;

-- A ready-made format as it comes with Moneta: on reset, and when a newer version comes
-- for one the household did not change.
-- name: SetImportFormatSeed :one
UPDATE import_formats SET headers = ?, settings = ?, seed_version = ?, changed = 0
WHERE id = ? AND household_id = ?
RETURNING *;

-- name: SetImportFormatUsed :exec
UPDATE import_formats SET last_account_id = ?, last_used = ? WHERE id = ? AND household_id = ?;

-- name: DeleteOwnImportFormat :execrows
DELETE FROM import_formats WHERE id = ? AND household_id = ? AND seed_key IS NULL;

-- Statement keys

-- name: ListStatementKeys :many
SELECT * FROM account_statement_keys WHERE household_id = ? ORDER BY id;

-- name: GetStatementKeyAccount :one
SELECT account_id FROM account_statement_keys WHERE household_id = ? AND key = ?;

-- name: LearnStatementKey :exec
INSERT INTO account_statement_keys (household_id, account_id, key, shown)
VALUES (?, ?, ?, ?)
ON CONFLICT (household_id, key) DO UPDATE SET account_id = excluded.account_id, shown = excluded.shown;

-- name: ForgetStatementKey :execrows
DELETE FROM account_statement_keys WHERE id = ? AND account_id = ? AND household_id = ?;

-- Imports

-- name: ListImportBatches :many
SELECT * FROM import_batches WHERE household_id = ? ORDER BY id DESC;

-- name: GetImportBatch :one
SELECT * FROM import_batches WHERE id = ? AND household_id = ?;

-- name: CreateImportBatch :one
INSERT INTO import_batches (household_id, account_id, file_name, format_name, date_from, date_to,
                            added, known, skipped, opening_before, bank_account_id)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: SetImportBatchBalances :one
UPDATE import_batches SET statement_balance = ?, moneta_balance = ? WHERE id = ? RETURNING *;

-- name: DeleteImportBatch :exec
DELETE FROM import_batches WHERE id = ? AND household_id = ?;

-- name: ListImportedAccounts :many
SELECT DISTINCT account_id FROM import_batches WHERE household_id = ?;

-- Payments

-- name: CreateTransaction :exec
INSERT INTO transactions (household_id, account_id, batch_id, booked_on, occurred_at, amount, fee,
                          currency, counterparty, description, reference, external_id, raw)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);

-- name: ListExternalIDs :many
SELECT external_id FROM transactions
WHERE account_id = ? AND household_id = ? AND external_id IS NOT NULL;

-- name: DeleteBatchTransactions :exec
DELETE FROM transactions WHERE batch_id = ? AND household_id = ?;

-- name: ListAccountTotals :many
SELECT account_id, CAST(sum(amount - fee) AS INTEGER) AS total, count(*) AS payments
FROM transactions WHERE household_id = ? GROUP BY account_id;

-- What the payments of an account add up to until the end of a day.
-- name: AccountTotalUntil :one
SELECT CAST(coalesce(sum(amount - fee), 0) AS INTEGER) AS total FROM transactions
WHERE account_id = ? AND household_id = ? AND booked_on <= ?;

-- name: CountAccountTransactions :one
SELECT count(*) FROM transactions WHERE account_id = ? AND household_id = ?;

-- name: SetAccountOpeningBalance :exec
UPDATE accounts SET opening_balance = ? WHERE id = ? AND household_id = ?;
