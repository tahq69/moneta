package service

import (
	"testing"

	"moneta/internal/store/db"
)

func TestNewsIsOnlyForReleases(t *testing.T) {
	for version, want := range map[string]bool{
		"0.0.1": true, "dev": false, "b2a47d1": false, "0.0.1-dirty": false, "0.0.1-3-gabc1234": false,
	} {
		news, err := NewComputer(nil, nil, nil, nil, version).News(db.User{LastSeenVersion: "0.0.0"})
		if err != nil {
			t.Fatal(err)
		}
		if got := news.Unseen > 0; got != want {
			t.Errorf("%s: something new = %v, want %v", version, got, want)
		}
	}
}
