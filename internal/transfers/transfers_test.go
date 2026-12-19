package transfers

import (
	"reflect"
	"testing"
)

// Invented accounts: 1 Swedbank checking, 2 Revolut card, 3 Swedbank savings.
var accounts = []Account{
	{ID: 1, Bank: "Swedbank"},
	{ID: 2, Bank: "Revolut", Names: []string{"Revolut**1234*"}},
	{ID: 3, Bank: "Swedbank"},
}

func row(id, account int64, day string, amount int64, who string) Row {
	return Row{ID: id, Account: account, Day: "2026-03-" + day, Amount: amount, Who: who}
}

func ids(rows []Row) []int64 {
	var out []int64
	for _, r := range rows {
		out = append(out, r.ID)
	}
	return out
}

func TestSides(t *testing.T) {
	leg := row(1, 1, "10", -5000, "Top-up")
	sorted := row(5, 2, "10", 5000, "Shop refund")
	sorted.Category = true
	twoSided := row(6, 2, "10", 5000, "")
	twoSided.Transfer, twoSided.Target, twoSided.Partner = true, 3, 9
	waiting := row(7, 2, "11", 5000, "")
	waiting.Transfer, waiting.Target = true, 1
	waitingElsewhere := row(8, 2, "11", 5000, "")
	waitingElsewhere.Transfer, waitingElsewhere.Target = true, 3
	mirror := row(10, 3, "10", 5000, "")
	mirror.Mirror = true
	rows := []Row{
		leg,
		row(2, 2, "13", 5000, "Other"),   // three days later
		row(3, 2, "11", 5000, "Top-up"),  // a day later, the same text
		row(4, 2, "11", 5000, "Someone"), // a day later
		sorted, twoSided, waiting, waitingElsewhere, mirror,
		row(11, 1, "10", 5000, "Same account"),
		row(12, 2, "15", 5000, "Too late"),
		row(13, 2, "10", 4999, "Other amount"),
		row(14, 2, "10", -5000, "Same direction"),
	}
	tests := []struct {
		name   string
		target int64
		auto   bool
		want   []int64
	}{
		{"people may choose a payment with a category", 0, false, []int64{5, 3, 4, 7, 2}},
		{"Moneta takes only free ones and those that wait for it", 0, true, []int64{3, 4, 7, 2}},
		{"in one account", 3, false, nil},
		{"in the other account", 2, true, []int64{3, 4, 7, 2}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := ids(Sides(leg, tt.target, rows, tt.auto)); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("Sides = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestPick(t *testing.T) {
	leg := row(1, 1, "10", -5000, "Top-up")
	a, b, c := row(2, 2, "10", 5000, "Top-up"), row(3, 2, "11", 5000, "Other"), row(4, 2, "11", 5000, "top-up ")
	tests := []struct {
		name  string
		sides []Row
		want  int64
		ok    bool
	}{
		{"none", nil, 0, false},
		{"the only one", []Row{b}, 3, true},
		{"the only one with the same text", []Row{a, b}, 2, true},
		{"two with the same text", []Row{a, b, c}, 0, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := Pick(leg, tt.sides)
			if ok != tt.ok || got.ID != tt.want {
				t.Errorf("Pick = %d %v, want %d %v", got.ID, ok, tt.want, tt.ok)
			}
		})
	}
}

func TestLooks(t *testing.T) {
	tests := []struct {
		name    string
		out, in Row
		want    bool
	}{
		{"a keyword without marks", row(1, 1, "10", -100, "Pārskaitījums"), row(2, 2, "10", 100, ""), true},
		{"a keyword on the side that came in", row(1, 1, "10", -100, "Anna"), row(2, 2, "10", 100, "Top-Up by card"), true},
		{"the bank of the other account", row(1, 1, "10", -100, "REVOLUT LTD"), row(2, 2, "10", 100, "Anna"), true},
		{"a learned name", row(1, 1, "10", -100, "revolut**1234*"), row(2, 2, "10", 100, ""), true},
		{"the side that came in names the bank it came from", row(1, 2, "10", -100, "Anna"), row(2, 1, "10", 100, "from revolut"), true},
		{"nothing", row(1, 1, "10", -100, "Corner Shop"), row(2, 2, "10", 100, "Friend"), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Looks(tt.out, tt.in, accounts); got != tt.want {
				t.Errorf("Looks = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestMatch(t *testing.T) {
	sorted := row(30, 1, "20", -700, "Top-up")
	sorted.Category = true
	no := row(40, 1, "22", -800, "Friend")
	rows := []Row{
		// Clear: one side each, and the text says so.
		row(1, 1, "05", -5000, "Top-up"), row(2, 2, "06", 5000, "From Anna"),
		// One side, but nothing says it is a transfer: asked.
		row(10, 1, "10", -2000, "Friend"), row(11, 2, "10", 2000, "Someone"),
		// Two sides: asked, even with a keyword.
		row(20, 1, "15", -3000, "Transfer"), row(21, 2, "15", 3000, ""), row(22, 3, "16", 3000, ""),
		// Sorted already: left alone.
		sorted, row(31, 2, "20", 700, ""),
		// People said no.
		no, row(41, 2, "22", 800, ""),
		// Money in alone.
		row(50, 2, "25", 900, "Top-up"),
	}
	pairs, checks := Match(rows, accounts, func(id int64) bool { return id == 40 })
	if want := [][2]int64{{1, 2}}; !reflect.DeepEqual(pairs, want) {
		t.Errorf("pairs = %v, want %v", pairs, want)
	}
	want := []Check{{Payment: 10, Sides: []int64{11}}, {Payment: 20, Sides: []int64{21, 22}}}
	if !reflect.DeepEqual(checks, want) {
		t.Errorf("checks = %v, want %v", checks, want)
	}
}

func TestMatchOneSideForTwo(t *testing.T) {
	// Two payments out could both be the one that came in: none of them is clear.
	rows := []Row{row(1, 1, "05", -5000, "Top-up"), row(2, 3, "05", -5000, "Top-up"), row(3, 2, "05", 5000, "Top-up")}
	pairs, checks := Match(rows, accounts, nil)
	if len(pairs) != 0 || len(checks) != 2 {
		t.Errorf("pairs = %v, checks = %v; want none and two", pairs, checks)
	}
}

func TestComplete(t *testing.T) {
	waiting := func(id, account int64, day string, amount, target int64) Row {
		r := row(id, account, day, amount, "Top-up")
		r.Transfer, r.Target = true, target
		return r
	}
	outside := waiting(5, 1, "05", -100, 0)
	rows := []Row{
		// Waits for account 2, which has one payment like it.
		waiting(1, 1, "05", -5000, 2), row(2, 2, "07", 5000, "Card top-up"),
		// Two that wait for each other.
		waiting(3, 1, "10", -2000, 3), waiting(4, 3, "10", 2000, 1),
		// Not in Moneta: never completed.
		outside, row(6, 2, "05", 100, ""),
		// Two possible sides with other texts: not clear.
		waiting(7, 1, "20", -300, 2), row(8, 2, "20", 300, "A"), row(9, 2, "21", 300, "B"),
	}
	want := [][2]int64{{1, 2}, {3, 4}}
	if got := Complete(rows); !reflect.DeepEqual(got, want) {
		t.Errorf("Complete = %v, want %v", got, want)
	}
}

func TestWalletOf(t *testing.T) {
	anna, janis := int64(1), int64(2)
	tests := []struct {
		name    string
		owner   int64
		wallets []Wallet
		want    int64
		ok      bool
	}{
		{"the owner's only wallet", anna, []Wallet{{10, anna, "2026-01-01"}, {11, janis, "2026-01-01"}}, 10, true},
		{"the owner has two", anna, []Wallet{{10, anna, "2026-01-01"}, {11, anna, "2026-01-01"}}, 0, false},
		{"none of the owner, one shared", anna, []Wallet{{12, 0, "2026-01-01"}, {11, janis, "2026-01-01"}}, 12, true},
		{"none of the owner, two shared", anna, []Wallet{{12, 0, "2026-01-01"}, {13, 0, "2026-01-01"}}, 0, false},
		{"the owner's wallet starts later", anna, []Wallet{{10, anna, "2026-04-01"}, {12, 0, "2026-01-01"}}, 0, false},
		{"from a shared account", 0, []Wallet{{12, 0, "2026-01-01"}}, 0, false},
		{"no wallets", anna, nil, 0, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := WalletOf(tt.owner, "2026-03-10", tt.wallets)
			if got != tt.want || ok != tt.ok {
				t.Errorf("WalletOf = %d %v, want %d %v", got, ok, tt.want, tt.ok)
			}
		})
	}
}

func TestSettle(t *testing.T) {
	opening := map[int64]int64{1: 10000, 2: 0}
	tests := []struct {
		name    string
		counts  []Count
		entries []Entry
		want    map[int64]int64
	}{
		{
			name:    "less than expected",
			counts:  []Count{{ID: 1, Account: 1, Day: "2026-03-10", Amount: 7000}},
			entries: []Entry{{Account: 1, Day: "2026-03-05", Amount: -2000}},
			want:    map[int64]int64{1: -1000},
		},
		{
			name:   "a payment of the same day counts as one from before; later ones and other wallets do not",
			counts: []Count{{ID: 1, Account: 1, Day: "2026-03-10", Amount: 7000}},
			entries: []Entry{
				{Account: 1, Day: "2026-03-10", Amount: -3000},
				{Account: 1, Day: "2026-03-11", Amount: -500},
				{Account: 2, Day: "2026-03-01", Amount: -500},
			},
			want: map[int64]int64{1: 0},
		},
		{
			name:    "more than expected",
			counts:  []Count{{ID: 1, Account: 2, Day: "2026-03-10", Amount: 2500}},
			entries: []Entry{{Account: 2, Day: "2026-03-02", Amount: 2000}},
			want:    map[int64]int64{1: 500},
		},
		{
			name: "the row of an earlier count is part of what a later one expects; its own row is not",
			counts: []Count{
				{ID: 2, Account: 1, Day: "2026-03-20", Amount: 6000},
				{ID: 1, Account: 1, Day: "2026-03-10", Amount: 8000},
			},
			entries: []Entry{
				{Account: 1, Day: "2026-03-15", Amount: -1000},
				{Account: 1, Day: "2026-03-10", Amount: -2000, Count: 1},
				{Account: 1, Day: "2026-03-20", Amount: -1000, Count: 2},
			},
			want: map[int64]int64{1: -2000, 2: -1000},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := Settle(opening, tt.counts, tt.entries); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("Settle = %v, want %v", got, tt.want)
			}
		})
	}
}

func TestKindOf(t *testing.T) {
	tests := []struct{ from, to, want string }{
		{GroupOf("checking"), GroupOf("cash"), KindPlain},
		{GroupOf("checking"), GroupOf("savings"), KindIn},
		{GroupOf(""), GroupOf("investment"), KindIn},
		{GroupOf("savings"), GroupOf("card"), KindOut},
		{GroupOf("savings"), GroupOf(""), KindOut},
		{GroupOf("investment"), GroupOf("savings"), KindBetween},
	}
	for _, tt := range tests {
		if got := KindOf(tt.from, tt.to); got != tt.want {
			t.Errorf("KindOf(%q, %q) = %q, want %q", tt.from, tt.to, got, tt.want)
		}
	}
}

func TestChains(t *testing.T) {
	move := func(id int64, day string, amount int64) Move {
		return Move{ID: id, Day: "2026-03-" + day, Amount: amount}
	}
	outs := []Move{move(1, "10", 40000), move(2, "01", 10000), move(3, "20", 5000)}
	ins := []Move{
		move(11, "12", 40300), // two days later, 0.75% more
		move(12, "11", 40000), // a day later, the same: nearer
		move(13, "09", 10000), // eight days later
		move(14, "19", 5000),  // before the money was taken out
		move(15, "22", 5100),  // 2% more
	}
	if got, want := Chains(outs, ins, nil), [][2]int64{{1, 12}}; !reflect.DeepEqual(got, want) {
		t.Errorf("Chains = %v, want %v", got, want)
	}
	answered := func(out, in int64) bool { return out == 1 && in == 12 }
	if got, want := Chains(outs, ins, answered), [][2]int64{{1, 11}}; !reflect.DeepEqual(got, want) {
		t.Errorf("Chains after an answer = %v, want %v", got, want)
	}
}
