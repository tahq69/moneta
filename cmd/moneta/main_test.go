package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"strings"
	"testing"

	"moneta/internal/datadir"
	"moneta/internal/i18n"
	"moneta/internal/store"
)

func testDir(t *testing.T) *datadir.Dir {
	t.Helper()
	dir, err := datadir.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return dir
}

func TestStartAndStop(t *testing.T) {
	dir := testDir(t)
	for range 2 { // the second start finds an existing database
		a, err := startApp(t.Context(), dir, "127.0.0.1:0", hooks{})
		if err != nil {
			t.Fatal(err)
		}
		req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, a.url+"/api/session", nil)
		if err != nil {
			t.Fatal(err)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != http.StatusOK {
			t.Fatalf("status = %d", res.StatusCode)
		}
		if err := a.stop(); err != nil {
			t.Fatal(err)
		}
		if err, ok := <-a.failed; ok {
			t.Fatalf("a normal stop was reported as a failure: %v", err)
		}
	}
}

func TestTakenPortIsReplacedAndRemembered(t *testing.T) {
	var lc net.ListenConfig
	other, err := lc.Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = other.Close() }()
	taken := other.Addr().(*net.TCPAddr).Port

	dir := testDir(t)
	if err := dir.UpdateSettings(func(s *datadir.Settings) { s.Port = taken }); err != nil {
		t.Fatal(err)
	}
	start := func() int {
		ln, err := listen(context.Background(), dir, "")
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = ln.Close() }()
		return ln.Addr().(*net.TCPAddr).Port
	}
	first := start()
	if first == taken || dir.Settings().Port != first {
		t.Fatalf("port %d, remembered %d, taken %d", first, dir.Settings().Port, taken)
	}
	if again := start(); again != first {
		t.Fatalf("the port changed from %d to %d", first, again)
	}
}

func TestStartErrorsSayWhatToDo(t *testing.T) {
	boom := errors.New("boom")
	tests := []struct {
		err  error
		key  string
		args []any
	}{
		{fmt.Errorf("opening: %w", store.ErrNewerSchema), "start.newer_database", nil},
		{&store.MigrationError{Err: boom}, "start.migration_failed", []any{"migrating the database: boom"}},
		{&store.MigrationError{Err: boom, RestoreErr: boom, Backup: `C:\copy.db`}, "start.restore_failed", []any{`C:\copy.db`, "migrating the database: boom; restoring the backup: boom"}},
		{boom, "start.other", []any{"boom"}},
	}
	for _, lang := range i18n.Languages {
		for _, tt := range tests {
			got := startErrorText(lang, tt.err)
			if want := i18n.T(lang, tt.key, tt.args...); got != want || strings.Contains(got, "%!") {
				t.Errorf("%s %s: %q", lang, tt.key, got)
			}
		}
	}
}
