-- name: CreateUser :one
INSERT INTO users (household_id, username, display_name, password_hash, language, last_seen_version)
VALUES (?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: GetUserByUsername :one
-- Login only: the household is not known yet.
SELECT * FROM users WHERE username = ?;

-- name: GetUser :one
SELECT * FROM users WHERE id = ? AND household_id = ?;

-- name: UpdateUserProfile :one
UPDATE users SET display_name = ?, language = ?, theme = ?
WHERE id = ? AND household_id = ?
RETURNING *;

-- name: UpdateUserPassword :one
UPDATE users SET password_hash = ?, session_version = session_version + 1
WHERE id = ? AND household_id = ?
RETURNING *;
