-- Bank connections

-- name: GetBankAccess :one
SELECT * FROM bank_access WHERE user_id = ? AND household_id = ?;

-- name: SetBankAccess :exec
INSERT INTO bank_access (user_id, household_id, app_id) VALUES (?, ?, ?)
ON CONFLICT (user_id) DO UPDATE SET app_id = excluded.app_id;

-- name: DeleteBankAccess :exec
DELETE FROM bank_access WHERE user_id = ? AND household_id = ?;

-- name: ListBankConnections :many
SELECT c.*, u.display_name AS person
FROM bank_connections c JOIN users u ON u.id = c.user_id
WHERE c.household_id = ? ORDER BY c.bank COLLATE NOCASE, c.id;

-- name: GetBankConnection :one
SELECT * FROM bank_connections WHERE id = ? AND household_id = ?;

-- name: SaveBankConnection :one
INSERT INTO bank_connections (household_id, user_id, bank, session_id, valid_until)
VALUES (?, ?, ?, ?, ?)
ON CONFLICT (user_id, bank) DO UPDATE SET session_id = excluded.session_id, valid_until = excluded.valid_until
RETURNING *;

-- name: DeleteBankConnection :exec
DELETE FROM bank_connections WHERE id = ? AND household_id = ?;

-- name: ListBankAccounts :many
SELECT * FROM bank_accounts WHERE household_id = ? ORDER BY id;

-- name: GetBankAccount :one
SELECT * FROM bank_accounts WHERE id = ? AND household_id = ?;

-- name: GetBankAccountOf :one
SELECT * FROM bank_accounts WHERE account_id = ? AND household_id = ?;

-- Logging in again: the account keeps what it was matched with.
-- name: SaveBankAccount :exec
INSERT INTO bank_accounts (household_id, connection_id, uid, hash, iban, name, currency)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (connection_id, hash) DO UPDATE SET uid = excluded.uid, iban = excluded.iban,
    name = excluded.name, currency = excluded.currency, problem = '';

-- Another account in Moneta means a new first reading.
-- name: MatchBankAccount :exec
UPDATE bank_accounts SET account_id = ?, started = 0, paused = 0, read_through = NULL, updated_at = NULL, problem = ''
WHERE id = ? AND household_id = ?;

-- Switching the updates on also ends the pause of an undo.
-- name: SetBankAccountAuto :exec
UPDATE bank_accounts SET auto = @auto, paused = CASE WHEN CAST(@auto AS INTEGER) = 1 THEN 0 ELSE paused END
WHERE id = @id AND household_id = @household_id;

-- name: SetBankAccountRead :exec
UPDATE bank_accounts SET started = 1, paused = 0, problem = '', read_through = ?, updated_at = ?, tried_at = ?
WHERE id = ? AND household_id = ?;

-- name: SetBankAccountFailed :exec
UPDATE bank_accounts SET problem = ?, tried_at = ? WHERE id = ? AND household_id = ?;

-- An undone reading: no more updates by themselves, and the next one starts where it did.
-- name: PauseBankAccount :exec
UPDATE bank_accounts SET paused = 1, read_through = CAST(min(coalesce(read_through, CAST(@day AS TEXT)), CAST(@day AS TEXT)) AS TEXT)
WHERE id = @id AND household_id = @household_id;

-- A file was undone: what it had of a connected account was left out of the readings, so the
-- next one starts where the file did and compares anew.
-- name: RewindBankAccount :exec
UPDATE bank_accounts SET read_through = CAST(min(read_through, CAST(@day AS TEXT)) AS TEXT)
WHERE account_id = @account_id AND household_id = @household_id AND read_through IS NOT NULL;

-- name: DeleteHeldBankPaymentsFrom :exec
DELETE FROM bank_held
WHERE bank_held.household_id = @household_id AND booked_on >= @day
    AND bank_account_id IN (SELECT a.id FROM bank_accounts a WHERE a.account_id = @account_id);

-- The accounts whose daily reading is due, of all households of this PC.
-- name: ListDueBankAccounts :many
SELECT * FROM bank_accounts
WHERE auto = 1 AND paused = 0 AND started = 1 AND account_id IS NOT NULL AND problem <> 'ended'
  AND (tried_at IS NULL OR tried_at <= ?)
  AND connection_id IN (SELECT c.id FROM bank_connections c JOIN users u ON u.id = c.user_id WHERE u.active = 1)
ORDER BY id;

-- name: ListHeldBankPayments :many
SELECT * FROM bank_held WHERE household_id = ? ORDER BY booked_on, id;

-- name: ListBankAccountHeld :many
SELECT * FROM bank_held WHERE bank_account_id = ? AND household_id = ?;

-- name: GetHeldBankPayment :one
SELECT * FROM bank_held WHERE id = ? AND household_id = ?;

-- name: HoldBankPayment :exec
INSERT INTO bank_held (household_id, bank_account_id, external_id, booked_on, amount, currency,
                       counterparty, description, reference, raw, left_out)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (bank_account_id, external_id) DO NOTHING;

-- name: LeaveOutHeldBankPayment :exec
UPDATE bank_held SET left_out = 1 WHERE id = ? AND household_id = ?;

-- name: DeleteHeldBankPayment :exec
DELETE FROM bank_held WHERE id = ? AND household_id = ?;

-- name: DeleteBankAccountHeld :exec
DELETE FROM bank_held WHERE bank_account_id = ? AND household_id = ?;

-- The payments of an account from a day on, with how they came.
-- name: ListKnownPayments :many
SELECT t.booked_on, t.amount, t.fee, t.counterparty, t.description, t.external_id,
       CAST(b.bank_account_id IS NOT NULL AS INTEGER) AS from_bank
FROM transactions t LEFT JOIN import_batches b ON b.id = t.batch_id
WHERE t.account_id = ? AND t.household_id = ? AND t.booked_on >= ? AND t.mirror = 0
ORDER BY t.booked_on, t.id;

-- name: LastPaymentDay :one
SELECT CAST(coalesce(max(booked_on), '') AS TEXT) AS day FROM transactions
WHERE account_id = ? AND household_id = ? AND mirror = 0 AND batch_id IS NOT NULL;
