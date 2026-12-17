package server

import (
	"database/sql"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"moneta/internal/backup"
	"moneta/internal/sqlitedb"
)

// backupOf makes a backup of the app's database, the way Moneta makes them, and returns its bytes.
func (a *testApp) backupOf() []byte {
	a.t.Helper()
	conn, err := sqlitedb.Open(a.file)
	if err != nil {
		a.t.Fatal(err)
	}
	defer func() { _ = conn.Close() }()
	file, err := backup.Create(a.t.Context(), conn, a.t.TempDir(), "test")
	if err != nil {
		a.t.Fatal(err)
	}
	data, err := os.ReadFile(file)
	if err != nil {
		a.t.Fatal(err)
	}
	return data
}

func TestRestoreInTheFirstRun(t *testing.T) {
	old := newTestApp(t)
	c := old.setUp()
	c.do(http.MethodPost, "/api/accounts", obj{"bank": "Swedbank", "type": "checking", "label": "", "openingBalance": 100}).
		want(http.StatusCreated)
	saved := old.backupOf()

	app := newTestApp(t)
	browser := app.client()
	browser.do(http.MethodPost, "/api/setup/restore", saved).want(http.StatusNoContent)

	// Everybody logs in again, with the logins of the backup.
	if s := browser.session(); s.SetupRequired || s.User != nil || s.DefaultLanguage != "lv" {
		t.Fatalf("after the restore: %+v", s)
	}
	browser.login("анна", testPassword).want(http.StatusOK)
	if got := browser.accounts(); len(got) != 1 || got[0].Bank != "Swedbank" || got[0].Balance != 100 {
		t.Fatalf("accounts after the restore = %+v", got)
	}
	// Nothing is left behind next to the database.
	if leftovers, _ := filepath.Glob(filepath.Join(filepath.Dir(app.file), "restore-*")); len(leftovers) > 0 {
		t.Errorf("left behind: %v", leftovers)
	}

	// Only in the first run.
	app.client().do(http.MethodPost, "/api/setup/restore", saved).want(http.StatusConflict)
}

func TestRestoreRefusesOtherFiles(t *testing.T) {
	empty := newTestApp(t) // a Moneta database whose first run never finished

	other := filepath.Join(t.TempDir(), "other.db")
	conn, err := sql.Open("sqlite", other)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.ExecContext(t.Context(), "CREATE TABLE notes (text TEXT)"); err != nil {
		t.Fatal(err)
	}
	if err := conn.Close(); err != nil {
		t.Fatal(err)
	}
	notMoneta, err := os.ReadFile(other)
	if err != nil {
		t.Fatal(err)
	}

	newer := newTestApp(t)
	newer.setUp()
	newer.exec("INSERT INTO goose_db_version (version_id, is_applied) VALUES (9999, 1)")

	app := newTestApp(t)
	for name, tt := range map[string]struct {
		file []byte
		key  string
	}{
		"not a database":       {[]byte("holiday photos"), "error.not_a_backup"},
		"another database":     {notMoneta, "error.not_a_backup"},
		"nobody set it up":     {empty.backupOf(), "error.not_a_backup"},
		"from a newer version": {newer.backupOf(), "error.backup_too_new"},
	} {
		t.Log(name)
		app.client().do(http.MethodPost, "/api/setup/restore", tt.file).wantError(http.StatusUnprocessableEntity, tt.key)
	}
	// Huma needs a body; an empty file gets the general message.
	app.client().do(http.MethodPost, "/api/setup/restore", []byte{}).wantError(http.StatusBadRequest, "error.invalid_input")
	if s := app.client().session(); !s.SetupRequired {
		t.Fatal("a refused file changed the database")
	}
	// The first run still works.
	app.setUp()
}
