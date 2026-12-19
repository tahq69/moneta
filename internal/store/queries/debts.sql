-- name: ListDebts :many
SELECT * FROM debts WHERE household_id = ? AND deleted = 0 ORDER BY closed_on IS NOT NULL, id;

-- name: GetDebt :one
SELECT * FROM debts WHERE id = ? AND household_id = ? AND deleted = 0;

-- name: CreateDebt :one
INSERT INTO debts (household_id, name, kind, lender, reference, original, balance, as_of, rate, payment, day)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: UpdateDebt :execrows
UPDATE debts SET name = ?, kind = ?, lender = ?, reference = ?, original = ?, balance = ?, as_of = ?,
    rate = ?, payment = ?, day = ?
WHERE id = ? AND household_id = ? AND deleted = 0;

-- name: SetDebtClosed :execrows
UPDATE debts SET closed_on = ? WHERE id = ? AND household_id = ? AND deleted = 0;

-- name: SetDebtDeleted :execrows
UPDATE debts SET deleted = ? WHERE id = ? AND household_id = ?;

-- name: PutDebt :execrows
UPDATE debts SET name = ?, kind = ?, lender = ?, reference = ?, original = ?, balance = ?, as_of = ?,
    rate = ?, payment = ?, day = ?, closed_on = ?, deleted = ?
WHERE id = ? AND household_id = ?;

-- name: PurgeDeletedDebts :exec
DELETE FROM debts WHERE household_id = ? AND deleted = 1;

-- name: ListInstalments :many
SELECT * FROM debt_instalments WHERE household_id = ? AND debt_id = ? ORDER BY due_on, id;

-- name: ListHouseholdInstalments :many
SELECT * FROM debt_instalments WHERE household_id = ? ORDER BY debt_id, due_on, id;

-- name: CreateInstalment :one
INSERT INTO debt_instalments (household_id, debt_id, due_on, principal, interest, fee)
VALUES (?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: UpdateInstalment :execrows
UPDATE debt_instalments SET due_on = ?, principal = ?, interest = ?, fee = ?
WHERE id = ? AND debt_id = ? AND household_id = ?;

-- name: DeleteInstalment :execrows
DELETE FROM debt_instalments WHERE id = ? AND debt_id = ? AND household_id = ?;

-- name: DeleteInstalments :exec
DELETE FROM debt_instalments WHERE household_id = ? AND debt_id = ?;

-- name: LatestDebtPlan :one
SELECT * FROM debt_plans WHERE household_id = ? ORDER BY id DESC LIMIT 1;

-- name: CreateDebtPlan :one
INSERT INTO debt_plans (household_id, strategy, extra, debt_id, saved_on, start_left, months)
VALUES (?, ?, ?, ?, ?, ?, ?)
RETURNING *;
