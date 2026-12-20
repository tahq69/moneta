-- name: GetSession :one
SELECT data FROM sessions WHERE token_hash = ? AND expires_at > ?;

-- name: SaveSession :exec
INSERT INTO sessions (token_hash, data, expires_at) VALUES (?, ?, ?)
ON CONFLICT (token_hash) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at;

-- name: DeleteSession :exec
DELETE FROM sessions WHERE token_hash = ?;

-- name: DeleteExpiredSessions :exec
DELETE FROM sessions WHERE expires_at <= ?;

-- name: DeleteAllSessions :exec
DELETE FROM sessions;
