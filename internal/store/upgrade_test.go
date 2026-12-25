package store

import (
	"context"
	"database/sql"
	"os"
	"slices"
	"strings"
	"testing"
)

// rowsOf reads the given columns of a table as texts, one per row, in a fixed order.
func rowsOf(ctx context.Context, t *testing.T, conn *sql.DB, table string, columns []string) []string {
	t.Helper()
	quoted := make([]string, len(columns))
	for i, c := range columns {
		quoted[i] = "quote(" + c + ")"
	}
	return texts(ctx, t, conn, "SELECT "+strings.Join(quoted, " || '|' || ")+" FROM "+table+" ORDER BY 1")
}

func texts(ctx context.Context, t *testing.T, conn *sql.DB, query string, args ...any) []string {
	t.Helper()
	rows, err := conn.QueryContext(ctx, query, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	var out []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatal(err)
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return out
}

// testdata/db/v0.1.0.sql holds an invented household as version 0.1.0 stored it. An update
// keeps every row and column of it; only what a migration changes on purpose differs.
func TestUpdateFrom010KeepsEverything(t *testing.T) {
	seed, err := os.ReadFile("../../testdata/db/v0.1.0.sql")
	if err != nil {
		t.Fatal(err)
	}
	file, backups := paths(t)
	old := openWith(t, file, backups, schemaAt(t, "00001_schema.sql"))
	if _, err := old.sql.ExecContext(t.Context(), string(seed)); err != nil {
		t.Fatal(err)
	}

	columns, before := map[string][]string{}, map[string][]string{}
	for _, table := range texts(t.Context(), t, old.sql, "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT IN ('goose_db_version', 'sqlite_sequence')") {
		columns[table] = texts(t.Context(), t, old.sql, "SELECT name FROM pragma_table_info(?)", table)
		before[table] = rowsOf(t.Context(), t, old.sql, table, columns[table])
	}
	closeStore(t, old)
	for _, table := range []string{"households", "accounts", "transactions", "rules", "debts", "series", "tags"} {
		if len(before[table]) == 0 {
			t.Fatalf("the old database has no %s to keep", table)
		}
	}

	s, err := Open(t.Context(), file, backups)
	if err != nil {
		t.Fatal(err)
	}
	defer closeStore(t, s)
	changed := 0
	for table, want := range before {
		for i, row := range want {
			// 00002 (0.1.1): the ready-made rule for repairs.
			if table == "rules" && strings.Contains(row, "'latvia/repairs'") {
				want[i] = strings.Replace(row, `["depo",`, `["depo-veikals",`, 1)
				changed++
			}
		}
		slices.Sort(want)
		got := rowsOf(t.Context(), t, s.sql, table, columns[table])
		slices.Sort(got)
		if !slices.Equal(got, want) {
			t.Errorf("%s changed:\n got %v\nwant %v", table, got, want)
		}
	}
	if changed != 1 {
		t.Errorf("repairs rules in the old database: %d, want 1", changed)
	}
	// 00002: categories keep the order they had, so nothing moves by itself.
	if got := texts(t.Context(), t, s.sql, "SELECT id || '' FROM categories WHERE position <> id"); len(got) != 0 {
		t.Errorf("categories out of the old order: %v", got)
	}
}
