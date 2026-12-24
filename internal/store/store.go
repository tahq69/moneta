// Package store opens the database and gives typed access to it. Queries live in
// queries/*.sql; sqlc turns them into the db package.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"

	"moneta/internal/backup"
	"moneta/internal/migrations"
	"moneta/internal/sqlitedb"
	"moneta/internal/store/db"

	"github.com/pressly/goose/v3"
)

// ErrNewerSchema means a newer app version already changed this database.
// Opening it could damage the data, so the app must not start.
var ErrNewerSchema = errors.New("the database was made by a newer version of the app")

// MigrationError means an update of the database failed. The database is back to
// what it was before, unless RestoreErr is set.
type MigrationError struct {
	Err        error
	RestoreErr error
	// Backup is the copy made before the update ("" for a new database).
	Backup string
}

func (e *MigrationError) Error() string {
	if e.RestoreErr != nil {
		return fmt.Sprintf("migrating the database: %v; restoring the backup: %v", e.Err, e.RestoreErr)
	}
	return fmt.Sprintf("migrating the database: %v", e.Err)
}

func (e *MigrationError) Unwrap() error { return e.Err }

// Store is the open database.
type Store struct {
	*db.Queries
	sql  *sql.DB
	file string
}

// Open opens the database file, creating it if needed, and brings its schema up to
// date. Existing data is backed up into backupDir before any migration runs.
func Open(ctx context.Context, file, backupDir string) (*Store, error) {
	return open(ctx, file, backupDir, migrations.FS)
}

func open(ctx context.Context, file, backupDir string, schema fs.FS) (*Store, error) {
	conn, err := sqlitedb.Open(file)
	if err != nil {
		return nil, err
	}
	err = checkDamage(ctx, conn)
	if err == nil {
		err = migrate(ctx, conn, file, backupDir, schema)
	}
	if err != nil {
		return nil, errors.Join(err, conn.Close())
	}
	return &Store{Queries: db.New(conn), sql: conn, file: file}, nil
}

func (s *Store) Close() error { return s.sql.Close() }

// Snapshot writes a checked copy of the database into dir and returns its path.
func (s *Store) Snapshot(ctx context.Context, dir string, reason backup.Reason) (string, error) {
	return backup.Create(ctx, s.sql, dir, reason)
}

// Tx runs fn in one transaction: all of its writes happen, or none.
func (s *Store) Tx(ctx context.Context, fn func(*db.Queries) error) (err error) {
	tx, err := s.sql.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("starting a transaction: %w", err)
	}
	defer func() {
		if rbErr := tx.Rollback(); rbErr != nil && !errors.Is(rbErr, sql.ErrTxDone) {
			err = errors.Join(err, rbErr)
		}
	}()
	if err := fn(s.WithTx(tx)); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("committing: %w", err)
	}
	return nil
}

func migrate(ctx context.Context, conn *sql.DB, file, backupDir string, schema fs.FS) error {
	provider, err := goose.NewProvider(goose.DialectSQLite3, conn, schema, goose.WithLogger(goose.NopLogger()))
	if err != nil {
		return fmt.Errorf("loading migrations: %w", err)
	}
	current, target, err := provider.GetVersions(ctx)
	if err != nil {
		return fmt.Errorf("reading the schema version: %w", err)
	}
	switch {
	case current > target:
		return fmt.Errorf("%w (schema %d, this app knows %d)", ErrNewerSchema, current, target)
	case current == target:
		return nil
	}

	saved := ""
	if current > 0 { // there is data to protect
		if saved, err = backup.Create(ctx, conn, backupDir, backup.ReasonPreUpdate); err != nil {
			return fmt.Errorf("backing up before the update: %w", err)
		}
	}
	slog.Info("migrating the database", "from", current, "to", target)
	if _, err := provider.Up(ctx); err != nil {
		return &MigrationError{Err: err, Backup: saved, RestoreErr: undo(ctx, conn, file, saved)}
	}
	return nil
}

// undo puts the database back after a failed migration. Each migration is atomic
// on its own, but an update may contain several and stop in the middle.
func undo(ctx context.Context, conn *sql.DB, file, saved string) error {
	if err := conn.Close(); err != nil {
		return err
	}
	if saved == "" { // a new database: remove the half-built one
		return errors.Join(remove(file), remove(file+"-wal"), remove(file+"-shm"))
	}
	return backup.Restore(ctx, saved, file)
}

func remove(file string) error {
	if err := os.Remove(file); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}
