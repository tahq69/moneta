// Package packs holds what comes with Moneta as data: the categories a household starts with,
// the ready-made statement formats, and the rule packs later (spec §7.1, §8.1, §10.4). An update
// of the app may bring newer versions.
package packs

import (
	"embed"
	"encoding/json"
	"fmt"
	"path"
	"strings"
	"sync"

	"moneta/internal/importer"
)

//go:embed formats/*.json categories.json
var files embed.FS

// Category is a category a household starts with. Key names it for the rule packs; a child
// has the colour of its parent, so only a top one has Color.
type Category struct {
	Key    string            `json:"key"`
	Names  map[string]string `json:"names"`
	Icon   string            `json:"icon"`
	Color  int64             `json:"color"`
	Tax    string            `json:"tax"`
	Inside []Category        `json:"inside"`
}

// Categories returns the categories a household starts with, by kind ("spending", "income").
var Categories = sync.OnceValue(func() map[string][]Category {
	data, err := files.ReadFile("categories.json")
	if err != nil {
		panic(err) // embedded at build time, covered by tests
	}
	var out map[string][]Category
	if err := json.Unmarshal(data, &out); err != nil {
		panic(fmt.Errorf("categories.json: %w", err))
	}
	return out
})

// Format is a ready-made statement format. Key is the name of its file; Version goes up
// whenever the file changes, so households get the change (or are offered it, when they
// changed their copy).
type Format struct {
	Key      string            `json:"-"`
	Version  int64             `json:"version"`
	Name     string            `json:"name"`
	Bank     string            `json:"bank"`
	Headers  []string          `json:"headers"`
	Settings importer.Settings `json:"settings"`
}

// Formats returns the ready-made statement formats.
var Formats = sync.OnceValue(func() []Format {
	entries, err := files.ReadDir("formats")
	if err != nil {
		panic(err) // embedded at build time, covered by tests
	}
	var out []Format
	for _, entry := range entries {
		data, err := files.ReadFile(path.Join("formats", entry.Name()))
		if err != nil {
			panic(err)
		}
		var f Format
		if err := json.Unmarshal(data, &f); err != nil {
			panic(fmt.Errorf("formats/%s: %w", entry.Name(), err))
		}
		f.Key = strings.TrimSuffix(entry.Name(), ".json")
		out = append(out, f)
	}
	return out
})

// FormatByKey returns the ready-made format with this key.
func FormatByKey(key string) (Format, bool) {
	for _, f := range Formats() {
		if f.Key == key {
			return f, true
		}
	}
	return Format{}, false
}
