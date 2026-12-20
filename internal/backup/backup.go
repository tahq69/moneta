// Package backup makes and restores snapshots of the database (spec §9.4).
package backup

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"moneta/internal/sqlitedb"
)

// Reason says why a snapshot was made; it is part of the file name.
type Reason string

const ReasonPreUpdate Reason = "pre-update"

// Create writes a consistent copy of the open database into dir and returns its
// path. The copy gets its final name only after it was opened and checked, so
// every file called moneta-*.db in the folder is a usable backup.
func Create(ctx context.Context, db *sql.DB, dir string, reason Reason) (string, error) {
	file, err := freeName(dir, time.Now(), reason)
	if err != nil {
		return "", err
	}
	tmp := file + ".tmp"
	if err := removeIfExists(tmp); err != nil {
		return "", fmt.Errorf("removing an unfinished backup: %w", err)
	}
	if _, err := db.ExecContext(ctx, "VACUUM INTO ?", tmp); err != nil {
		return "", errors.Join(fmt.Errorf("writing the backup: %w", err), removeIfExists(tmp))
	}
	if err := Validate(ctx, tmp); err != nil {
		return "", errors.Join(err, removeIfExists(tmp))
	}
	if err := os.Rename(tmp, file); err != nil {
		return "", fmt.Errorf("naming the backup: %w", err)
	}
	return file, nil
}

// Validate opens a backup read-only and runs SQLite's integrity check.
func Validate(ctx context.Context, file string) (err error) {
	db, err := sqlitedb.OpenReadOnly(file)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, db.Close()) }()
	var result string
	if err := db.QueryRowContext(ctx, "PRAGMA integrity_check(1)").Scan(&result); err != nil {
		return fmt.Errorf("checking the backup: %w", err)
	}
	if result != "ok" {
		return fmt.Errorf("checking the backup: %s", result)
	}
	return nil
}

// Restore replaces the database file with a backup. The database must be closed.
func Restore(ctx context.Context, backupFile, dbFile string) error {
	if err := Validate(ctx, backupFile); err != nil {
		return err
	}
	tmp := dbFile + ".restore"
	if err := copyFile(backupFile, tmp); err != nil {
		return errors.Join(fmt.Errorf("copying the backup: %w", err), removeIfExists(tmp))
	}
	// A leftover WAL belongs to the old file and would corrupt the restored one.
	for _, suffix := range []string{"-wal", "-shm"} {
		if err := removeIfExists(dbFile + suffix); err != nil {
			return fmt.Errorf("removing the old database log: %w", err)
		}
	}
	if err := os.Rename(tmp, dbFile); err != nil {
		return fmt.Errorf("putting the backup in place: %w", err)
	}
	return nil
}

func freeName(dir string, now time.Time, reason Reason) (string, error) {
	base := fmt.Sprintf("moneta-%s-%s", now.UTC().Format("20060102-150405"), reason)
	for i := 1; i < 100; i++ {
		file := filepath.Join(dir, base+".db")
		if i > 1 {
			file = filepath.Join(dir, fmt.Sprintf("%s-%d.db", base, i))
		}
		if _, err := os.Stat(file); errors.Is(err, fs.ErrNotExist) {
			return file, nil
		} else if err != nil {
			return "", fmt.Errorf("looking at the backup folder: %w", err)
		}
	}
	return "", errors.New("too many backups with the same name")
}

// Copy puts a copy of a backup in another folder. The copy gets its name only when it is whole.
func Copy(from, to string) error {
	if _, err := os.Stat(to); err == nil {
		return nil // already there
	}
	tmp := to + ".tmp"
	if err := copyFile(from, tmp); err != nil {
		return errors.Join(fmt.Errorf("copying a backup: %w", err), removeIfExists(tmp))
	}
	if err := os.Rename(tmp, to); err != nil {
		return errors.Join(fmt.Errorf("naming the copy: %w", err), removeIfExists(tmp))
	}
	return nil
}

func copyFile(from, to string) (err error) {
	src, err := os.Open(from)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, src.Close()) }()
	dst, err := os.OpenFile(to, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, dst.Close()) }()
	if _, err := io.Copy(dst, src); err != nil {
		return err
	}
	return dst.Sync()
}

func removeIfExists(file string) error {
	if err := os.Remove(file); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}
