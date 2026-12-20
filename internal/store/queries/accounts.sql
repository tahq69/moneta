-- name: ListAccounts :many
SELECT * FROM accounts WHERE household_id = ? ORDER BY id;

-- name: GetAccount :one
SELECT * FROM accounts WHERE id = ? AND household_id = ?;

-- name: CreateAccount :one
INSERT INTO accounts (household_id, owner_id, bank, type, label, opening_balance, since, tax)
VALUES (?, ?, ?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: UpdateAccount :one
UPDATE accounts SET owner_id = ?, bank = ?, type = ?, label = ?, opening_balance = ?, since = ?, tax = ?
WHERE id = ? AND household_id = ?
RETURNING *;

-- name: SetAccountArchived :one
UPDATE accounts SET archived = ? WHERE id = ? AND household_id = ? RETURNING *;

-- name: DeleteAccount :execrows
DELETE FROM accounts WHERE id = ? AND household_id = ?;

-- name: SetAccountInForecast :execrows
UPDATE accounts SET in_forecast = ? WHERE id = ? AND household_id = ?;
