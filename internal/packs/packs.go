// Package packs holds what comes with Moneta as data: the categories a household starts with,
// the ready-made statement formats and the ready-made rules (spec §7.1, §8.1, §10.4, §10.5). An
// update of the app may bring newer versions.
package packs

import (
	"cmp"
	"embed"
	"encoding/json"
	"fmt"
	"path"
	"slices"
	"strings"
	"sync"

	"moneta/internal/importer"
	"moneta/internal/rules"
)

//go:embed formats/*.json rules/*.json categories.json
var files embed.FS

// RulePack is a pack of ready-made rules. ID is the name of its file. A rule is never renamed:
// its key is how a household remembers that it had it, or deleted it. New rules of a pack are
// offered to the households that have it.
type RulePack struct {
	ID    string            `json:"-"`
	Names map[string]string `json:"names"`
	// Only useful with this bank; empty: for everybody in the country.
	Bank  string     `json:"bank"`
	Rules []PackRule `json:"rules"`
}

// PackRule is a ready-made rule. Category is the key of a ready-made category; a rule without
// one makes transfers or payments of debts. Transfer is then "outside", an own account that is not
// in Moneta (the only kind a pack can name). Debt is what is in the payments ("principal",
// "interest" or "both") of the debt whose contract number stands in them: a pack knows no debts
// of the household.
type PackRule struct {
	Key        string            `json:"key"`
	Category   string            `json:"category,omitempty"`
	Transfer   string            `json:"transfer,omitempty"`
	Debt       string            `json:"debt,omitempty"`
	Conditions []rules.Condition `json:"conditions"`
}

// TransferOutside is the only account a ready-made rule can send money to.
const TransferOutside = "outside"

// SeedKey is how a household remembers a ready-made rule: "latvia/groceries".
func (p RulePack) SeedKey(r PackRule) string { return p.ID + "/" + r.Key }

// Name is the name of the pack in a language, or in English.
func (p RulePack) Name(language string) string { return cmp.Or(p.Names[language], p.Names["en"]) }

// RulePacks returns the ready-made rules: those of banks first.
var RulePacks = sync.OnceValue(func() []RulePack {
	entries, err := files.ReadDir("rules")
	if err != nil {
		panic(err) // embedded at build time, covered by tests
	}
	var out []RulePack
	for _, entry := range entries {
		data, err := files.ReadFile(path.Join("rules", entry.Name()))
		if err != nil {
			panic(err)
		}
		var p RulePack
		if err := json.Unmarshal(data, &p); err != nil {
			panic(fmt.Errorf("rules/%s: %w", entry.Name(), err))
		}
		p.ID = strings.TrimSuffix(entry.Name(), ".json")
		out = append(out, p)
	}
	general := func(p RulePack) int {
		if p.Bank == "" {
			return 1
		}
		return 0
	}
	slices.SortStableFunc(out, func(a, b RulePack) int { return cmp.Compare(general(a), general(b)) })
	return out
})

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
