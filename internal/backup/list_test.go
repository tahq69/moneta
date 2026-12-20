package backup

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func TestParseName(t *testing.T) {
	tests := []struct {
		name   string
		ok     bool
		reason Reason
	}{
		{"moneta-20261130-061200-auto.db", true, ReasonAuto},
		{"moneta-20261130-061200-manual-2.db", true, ReasonManual},
		{"moneta-20261130-061200-pre-update.db", true, ReasonPreUpdate},
		{"moneta-20261130-061200-pre-restore.db", true, ReasonPreRestore},
		{"moneta-20261130-061200-auto.db.tmp", false, ""}, // not finished
		{"moneta-20261330-061200-auto.db", false, ""},     // there is no 13th month
		{"moneta-20261130-061200-other.db", false, ""},
		{"moneta.db", false, ""},
		{"..\\moneta-20261130-061200-auto.db", false, ""},
		{"x/moneta-20261130-061200-auto.db", false, ""},
	}
	for _, tt := range tests {
		got, ok := ParseName(tt.name)
		if ok != tt.ok || got.Reason != tt.reason {
			t.Errorf("ParseName(%q) = %v, %v; want %v, %v", tt.name, got.Reason, ok, tt.reason, tt.ok)
		}
	}
}

func TestListIsNewestFirstAndLeavesOtherFilesAlone(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{
		"moneta-20261101-080000-auto.db", "moneta-20261130-061200-manual.db", "moneta-20261120-090000-pre-update.db",
		"notes.txt", "moneta-20261130-061200-auto.db.tmp",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "moneta-20261201-000000-auto.db"), 0o700); err != nil { // a folder is no backup
		t.Fatal(err)
	}
	got, err := List(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, b := range got {
		names = append(names, b.Name)
		if b.Bytes != 1 {
			t.Errorf("%s: %d bytes", b.Name, b.Bytes)
		}
	}
	want := []string{"moneta-20261130-061200-manual.db", "moneta-20261120-090000-pre-update.db", "moneta-20261101-080000-auto.db"}
	if !slices.Equal(names, want) {
		t.Errorf("List = %v, want %v", names, want)
	}
	if _, err := List(filepath.Join(dir, "gone")); !errors.Is(err, fs.ErrNotExist) {
		t.Errorf("a folder that is not there: %v", err)
	}
}

func at(s string) time.Time {
	t, err := time.Parse("2006-01-02 15:04", s)
	if err != nil {
		panic(err)
	}
	return t
}

func TestExpired(t *testing.T) {
	now := at("2026-12-20 12:00")
	b := func(when string, reason Reason) Info {
		return Info{Name: when + string(reason), At: at(when), Reason: reason}
	}

	tests := []struct {
		name string
		all  []Info
		want []string // what rotation removes
	}{
		{"nothing", nil, nil},
		{
			"one a day: only the newest of a day stays",
			[]Info{b("2026-12-20 06:00", ReasonAuto), b("2026-12-20 09:00", ReasonAuto), b("2026-12-19 06:00", ReasonAuto)},
			[]string{"2026-12-20 06:00auto"},
		},
		{
			"the last 14 days stay",
			[]Info{b("2026-12-07 06:00", ReasonAuto), b("2026-12-06 06:00", ReasonAuto)},
			nil,
		},
		{
			"older than 14 days: one for each week",
			[]Info{b("2026-11-30 06:00", ReasonAuto), b("2026-11-29 06:00", ReasonAuto), b("2026-11-17 06:00", ReasonAuto)},
			nil, // 11-30 is a Monday; 11-29 and 11-17 are in two earlier weeks
		},
		{
			"two in one old week: the older goes",
			[]Info{b("2026-11-25 06:00", ReasonAuto), b("2026-11-24 06:00", ReasonAuto)},
			[]string{"2026-11-24 06:00auto"},
		},
		{
			"older than 10 weeks: gone",
			[]Info{b("2026-09-01 06:00", ReasonAuto)},
			[]string{"2026-09-01 06:00auto"},
		},
		{
			"manual ones stay for ever",
			[]Info{b("2025-01-01 06:00", ReasonManual), b("2026-12-20 06:00", ReasonManual), b("2026-12-20 07:00", ReasonManual)},
			nil,
		},
		{
			"before an update or a restore: 90 days",
			[]Info{b("2026-10-01 06:00", ReasonPreUpdate), b("2026-09-01 06:00", ReasonPreUpdate), b("2026-10-15 06:00", ReasonPreRestore), b("2026-06-01 06:00", ReasonPreRestore)},
			[]string{"2026-09-01 06:00pre-update", "2026-06-01 06:00pre-restore"},
		},
		{
			"the other kinds do not take the place of an automatic one",
			[]Info{b("2026-12-20 06:00", ReasonManual), b("2026-12-20 07:00", ReasonPreUpdate), b("2026-12-20 05:00", ReasonAuto)},
			nil,
		},
	}
	for _, tt := range tests {
		var got []string
		for _, e := range Expired(tt.all, now) {
			got = append(got, e.Name)
		}
		slices.Sort(got)
		want := slices.Clone(tt.want)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Errorf("%s: removes %v, want %v", tt.name, got, want)
		}
	}
}
