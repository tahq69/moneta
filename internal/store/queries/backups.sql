-- name: GetInstallHouseholdName :one
-- One install holds one household; this is its name, to show what a backup holds.
SELECT name FROM households ORDER BY id LIMIT 1;

-- name: CountAllTransactions :one
SELECT count(*) FROM transactions;

-- name: CountAllAccounts :one
SELECT count(*) FROM accounts;

-- name: NewestPaymentDay :one
SELECT CAST(COALESCE(max(booked_on), '') AS TEXT) FROM transactions;
