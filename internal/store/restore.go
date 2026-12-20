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
	"moneta/internal/store/db"

	"modernc.org/sqlite"
)

// ErrNotMoneta means a file is not a database of Moneta, or one without a household.
var ErrNotMoneta = errors.New("not a Moneta database")

// ReplaceWith puts the database read from r in place of this one (a restore). The copy is
// checked and brought up to the schema of this app first, in a folder of its own; until it
// is copied in, nothing here changes. Errors include ErrNotMoneta and ErrNewerSchema.
// backup.Restore is the way for a closed database; this one keeps the store open.
func (s *Store) ReplaceWith(ctx context.Context, r io.Reader) (err error) {
	return s.withCopy(ctx, r, func(file string, _ Contents) error { return s.restoreFrom(ctx, file) })
}

// Inspect says what the database read from r holds, without changing anything. It checks the
// copy like ReplaceWith does, so what it shows is what a restore would bring.
func (s *Store) Inspect(ctx context.Context, r io.Reader) (c Contents, err error) {
	err = s.withCopy(ctx, r, func(_ string, found Contents) error {
		c = found
		return nil
	})
	return c, err
}

// Contents says what a budget holds: enough to tell whether it is the one people mean.
type Contents struct {
	Household string
	Payments  int64
	Accounts  int64
	// Newest is the day of the newest payment, "" without payments.
	Newest string
}

// Contents says what this database holds now.
func (s *Store) Contents(ctx context.Context) (Contents, error) { return contentsOf(ctx, s.Queries) }

func contentsOf(ctx context.Context, q *db.Queries) (c Contents, err error) {
	if c.Household, err = q.GetInstallHouseholdName(ctx); err != nil {
		return c, fmt.Errorf("reading the household: %w", err)
	}
	if c.Payments, err = q.CountAllTransactions(ctx); err != nil {
		return c, fmt.Errorf("counting payments: %w", err)
	}
	if c.Accounts, err = q.CountAllAccounts(ctx); err != nil {
		return c, fmt.Errorf("counting accounts: %w", err)
	}
	if c.Newest, err = q.NewestPaymentDay(ctx); err != nil {
		return c, fmt.Errorf("finding the newest payment: %w", err)
	}
	return c, nil
}

// withCopy saves r in a folder of its own, checks it and brings it up to the schema of this
// app, like an installed database would be, and calls use with the file. Until use copies it
// somewhere, nothing outside the folder changes.
func (s *Store) withCopy(ctx context.Context, r io.Reader, use func(file string, c Contents) error) (err error) {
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
	other, err := open(ctx, file, dir, migrations.FS)
	if err != nil {
		return err
	}
	n, err := other.CountHouseholds(ctx)
	if err == nil && n == 0 {
		err = ErrNotMoneta // the backup of a first run that was never finished
	}
	var c Contents
	if err == nil {
		c, err = contentsOf(ctx, other.Queries)
	}
	if err = errors.Join(err, other.Close()); err != nil {
		return err
	}
	return use(file, c)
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
