package store

import (
	"encoding/json"
	"testing"
	"testing/fstest"

	"moneta/internal/rules"
)

// schemaAt is the released schema up to and with one migration.
func schemaAt(t *testing.T, last string) fstest.MapFS {
	t.Helper()
	out := released(t, nil)
	for name := range out {
		if name > last {
			delete(out, name)
		}
	}
	return out
}

// 00002: the ready-made rule for repairs looks for "depo-veikals". A rule people changed stays.
func TestRepairsRuleStopsFindingDeposits(t *testing.T) {
	words := func(list ...string) string {
		t.Helper()
		// As the service stores conditions.
		data, err := json.Marshal([]rules.Condition{{Kind: rules.KindText, Place: rules.PlaceAny, Fit: rules.FitContains, Words: list}})
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	untouched := words("depo", "optimera", "ksenukai", "būvmateriāl", "k-rauta", "ligo-")
	replaced := words("depo-veikals", "optimera", "ksenukai", "būvmateriāl", "k-rauta", "ligo-")
	changed := words("depo", "optimera")

	file, backups := paths(t)
	s := openWith(t, file, backups, schemaAt(t, "00001_schema.sql"))
	rows := []struct {
		household int
		key       any
		before    string
		after     string
	}{
		{1, "latvia/repairs", untouched, replaced},
		{2, "latvia/repairs", changed, changed},
		{3, nil, untouched, untouched}, // written by a person
	}
	for _, r := range rows {
		if _, err := s.sql.ExecContext(t.Context(), "INSERT INTO households (id, name, language) VALUES (?, 'Test home', 'lv')", r.household); err != nil {
			t.Fatal(err)
		}
		pack := r.key
		if pack != nil {
			pack = "latvia"
		}
		if _, err := s.sql.ExecContext(t.Context(),
			"INSERT INTO rules (household_id, position, conditions, action, pack, seed_key) VALUES (?, 0, ?, 'tags', ?, ?)",
			r.household, r.before, pack, r.key); err != nil {
			t.Fatal(err)
		}
	}
	closeStore(t, s)

	s = openWith(t, file, backups, released(t, nil))
	defer closeStore(t, s)
	for _, r := range rows {
		var got string
		if err := s.sql.QueryRowContext(t.Context(), "SELECT conditions FROM rules WHERE household_id = ?", r.household).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != r.after {
			t.Errorf("household %d: conditions = %s, want %s", r.household, got, r.after)
		}
	}
}
