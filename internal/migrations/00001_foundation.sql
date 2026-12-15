-- +goose Up

-- Times are UTC text ("2026-03-05T10:00:00Z"); they sort and compare as strings.

CREATE TABLE households (
    id         INTEGER PRIMARY KEY,
    name       TEXT    NOT NULL,
    currency   TEXT    NOT NULL DEFAULT 'EUR',
    language   TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE TABLE users (
    id                INTEGER PRIMARY KEY,
    household_id      INTEGER NOT NULL REFERENCES households (id),
    -- Stored trimmed and in lower case, so logins ignore case in any alphabet.
    username          TEXT    NOT NULL UNIQUE,
    display_name      TEXT    NOT NULL,
    password_hash     TEXT    NOT NULL,
    language          TEXT    NOT NULL,
    theme             TEXT    NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
    active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    -- Goes up on a password change; sessions from before it stop working.
    session_version   INTEGER NOT NULL DEFAULT 1,
    -- The newest app version whose "What's new" this user has seen (spec §9.4).
    last_seen_version TEXT    NOT NULL DEFAULT '',
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

CREATE INDEX users_household ON users (household_id);

CREATE TABLE sessions (
    -- HMAC of the cookie's token, so a copy of the database holds no usable logins.
    token_hash BLOB    PRIMARY KEY,
    data       BLOB    NOT NULL,
    expires_at INTEGER NOT NULL -- Unix seconds
) STRICT;

CREATE INDEX sessions_expires_at ON sessions (expires_at);

-- +goose Down

DROP TABLE sessions;
DROP TABLE users;
DROP TABLE households;
