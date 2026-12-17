-- +goose Up

-- People of the household (spec section 3). A row of users is a person; the login is
-- optional, so children can own accounts. "Has or had a login": a username and a
-- password hash. "The login works": active.
CREATE TABLE people (
    id                INTEGER PRIMARY KEY,
    household_id      INTEGER NOT NULL REFERENCES households (id),
    -- Stored trimmed and in lower case, so logins ignore case in any alphabet.
    username          TEXT    UNIQUE,
    display_name      TEXT    NOT NULL,
    password_hash     TEXT,
    language          TEXT    NOT NULL,
    theme             TEXT    NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
    active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    -- Goes up on a password change; sessions from before it stop working.
    session_version   INTEGER NOT NULL DEFAULT 1,
    -- The newest app version whose "What's new" this user has seen (spec section 9.4).
    last_seen_version TEXT    NOT NULL DEFAULT '',
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK ((username IS NULL) = (password_hash IS NULL)),
    CHECK (active = 0 OR username IS NOT NULL)
) STRICT;

INSERT INTO people (id, household_id, username, display_name, password_hash, language, theme, active,
                    session_version, last_seen_version, created_at)
SELECT id, household_id, username, display_name, password_hash, language, theme, active,
       session_version, last_seen_version, created_at
FROM users;

DROP TABLE users;
ALTER TABLE people RENAME TO users;
CREATE INDEX users_household ON users (household_id);

-- Accounts (spec section 4). The name is put together from owner, bank and type.
CREATE TABLE accounts (
    id              INTEGER PRIMARY KEY,
    household_id    INTEGER NOT NULL REFERENCES households (id),
    -- NULL: shared by the household.
    owner_id        INTEGER REFERENCES users (id),
    -- Empty for cash.
    bank            TEXT    NOT NULL,
    type            TEXT    NOT NULL CHECK (type IN ('checking', 'card', 'savings', 'investment', 'cash', 'loan')),
    label           TEXT    NOT NULL DEFAULT '',
    -- Cents; negative when money is owed.
    opening_balance INTEGER NOT NULL DEFAULT 0,
    -- Cash only: the day of the opening balance, "2026-03-05".
    since           TEXT    CHECK (since IS NULL OR type = 'cash'),
    -- Investment only: what is paid in may give income tax back (spec section 7.11).
    tax             TEXT    CHECK (tax IS NULL OR (tax IN ('pension', 'life') AND type = 'investment')),
    archived        INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    CHECK ((bank = '') = (type = 'cash'))
) STRICT;

CREATE INDEX accounts_household ON accounts (household_id);
CREATE INDEX accounts_owner ON accounts (owner_id);

-- +goose Down

DROP TABLE accounts;

-- People without a login cannot be kept.
CREATE TABLE logins (
    id                INTEGER PRIMARY KEY,
    household_id      INTEGER NOT NULL REFERENCES households (id),
    username          TEXT    NOT NULL UNIQUE,
    display_name      TEXT    NOT NULL,
    password_hash     TEXT    NOT NULL,
    language          TEXT    NOT NULL,
    theme             TEXT    NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
    active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    session_version   INTEGER NOT NULL DEFAULT 1,
    last_seen_version TEXT    NOT NULL DEFAULT '',
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;

INSERT INTO logins
SELECT id, household_id, username, display_name, password_hash, language, theme, active,
       session_version, last_seen_version, created_at
FROM users
WHERE username IS NOT NULL;

DROP TABLE users;
ALTER TABLE logins RENAME TO users;
CREATE INDEX users_household ON users (household_id);
