// Package whatsnew holds the release notes as data inside the app (spec §9.4), one file
// per version in every language, so they can be shown offline.
//
// A file notes/<version>.json looks like
//
//	{"date": "2026-12-20", "notes": {"en": ["Plain sentence", {"text": "With a link", "to": "/debts"}], "lv": [...], "ru": [...]}}
//
// "to" is a page of the app where people can see what the note is about.
package whatsnew

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"slices"
	"strings"

	"golang.org/x/mod/semver"
)

//go:embed notes/*.json
var files embed.FS

// Note is one sentence of a release, optionally with the page it is about.
type Note struct {
	Text string `json:"text"`
	To   string `json:"to,omitempty"`
}

// UnmarshalJSON reads a plain sentence or an object.
func (n *Note) UnmarshalJSON(data []byte) error {
	var text string
	if json.Unmarshal(data, &text) == nil {
		*n = Note{Text: text}
		return nil
	}
	type plain Note
	return json.Unmarshal(data, (*plain)(n))
}

// Release is one version's notes, by language.
type Release struct {
	Version string
	// Date is the day it came out, "2026-12-20".
	Date  string
	Notes map[string][]Note
}

// Since returns the releases newer than lastSeen, newest first. An unknown version
// (a developer build, or "" for none) gives all of them.
func Since(lastSeen string) ([]Release, error) {
	names, err := fs.Glob(files, "notes/*.json")
	if err != nil {
		return nil, fmt.Errorf("listing release notes: %w", err)
	}
	var out []Release
	for _, name := range names {
		version := strings.TrimSuffix(strings.TrimPrefix(name, "notes/"), ".json")
		if semver.Compare(canonical(version), canonical(lastSeen)) <= 0 {
			continue
		}
		data, err := files.ReadFile(name)
		if err != nil {
			return nil, fmt.Errorf("reading release notes: %w", err)
		}
		var file struct {
			Date  string            `json:"date"`
			Notes map[string][]Note `json:"notes"`
		}
		if err := json.Unmarshal(data, &file); err != nil {
			return nil, fmt.Errorf("reading %s: %w", name, err)
		}
		out = append(out, Release{Version: version, Date: file.Date, Notes: file.Notes})
	}
	slices.SortFunc(out, func(a, b Release) int {
		return semver.Compare(canonical(b.Version), canonical(a.Version))
	})
	return out, nil
}

func canonical(version string) string { return "v" + strings.TrimPrefix(version, "v") }
