package datadir

import (
	"bytes"
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func open(t *testing.T, path string) *Dir {
	t.Helper()
	d, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestOpenCreatesFolders(t *testing.T) {
	d := open(t, filepath.Join(t.TempDir(), "Moneta"))
	for _, p := range []string{d.Path(), d.Backups(), d.Logs()} {
		if st, err := os.Stat(p); err != nil || !st.IsDir() {
			t.Errorf("%s is not a folder (err %v)", p, err)
		}
	}
}

func TestSettingsSurviveReopen(t *testing.T) {
	path := t.TempDir()
	if err := open(t, path).UpdateSettings(func(s *Settings) { s.Port = 50123 }); err != nil {
		t.Fatal(err)
	}
	if got := open(t, path).Settings().Port; got != 50123 {
		t.Fatalf("port = %d, want 50123", got)
	}
}

func TestDamagedSettingsFallBackToDefaults(t *testing.T) {
	path := t.TempDir()
	file := filepath.Join(path, "settings.json")
	if err := os.WriteFile(file, []byte(`{"port": 50`), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := open(t, path).Settings(); !reflect.DeepEqual(got, Settings{}) {
		t.Fatalf("settings = %+v, want defaults", got)
	}
	if _, err := os.Stat(file + ".broken"); err != nil {
		t.Fatalf("the damaged file was not kept: %v", err)
	}
}

func TestSecretIsStable(t *testing.T) {
	path := t.TempDir()
	first, err := open(t, path).Secret()
	if err != nil {
		t.Fatal(err)
	}
	again, err := open(t, path).Secret()
	if err != nil {
		t.Fatal(err)
	}
	if len(first) != secretSize || !bytes.Equal(first, again) {
		t.Fatal("the secret changed between starts")
	}
}
