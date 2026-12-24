package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"time"

	"moneta/internal/backup"

	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

// ErrDamaged means the database file cannot be read: it is broken, or not a database.
var ErrDamaged = errors.New("the database is damaged")

// checkDamage reads the whole file once. A household's budget is small, so this takes a
// moment at most, and it finds damage that opening alone would not notice.
func checkDamage(ctx context.Context, conn *sql.DB) error {
	var result string
	err := conn.QueryRowContext(ctx, "PRAGMA quick_check(1)").Scan(&result)
	var sqliteErr *sqlite.Error
	switch {
	case errors.As(err, &sqliteErr) && (sqliteErr.Code()&0xff == sqlite3.SQLITE_CORRUPT || sqliteErr.Code()&0xff == sqlite3.SQLITE_NOTADB):
		return fmt.Errorf("%w: %w", ErrDamaged, err)
	case err != nil:
		return fmt.Errorf("checking the database: %w", err)
	case result != "ok":
		return fmt.Errorf("%w: %s", ErrDamaged, result)
	}
	return nil
}

// Recover puts a backup in place of a damaged database that is closed. The damaged file is
// never removed: it gets another name, which is returned.
func Recover(ctx context.Context, file, backupFile string) (string, error) {
	fresh := file + ".new"
	if err := backup.Restore(ctx, backupFile, fresh); err != nil {
		return "", fmt.Errorf("copying the backup: %w", err)
	}
	kept := file + ".damaged-" + time.Now().UTC().Format("20060102-150405")
	if _, err := os.Stat(kept); !errors.Is(err, fs.ErrNotExist) {
		return "", fmt.Errorf("the name for the damaged file is taken: %w", errors.Join(fs.ErrExist, err))
	}
	// What SQLite had not written into the file yet belongs to the damaged one.
	for _, suffix := range []string{"-wal", "-shm", ""} {
		if err := os.Rename(file+suffix, kept+suffix); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return "", fmt.Errorf("keeping the damaged file: %w", err)
		}
	}
	if err := os.Rename(fresh, file); err != nil {
		return "", errors.Join(fmt.Errorf("putting the backup in place: %w", err), os.Rename(kept, file))
	}
	return kept, nil
}
