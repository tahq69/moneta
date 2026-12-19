-- Recurring payments (spec sections 6.9 and 7.6).
-- name: ListSeries :many
SELECT * FROM series WHERE household_id = ? ORDER BY id;

-- name: GetSeries :one
SELECT * FROM series WHERE id = ? AND household_id = ?;

-- name: CreateSeries :one
INSERT INTO series (household_id, name, kind, every, next_on, amount, varies, account_id, payday)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING id;

-- name: UpdateSeries :execrows
UPDATE series SET name = ?, kind = ?, every = ?, next_on = ?, amount = ?, varies = ?, account_id = ?, payday = ?
WHERE id = ? AND household_id = ?;

-- name: SetSeriesAnswer :execrows
UPDATE series SET amount = ?, ended_on = ?, answered_on = ? WHERE id = ? AND household_id = ?;

-- Only one income of a household starts its month.
-- name: ClearPayday :exec
UPDATE series SET payday = 0 WHERE household_id = ? AND id <> ?;

-- Undo puts a recurring payment back as it was, with its id, so its payments point to it again.
-- name: PutSeries :exec
INSERT INTO series (id, household_id, name, kind, every, next_on, amount, varies, account_id, payday, ended_on,
                    answered_on, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT (id) DO UPDATE SET
    name = excluded.name, kind = excluded.kind, every = excluded.every, next_on = excluded.next_on,
    amount = excluded.amount, varies = excluded.varies, account_id = excluded.account_id,
    payday = excluded.payday, ended_on = excluded.ended_on, answered_on = excluded.answered_on;

-- name: DeleteSeries :execrows
DELETE FROM series WHERE id = ? AND household_id = ?;

-- name: ListSkipped :many
SELECT s.series_id, s.day FROM series_skipped s JOIN series x ON x.id = s.series_id
WHERE x.household_id = ? ORDER BY s.series_id, s.day;

-- name: AddSkipped :exec
INSERT OR IGNORE INTO series_skipped (series_id, day) VALUES (?, ?);

-- name: DeleteSkipped :exec
DELETE FROM series_skipped WHERE series_id = ?;

-- name: ListDismissed :many
SELECT key FROM series_dismissed WHERE household_id = ? ORDER BY key;

-- name: AddDismissed :exec
INSERT OR IGNORE INTO series_dismissed (household_id, key) VALUES (?, ?);

-- name: DeleteDismissed :exec
DELETE FROM series_dismissed WHERE household_id = ?;

-- Which payment belongs to which recurring payment, and who said so.
-- name: SetTransactionSeries :exec
UPDATE transactions SET series_id = ?, series_source = ?, series_rule_id = ? WHERE id = ? AND household_id = ?;

-- A recurring payment that goes: its payments are free again.
-- name: ClearSeriesPayments :exec
UPDATE transactions SET series_id = NULL, series_source = NULL, series_rule_id = NULL
WHERE series_id = ? AND household_id = ?;

-- A rule about recurring payments that goes: its payments stay, as if people had said so.
-- name: KeepSeriesRulePayments :exec
UPDATE transactions SET series_source = 'manual', series_rule_id = NULL
WHERE series_rule_id = ? AND household_id = ?;

-- name: ListSeriesRules :many
SELECT * FROM rules WHERE household_id = ? AND action = 'series' ORDER BY position, id;
