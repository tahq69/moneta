// Package whatsnew holds the release notes as data inside the app (spec §9.4), one file
// per version in every language, so they can be shown offline.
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

// Release is one version's notes: short plain sentences, by language.
type Release struct {
	Version string
	Notes   map[string][]string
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
		r := Release{Version: version}
		if err := json.Unmarshal(data, &r.Notes); err != nil {
			return nil, fmt.Errorf("reading %s: %w", name, err)
		}
		out = append(out, r)
	}
	slices.SortFunc(out, func(a, b Release) int {
		return semver.Compare(canonical(b.Version), canonical(a.Version))
	})
	return out, nil
}

func canonical(version string) string { return "v" + strings.TrimPrefix(version, "v") }
