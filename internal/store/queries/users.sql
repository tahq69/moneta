-- name: CreateUser :one
INSERT INTO users (household_id, username, display_name, password_hash, language, active, last_seen_version)
VALUES (?, ?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: GetUserByUsername :one
-- Login only: the household is not known yet.
SELECT * FROM users WHERE username = ?;

-- name: GetUser :one
SELECT * FROM users WHERE id = ? AND household_id = ?;

-- name: ListPeople :many
-- Everyone in the household, with how many accounts they own (archived ones too).
SELECT sqlc.embed(users), (SELECT count(*) FROM accounts a WHERE a.owner_id = users.id) AS accounts
FROM users
WHERE users.household_id = ?
ORDER BY users.id;

-- name: CountOwnedAccounts :one
SELECT count(*) FROM accounts WHERE owner_id = ? AND household_id = ?;

-- name: UpdateUserProfile :one
UPDATE users SET display_name = ?, language = ?, theme = ?, recent_categories = ?
WHERE id = ? AND household_id = ?
RETURNING *;

-- name: SetLastSeenVersion :exec
UPDATE users SET last_seen_version = ? WHERE id = ? AND household_id = ?;

-- name: UpdateUserPassword :one
UPDATE users SET password_hash = ?, session_version = session_version + 1
WHERE id = ? AND household_id = ?
RETURNING *;

-- name: UpdatePerson :one
-- Name and login of a person, changed by anyone in the household. A new password ends the
-- person's sessions everywhere; so does switching the login off (session check: active).
UPDATE users SET
    display_name    = sqlc.arg(display_name),
    username        = sqlc.narg(username),
    password_hash   = coalesce(sqlc.narg(new_password_hash), password_hash),
    session_version = session_version + (sqlc.narg(new_password_hash) IS NOT NULL),
    active          = sqlc.arg(active)
WHERE id = sqlc.arg(id) AND household_id = sqlc.arg(household_id)
RETURNING *;

-- name: DeletePerson :execrows
DELETE FROM users WHERE id = ? AND household_id = ?;
