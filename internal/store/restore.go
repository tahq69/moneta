package store

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"moneta/internal/backup"
	"moneta/internal/migrations"
	"moneta/internal/sqlitedb"

	"modernc.org/sqlite"
)

// ErrNotMoneta means a file is not a database of Moneta, or one without a household.
var ErrNotMoneta = errors.New("not a Moneta database")

// ReplaceWith puts the database read from r in place of this one (a restore). The copy is
// checked and brought up to the schema of this app first, in a folder of its own; until it
// is copied in, nothing here changes. Errors include ErrNotMoneta and ErrNewerSchema.
// backup.Restore is the way for a closed database; this one keeps the store open.
func (s *Store) ReplaceWith(ctx context.Context, r io.Reader) (err error) {
	dir, err := os.MkdirTemp(filepath.Dir(s.file), "restore-")
	if err != nil {
		return fmt.Errorf("making a folder for the restore: %w", err)
	}
	defer func() { err = errors.Join(err, os.RemoveAll(dir)) }()

	file := filepath.Join(dir, "moneta.db")
	if err := writeFile(file, r); err != nil {
		return fmt.Errorf("saving the backup: %w", err)
	}
	if err := backup.Validate(ctx, file); err != nil {
		return fmt.Errorf("%w: %w", ErrNotMoneta, err)
	}
	if err := checkMoneta(ctx, file); err != nil {
		return err
	}
	// Backups of older versions are updated like an installed database would be.
	other, err := open(ctx, file, dir, migrations.FS)
	if err != nil {
		return err
	}
	n, err := other.CountHouseholds(ctx)
	if err == nil && n == 0 {
		err = ErrNotMoneta // the backup of a first run that was never finished
	}
	if err = errors.Join(err, other.Close()); err != nil {
		return err
	}
	return s.restoreFrom(ctx, file)
}

// checkMoneta looks for the tables every database of Moneta has. Without this check the
// migrations would turn any SQLite file into an empty Moneta database.
func checkMoneta(ctx context.Context, file string) (err error) {
	conn, err := sqlitedb.OpenReadOnly(file)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, conn.Close()) }()
	var n int
	err = conn.QueryRowContext(ctx,
		"SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name IN ('goose_db_version', 'households')",
	).Scan(&n)
	if err != nil {
		return fmt.Errorf("%w: %w", ErrNotMoneta, err)
	}
	if n != 2 {
		return ErrNotMoneta
	}
	return nil
}

// restoreFrom copies a database file into the open one with SQLite's backup API, all pages
// in one step. Other connections see the new data in their next transaction.
func (s *Store) restoreFrom(ctx context.Context, file string) error {
	src, err := sqlitedb.URI(file, nil)
	if err != nil {
		return err
	}
	conn, err := s.sql.Conn(ctx)
	if err != nil {
		return fmt.Errorf("opening a connection for the restore: %w", err)
	}
	defer func() { _ = conn.Close() }()
	return conn.Raw(func(driverConn any) error {
		c, ok := driverConn.(interface {
			NewRestore(string) (*sqlite.Backup, error)
		})
		if !ok {
			return errors.New("the database driver cannot restore")
		}
		b, err := c.NewRestore(src)
		if err != nil {
			return fmt.Errorf("starting the restore: %w", err)
		}
		if _, err = b.Step(-1); err != nil {
			err = fmt.Errorf("copying the backup: %w", err)
		}
		return errors.Join(err, b.Finish())
	})
}

func writeFile(file string, r io.Reader) (err error) {
	f, err := os.OpenFile(file, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, f.Close()) }()
	if _, err := io.Copy(f, r); err != nil {
		return err
	}
	return f.Sync()
}
