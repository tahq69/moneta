package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"moneta/internal/backup"
	"moneta/internal/datadir"
	"moneta/internal/store"
)

// damaged makes a data folder whose database was opened once, saved in as many backups as
// asked, and then broken.
func damaged(t *testing.T, backups int) *datadir.Dir {
	t.Helper()
	dir, err := datadir.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	s, err := store.Open(t.Context(), dir.Database(), dir.Backups())
	if err != nil {
		t.Fatal(err)
	}
	for range backups {
		if _, err := s.Snapshot(t.Context(), dir.Backups(), backup.ReasonManual); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	overwrite(t, dir.Database())
	return dir
}

func overwrite(t *testing.T, file string) {
	t.Helper()
	f, err := os.OpenFile(file, os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.WriteString("this is no longer a database, somebody wrote over its start .........")
	if err := errors.Join(err, f.Close()); err != nil {
		t.Fatal(err)
	}
}

func opens(t *testing.T, dir *datadir.Dir) error {
	t.Helper()
	s, err := store.Open(t.Context(), dir.Database(), dir.Backups())
	if err != nil {
		return err
	}
	return s.Close()
}

func answer(yes bool, asked *int) func(string, string) (bool, error) {
	return func(string, string) (bool, error) {
		*asked++
		return yes, nil
	}
}

func TestDamagedDatabaseWithGoodBackup(t *testing.T) {
	dir := damaged(t, 1)
	if err := opens(t, dir); !errors.Is(err, store.ErrDamaged) {
		t.Fatalf("opening = %v, want ErrDamaged", err)
	}
	before, err := os.ReadFile(dir.Database())
	if err != nil {
		t.Fatal(err)
	}

	asked := 0
	if restored, found, err := offerBackup(t.Context(), dir, "en", answer(false, &asked)); err != nil || restored || !found || asked != 1 {
		t.Fatalf("after no: restored %v, found %v, asked %d, err %v", restored, found, asked, err)
	}
	if err := opens(t, dir); !errors.Is(err, store.ErrDamaged) {
		t.Fatalf("changed without a yes: %v", err)
	}

	if restored, _, err := offerBackup(t.Context(), dir, "en", answer(true, &asked)); err != nil || !restored {
		t.Fatalf("after yes: restored %v, err %v", restored, err)
	}
	if err := opens(t, dir); err != nil {
		t.Fatal(err)
	}
	kept, err := filepath.Glob(dir.Database() + ".damaged-*")
	if err != nil || len(kept) == 0 {
		t.Fatalf("the damaged file is gone: %v, %v", kept, err)
	}
	if after, err := os.ReadFile(kept[0]); err != nil || string(after) != string(before) {
		t.Errorf("the damaged file changed (%v)", err)
	}
}

func TestDamagedDatabaseWithoutGoodBackup(t *testing.T) {
	for name, backups := range map[string]int{"none": 0, "only damaged ones": 2} {
		t.Run(name, func(t *testing.T) {
			dir := damaged(t, backups)
			saved, err := filepath.Glob(filepath.Join(dir.Backups(), "*.db"))
			if err != nil || len(saved) != backups {
				t.Fatalf("backups = %v, %v", saved, err)
			}
			for _, file := range saved {
				overwrite(t, file)
			}
			asked := 0
			restored, found, err := offerBackup(t.Context(), dir, "en", answer(true, &asked))
			if err != nil || restored || found || asked != 0 {
				t.Fatalf("restored %v, found %v, asked %d, err %v", restored, found, asked, err)
			}
		})
	}
}
