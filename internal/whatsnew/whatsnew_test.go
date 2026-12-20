package whatsnew

import (
	"strings"
	"testing"

	"moneta/internal/i18n"

	"golang.org/x/mod/semver"
)

func TestNotesAreComplete(t *testing.T) {
	all, err := Since("")
	if err != nil || len(all) == 0 {
		t.Fatalf("no release notes (err %v)", err)
	}
	for _, r := range all {
		if !semver.IsValid(canonical(r.Version)) {
			t.Errorf("%q is not a version", r.Version)
		}
		for _, lang := range i18n.Languages {
			notes := r.Notes[lang]
			if len(notes) == 0 || len(notes) != len(r.Notes[i18n.Default]) {
				t.Errorf("%s: %s has %d notes, English has %d", r.Version, lang, len(notes), len(r.Notes[i18n.Default]))
			}
			for _, n := range notes {
				if strings.TrimSpace(n.Text) == "" {
					t.Errorf("%s: empty note in %s", r.Version, lang)
				}
			}
		}
	}
}

func TestSinceSkipsWhatWasSeen(t *testing.T) {
	for seen, want := range map[string]bool{"": true, "dev": true, "0.0.0": true, "0.0.1": false, "v0.0.1": false, "99.0.0": false} {
		got, err := Since(seen)
		if err != nil {
			t.Fatal(err)
		}
		found := false
		for _, r := range got {
			found = found || r.Version == "0.0.1"
		}
		if found != want {
			t.Errorf("Since(%q) contains 0.0.1: %v, want %v", seen, found, want)
		}
	}
}
