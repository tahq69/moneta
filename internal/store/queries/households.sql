-- name: CountHouseholds :one
SELECT count(*) FROM households;

-- name: CreateHousehold :one
INSERT INTO households (name, language) VALUES (?, ?) RETURNING *;

-- name: GetHousehold :one
SELECT * FROM households WHERE id = ?;

-- name: UpdateHouseholdLanguage :exec
-- The language of the login page and of new members.
UPDATE households SET language = ? WHERE id = ?;

-- name: GetInstallLanguage :one
-- One install holds one household; this is its language, before anyone logs in.
SELECT language FROM households ORDER BY id LIMIT 1;
