package server

import (
	"net/http"
	"path/filepath"
	"strings"
	"testing"
)

type backupsBody struct {
	Today   string
	Backups []struct {
		Name   string
		Reason string
		Size   int64
	}
	Folder  struct{ Kind, Path string }
	Folders []struct{ Kind, Path string }
	Now     struct {
		Household          string
		Payments, Accounts int64
	}
}

func (c *client) backups() backupsBody {
	c.app.t.Helper()
	var body backupsBody
	c.do(http.MethodGet, "/api/backups", nil).want(http.StatusOK).decode(&body)
	return body
}

func TestBackupMakeDownloadDelete(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	if got := c.backups(); len(got.Backups) != 0 || got.Now.Household != "Test home" || got.Folder.Kind != "app" {
		t.Fatalf("before: %+v", got)
	}

	c.do(http.MethodPost, "/api/backups", nil).want(http.StatusNoContent)
	list := c.backups().Backups
	if len(list) != 1 || list[0].Reason != "manual" || list[0].Size == 0 {
		t.Fatalf("after making one: %+v", list)
	}

	file := c.do(http.MethodGet, "/api/backups/"+list[0].Name+"/file", nil).want(http.StatusOK)
	if !strings.HasPrefix(file.Body.String(), "SQLite format 3") {
		t.Errorf("the download is not a database: %.20q", file.Body.String())
	}

	c.do(http.MethodDelete, "/api/backups/"+list[0].Name, nil).want(http.StatusNoContent)
	if got := c.backups().Backups; len(got) != 0 {
		t.Errorf("after deleting: %+v", got)
	}
	c.do(http.MethodDelete, "/api/backups/"+list[0].Name, nil).want(http.StatusNotFound)
}

// Only files that Moneta made are reachable: no path leaves the folder.
func TestBackupNamesCannotLeaveTheFolder(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	for _, name := range []string{"..%2Fmoneta.db", "moneta.db", "..%5Cmoneta.db", "moneta-20261130-061200-auto.db"} {
		c.do(http.MethodGet, "/api/backups/"+name+"/file", nil).want(http.StatusNotFound)
		c.do(http.MethodDelete, "/api/backups/"+name, nil).want(http.StatusNotFound)
		c.do(http.MethodPost, "/api/backups/"+name+"/restore", nil).want(http.StatusNotFound)
	}
}

func TestBackupLookDoesNotChangeAnything(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.do(http.MethodPost, "/api/backups", nil).want(http.StatusNoContent)
	name := c.backups().Backups[0].Name
	app.exec("UPDATE households SET name = 'Changed'")

	var got struct {
		Household string
		Accounts  int64
	}
	c.do(http.MethodPost, "/api/backups/"+name+"/look", nil).want(http.StatusOK).decode(&got)
	if got.Household != "Test home" {
		t.Errorf("the backup holds %+v", got)
	}
	if c.backups().Now.Household != "Changed" {
		t.Error("looking changed the budget")
	}
	if n := len(c.backups().Backups); n != 1 {
		t.Errorf("%d backups, looking must not make one", n)
	}
}

func TestRestoreFromTheListMakesACopyFirstAndEndsLogins(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.do(http.MethodPost, "/api/backups", nil).want(http.StatusNoContent)
	name := c.backups().Backups[0].Name
	app.exec("UPDATE households SET name = 'Changed'")

	c.do(http.MethodPost, "/api/backups/"+name+"/restore", nil).want(http.StatusNoContent)

	if s := c.session(); s.User != nil {
		t.Errorf("still logged in after a restore: %+v", s.User)
	}
	if n := app.queryInt("SELECT count(*) FROM sessions"); n != 0 {
		t.Errorf("%d logins left", n)
	}
	c.login("анна", testPassword).want(http.StatusOK)
	list := c.backups()
	if list.Now.Household != "Test home" {
		t.Errorf("the budget is %q after restoring", list.Now.Household)
	}
	var reasons []string
	for _, b := range list.Backups {
		reasons = append(reasons, b.Reason)
	}
	if !strings.Contains(strings.Join(reasons, ","), "pre-restore") {
		t.Errorf("no copy of the old budget: %v", reasons)
	}
}

func TestRestoreFromAFile(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.do(http.MethodPost, "/api/backups", nil).want(http.StatusNoContent)
	name := c.backups().Backups[0].Name
	file := c.do(http.MethodGet, "/api/backups/"+name+"/file", nil).want(http.StatusOK).Body.Bytes()
	app.exec("UPDATE households SET name = 'Changed'")

	var seen struct{ Household string }
	c.do(http.MethodPost, "/api/backups/look", file).want(http.StatusOK).decode(&seen)
	if seen.Household != "Test home" {
		t.Errorf("looked at %+v", seen)
	}
	c.do(http.MethodPost, "/api/backups/restore", file).want(http.StatusNoContent)
	c.login("анна", testPassword).want(http.StatusOK)
	if got := c.backups().Now.Household; got != "Test home" {
		t.Errorf("the budget is %q after restoring", got)
	}
}

// A file that is no backup changes nothing, not even a copy is made.
func TestRestoreRefusesWhatIsNoBackup(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	notBackup := []byte("not a database")
	c.do(http.MethodPost, "/api/backups/restore", notBackup).want(http.StatusUnprocessableEntity)
	c.do(http.MethodPost, "/api/backups/look", notBackup).want(http.StatusUnprocessableEntity)
	// Nothing at all is not a file: the request is refused before it reaches the restore.
	c.do(http.MethodPost, "/api/backups/restore", []byte{}).want(http.StatusBadRequest)
	if s := c.session(); s.User == nil {
		t.Error("a refused restore ended the login")
	}
	if n := len(c.backups().Backups); n != 0 {
		t.Errorf("%d backups after refusals", n)
	}
}

func TestBackupFolderIsChosenOnThisComputerOnly(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.do(http.MethodPost, "/api/backups", nil).want(http.StatusNoContent)
	first := c.backups().Backups[0].Name

	elsewhere := filepath.Join(t.TempDir(), "Moneta backups")
	phone := app.phoneClient()
	phone.login("анна", testPassword).want(http.StatusOK)
	phone.do(http.MethodPut, "/api/backups/folder", obj{"path": elsewhere}).want(http.StatusForbidden)
	phone.do(http.MethodPost, "/api/backups/folder/pick", nil).want(http.StatusForbidden)
	phone.do(http.MethodPost, "/api/computer/open-folder", obj{"which": "data"}).want(http.StatusForbidden)

	c.do(http.MethodPut, "/api/backups/folder", obj{"path": "relative/folder"}).want(http.StatusUnprocessableEntity)
	c.do(http.MethodPut, "/api/backups/folder", obj{"path": elsewhere}).want(http.StatusNoContent)

	got := c.backups()
	if filepath.Clean(got.Folder.Path) != filepath.Clean(elsewhere) {
		t.Errorf("folder = %+v", got.Folder)
	}
	if len(got.Backups) != 1 || got.Backups[0].Name != first {
		t.Errorf("the backups were not copied: %+v", got.Backups)
	}
	if app.dir.Settings().BackupDir == "" {
		t.Error("the folder is not remembered")
	}

	// The phone may still look at them and make one.
	phone.do(http.MethodPost, "/api/backups", nil).want(http.StatusNoContent)
	if n := len(c.backups().Backups); n != 2 {
		t.Errorf("%d backups in the new folder, want 2", n)
	}

	// Back to the folder of Moneta.
	c.do(http.MethodPut, "/api/backups/folder", obj{"path": app.dir.Backups()}).want(http.StatusNoContent)
	if app.dir.Settings().BackupDir != "" {
		t.Error("the folder of Moneta is remembered as a choice")
	}
}

func TestPickAndOpenFolder(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()

	var none struct{ Folder *struct{ Kind, Path string } }
	c.do(http.MethodPost, "/api/backups/folder/pick", nil).want(http.StatusOK).decode(&none)
	if none.Folder != nil {
		t.Errorf("the window was closed, got %+v", none.Folder)
	}

	app.host.picked = filepath.Join(t.TempDir(), "usb")
	var picked struct{ Folder *struct{ Kind, Path string } }
	c.do(http.MethodPost, "/api/backups/folder/pick", nil).want(http.StatusOK).decode(&picked)
	if picked.Folder == nil || picked.Folder.Path != app.host.picked {
		t.Errorf("picked %+v", picked.Folder)
	}

	c.do(http.MethodPost, "/api/computer/open-folder", obj{"which": "data"}).want(http.StatusNoContent)
	c.do(http.MethodPost, "/api/computer/open-folder", obj{"which": "backups"}).want(http.StatusNoContent)
	if len(app.host.opened) != 2 || app.host.opened[0] != app.dir.Path() || app.host.opened[1] != app.dir.Backups() {
		t.Errorf("opened %v", app.host.opened)
	}
	c.do(http.MethodPost, "/api/computer/open-folder", obj{"which": "elsewhere"}).want(http.StatusUnprocessableEntity)
}

func TestDashboardAsksForABackup(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	has := func() bool {
		for _, a := range c.dashboard().Attention {
			if a.Kind == "backup" {
				return true
			}
		}
		return false
	}
	if !has() {
		t.Error("no backup yet, and the dashboard says nothing")
	}
	app.backedUp()
	if has() {
		t.Error("there is a new backup, and the dashboard still asks for one")
	}
}
