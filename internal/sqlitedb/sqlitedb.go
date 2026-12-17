// Package sqlitedb opens SQLite files with the settings the whole app relies on.
package sqlitedb

import (
	"database/sql"
	"fmt"
	"net/url"
	"path/filepath"
	"strings"

	_ "modernc.org/sqlite" // the "sqlite" driver
)

// Open opens (or creates) the live database: WAL mode, foreign keys on, writers
// wait for each other, and transactions take the write lock up front so they
// cannot fail halfway with "database is locked".
func Open(path string) (*sql.DB, error) {
	return open(path, url.Values{
		"_pragma": {"busy_timeout(5000)", "journal_mode(WAL)", "synchronous(NORMAL)", "foreign_keys(1)"},
		"_txlock": {"immediate"},
	})
}

// OpenReadOnly opens an existing file without ever changing it (backups).
func OpenReadOnly(path string) (*sql.DB, error) {
	return open(path, url.Values{"mode": {"ro"}})
}

func open(path string, query url.Values) (*sql.DB, error) {
	dsn, err := URI(path, query)
	if err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("opening the database: %w", err)
	}
	return db, nil
}

// URI names a database file for SQLite: a file: URL, so folders with spaces, Cyrillic,
// % or # in their names work.
func URI(path string, query url.Values) (string, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return "", fmt.Errorf("resolving the database path: %w", err)
	}
	p := filepath.ToSlash(abs)
	if !strings.HasPrefix(p, "/") {
		p = "/" + p // C:/… → /C:/…
	}
	return (&url.URL{Scheme: "file", Path: p, RawQuery: query.Encode()}).String(), nil
}
