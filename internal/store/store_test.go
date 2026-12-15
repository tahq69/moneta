package store

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"

	"moneta/internal/migrations"
	"moneta/internal/store/db"
)

// released is the schema as shipped; tests add made-up future migrations to it.
func released(t *testing.T, extra map[string]string) fstest.MapFS {
	t.Helper()
	entries, err := migrations.FS.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	out := fstest.MapFS{}
	for _, e := range entries {
		data, err := migrations.FS.ReadFile(e.Name())
		if err != nil {
			t.Fatal(err)
		}
		out[e.Name()] = &fstest.MapFile{Data: data}
	}
	for name, body := range extra {
		out[name] = &fstest.MapFile{Data: []byte(body)}
	}
	return out
}

func paths(t *testing.T) (file, backups string) {
	t.Helper()
	// The folder name is a trap on purpose: Windows user names can hold any of this.
	dir := filepath.Join(t.TempDir(), "Jānis Пример 100% #1")
	backups = filepath.Join(dir, "backups")
	if err := os.MkdirAll(backups, 0o700); err != nil {
		t.Fatal(err)
	}
	return filepath.Join(dir, "moneta.db"), backups
}

func openWith(t *testing.T, file, backups string, schema fstest.MapFS) *Store {
	t.Helper()
	s, err := open(t.Context(), file, backups, schema)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func seed(t *testing.T, file, backups string) {
	t.Helper()
	s := openWith(t, file, backups, released(t, nil))
	if _, err := s.CreateHousehold(t.Context(), db.CreateHouseholdParams{Name: "Test home", Language: "lv"}); err != nil {
		t.Fatal(err)
	}
	closeStore(t, s)
}

func closeStore(t *testing.T, s *Store) {
	t.Helper()
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
}

func listBackups(t *testing.T, dir string) []string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(dir, "*"))
	if err != nil {
		t.Fatal(err)
	}
	return files
}

func requireHousehold(t *testing.T, s *Store) {
	t.Helper()
	h, err := s.GetHousehold(t.Context(), 1)
	if err != nil || h.Name != "Test home" {
		t.Fatalf("household = %+v, err %v", h, err)
	}
}

func TestNewDatabaseNeedsNoBackup(t *testing.T) {
	file, backups := paths(t)
	closeStore(t, openWith(t, file, backups, released(t, nil)))
	if _, err := os.Stat(file); err != nil {
		t.Fatalf("the database is not where it should be: %v", err)
	}
	if got := listBackups(t, backups); len(got) != 0 {
		t.Fatalf("backups = %v, want none", got)
	}
}

func TestReopenWithoutMigrationsMakesNoBackup(t *testing.T) {
	file, backups := paths(t)
	seed(t, file, backups)
	s := openWith(t, file, backups, released(t, nil))
	defer closeStore(t, s)
	requireHousehold(t, s)
	if got := listBackups(t, backups); len(got) != 0 {
		t.Fatalf("backups = %v, want none", got)
	}
}

func TestUpdateBacksUpThenMigrates(t *testing.T) {
	file, backups := paths(t)
	seed(t, file, backups)

	s := openWith(t, file, backups, released(t, map[string]string{
		"90001_next.sql": "-- +goose Up\nALTER TABLE households ADD COLUMN note TEXT;\n",
	}))
	defer closeStore(t, s)
	var columns int
	if err := s.sql.QueryRowContext(t.Context(), "SELECT count(*) FROM pragma_table_info('households') WHERE name = 'note'").Scan(&columns); err != nil || columns != 1 {
		t.Fatalf("the migration did not run (columns %d, err %v)", columns, err)
	}

	// The backup is the old schema with the data, and the old app can open it.
	got := listBackups(t, backups)
	if len(got) != 1 {
		t.Fatalf("backups = %v, want one", got)
	}
	old := openWith(t, got[0], t.TempDir(), released(t, nil))
	defer closeStore(t, old)
	requireHousehold(t, old)
}

func TestFailedUpdateRestoresEverything(t *testing.T) {
	file, backups := paths(t)
	seed(t, file, backups)

	// The first migration succeeds and destroys data; the second one fails.
	_, err := open(t.Context(), file, backups, released(t, map[string]string{
		"90001_wipe.sql":   "-- +goose Up\nDELETE FROM households;\n",
		"90002_broken.sql": "-- +goose Up\nINSERT INTO no_such_table VALUES (1);\n",
	}))
	var migrationErr *MigrationError
	if !errors.As(err, &migrationErr) {
		t.Fatalf("err = %v, want a MigrationError", err)
	}
	if migrationErr.RestoreErr != nil || migrationErr.Backup == "" {
		t.Fatalf("restore failed: %+v", migrationErr)
	}

	s := openWith(t, file, backups, released(t, nil)) // the old app still works
	defer closeStore(t, s)
	requireHousehold(t, s)
}

func TestOlderAppRefusesNewerDatabase(t *testing.T) {
	file, backups := paths(t)
	closeStore(t, openWith(t, file, backups, released(t, map[string]string{
		"90001_next.sql": "-- +goose Up\nALTER TABLE households ADD COLUMN note TEXT;\n",
	})))
	if _, err := open(t.Context(), file, backups, released(t, nil)); !errors.Is(err, ErrNewerSchema) {
		t.Fatalf("err = %v, want ErrNewerSchema", err)
	}
}

func TestTxRollsBack(t *testing.T) {
	file, backups := paths(t)
	s := openWith(t, file, backups, released(t, nil))
	defer closeStore(t, s)
	boom := errors.New("boom")
	err := s.Tx(t.Context(), func(q *db.Queries) error {
		if _, err := q.CreateHousehold(t.Context(), db.CreateHouseholdParams{Name: "Test home", Language: "en"}); err != nil {
			return err
		}
		return boom
	})
	if !errors.Is(err, boom) {
		t.Fatalf("err = %v, want boom", err)
	}
	if n, err := s.CountHouseholds(t.Context()); err != nil || n != 0 {
		t.Fatalf("households = %d (err %v), want 0", n, err)
	}
}

// sqlc counts bytes as characters: after a non-ASCII character, even in a comment, it
// silently cuts the end off the query. Real text belongs in parameters anyway.
func TestQueryFilesAreASCII(t *testing.T) {
	files, err := filepath.Glob("queries/*.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("no query files (err %v)", err)
	}
	for _, file := range files {
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for i, b := range data {
			if b > 127 {
				t.Errorf("%s: non-ASCII character at byte %d", file, i)
				break
			}
		}
	}
}
