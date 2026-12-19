// Package transfers finds money that moved between own accounts (spec §7.2–§7.4, §7.12). Pure
// functions: no database. The service keeps transfers and decides when to look.
package transfers

import (
	"cmp"
	"slices"
	"strings"
	"time"

	"moneta/internal/rules"
)

// Window is how many days apart the two sides of a transfer may be booked.
const Window = 4

// Keywords say that a payment is a transfer (spec §10.5). They are folded: no marks over letters.
var Keywords = []string{
	"starp saviem kontiem", "krajrik", "top-up", "topup", "deposit", "transfer",
	"parskaitijums", "iemaksa", "papildin", "own account",
}

// Row is a payment as the matcher sees it.
type Row struct {
	ID      int64
	Account int64
	Day     string // "2026-03-05": when it was paid if the bank says so, else when it was booked
	Amount  int64  // cents; negative is money out
	Who     string
	What    string // the description
	// What it is now.
	Category    bool // it has a category
	Locked      bool // chosen by hand
	NotTransfer bool // people said it is no transfer
	Transfer    bool
	Target      int64 // of a transfer: the account on the other side; 0: one that is not in Moneta
	Partner     int64 // of a transfer: the payment on the other side; 0: none yet
	Mirror      bool  // Moneta added it: its account has no statements
}

// waiting is a transfer whose other side may still come, from account.
func (r Row) waiting(account int64) bool {
	return r.Transfer && !r.Mirror && r.Partner == 0 && r.Target == account
}

// free can be sorted by Moneta itself: nobody chose anything for it.
func (r Row) free() bool {
	return !r.Category && !r.Locked && !r.NotTransfer && !r.Transfer && !r.Mirror
}

// Account is an own account as the matcher sees it: its bank, and the names it is known by in
// statements, learned from transfers (spec §4.3).
type Account struct {
	ID    int64
	Bank  string
	Names []string
}

func days(a, b string) int {
	x, errA := time.Parse(time.DateOnly, a)
	y, errB := time.Parse(time.DateOnly, b)
	if errA != nil || errB != nil {
		return Window + 1
	}
	d := int(x.Sub(y).Hours() / 24)
	if d < 0 {
		return -d
	}
	return d
}

func same(a, b Row) bool {
	return rules.Fold(a.Who+" "+a.What) == rules.Fold(b.Who+" "+b.What)
}

// Sides returns the payments that can be the other side of leg, in target (0: in any other
// account), the nearest day first; of two on the same day, one with the same text first. When
// people choose (auto false), a payment that has a category may be it; Moneta itself takes only
// payments that nobody sorted, or transfers that wait for leg's account.
func Sides(leg Row, target int64, rows []Row, auto bool) []Row {
	var out []Row
	for _, r := range rows {
		switch {
		case r.ID == leg.ID, r.Account == leg.Account, r.Mirror,
			target != 0 && r.Account != target,
			r.Amount != -leg.Amount || r.Amount == 0,
			days(r.Day, leg.Day) > Window,
			r.Transfer && !r.waiting(leg.Account),
			auto && !r.free() && !r.waiting(leg.Account):
			continue
		}
		out = append(out, r)
	}
	slices.SortStableFunc(out, func(a, b Row) int {
		return cmp.Or(
			cmp.Compare(days(a.Day, leg.Day), days(b.Day, leg.Day)),
			-cmp.Compare(boolInt(same(a, leg)), boolInt(same(b, leg))),
			cmp.Compare(a.ID, b.ID),
		)
	})
	return out
}

func boolInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

// Pick returns the side that is clear: the only one, or the only one with the same text.
func Pick(leg Row, sides []Row) (Row, bool) {
	if len(sides) == 1 {
		return sides[0], true
	}
	var found []Row
	for _, s := range sides {
		if same(s, leg) {
			found = append(found, s)
		}
	}
	if len(found) == 1 {
		return found[0], true
	}
	return Row{}, false
}

// Looks tells whether two payments look like one transfer: a text says so, or names the account
// on the other side by its bank or a learned name.
func Looks(out, in Row, accounts []Account) bool {
	texts := []string{rules.Fold(out.Who + " " + out.What), rules.Fold(in.Who + " " + in.What)}
	for _, text := range texts {
		if slices.ContainsFunc(Keywords, func(k string) bool { return strings.Contains(text, k) }) {
			return true
		}
	}
	names := func(account int64) []string {
		i := slices.IndexFunc(accounts, func(a Account) bool { return a.ID == account })
		if i < 0 {
			return nil
		}
		return append([]string{accounts[i].Bank}, accounts[i].Names...)
	}
	mentions := func(text string, account int64) bool {
		return slices.ContainsFunc(names(account), func(name string) bool {
			name = rules.Fold(name)
			return name != "" && strings.Contains(text, name)
		})
	}
	return mentions(texts[0], in.Account) || mentions(texts[1], out.Account)
}

// Check is a payment that may be a transfer, and the payments that may be its other side.
type Check struct {
	Payment int64
	Sides   []int64
}

// Match looks for transfers among payments nobody sorted (spec §7.2). A pair is clear when each
// side is the only one the other can have and a text says it is a transfer: Moneta joins those.
// Every other money out that has sides is a check: people are asked. Asked is what people
// answered already: those are no checks.
func Match(rows []Row, accounts []Account, asked func(id int64) bool) (pairs [][2]int64, checks []Check) {
	used := map[int64]bool{}
	for _, out := range rows {
		if out.Amount >= 0 || !out.free() {
			continue
		}
		var sides []Row
		for _, s := range Sides(out, 0, rows, true) {
			if s.free() && !used[s.ID] {
				sides = append(sides, s)
			}
		}
		if len(sides) == 0 {
			continue
		}
		if len(sides) == 1 && Looks(out, sides[0], accounts) {
			in := sides[0]
			back := slices.DeleteFunc(Sides(in, 0, rows, true), func(r Row) bool { return !r.free() || used[r.ID] })
			if len(back) == 1 && back[0].ID == out.ID {
				pairs = append(pairs, [2]int64{out.ID, in.ID})
				used[out.ID], used[in.ID] = true, true
				continue
			}
		}
		if asked != nil && asked(out.ID) {
			continue
		}
		check := Check{Payment: out.ID}
		for _, s := range sides {
			check.Sides = append(check.Sides, s.ID)
		}
		checks = append(checks, check)
	}
	return pairs, checks
}

// Complete finds the real second side of transfers that wait for one (spec §7.2): the same
// amount the other way, in the account on the other side, within the window. Two transfers that
// wait for each other become one. Each payment gets at most one side.
func Complete(rows []Row) [][2]int64 {
	used := map[int64]bool{}
	var pairs [][2]int64
	for _, leg := range rows {
		if !leg.Transfer || leg.Mirror || leg.Partner != 0 || leg.Target == 0 || used[leg.ID] {
			continue
		}
		sides := slices.DeleteFunc(Sides(leg, leg.Target, rows, true), func(r Row) bool { return used[r.ID] })
		if side, ok := Pick(leg, sides); ok {
			pairs = append(pairs, [2]int64{leg.ID, side.ID})
			used[leg.ID], used[side.ID] = true, true
		}
	}
	return pairs
}

// Wallet is a cash account: whose it is (0: shared) and the day Moneta follows it from.
type Wallet struct {
	ID    int64
	Owner int64
	Since string
}

// WalletOf returns the wallet that cash taken out of an account of owner (0: shared) on day went
// to, when that is clear (spec §7.2): the owner's only wallet, or, when the owner has none, the
// only shared one. A wallet is followed only from its first day on.
func WalletOf(owner int64, day string, wallets []Wallet) (int64, bool) {
	if owner == 0 {
		return 0, false
	}
	pick := func(list []Wallet) (int64, bool) {
		if len(list) == 1 && list[0].Since <= day {
			return list[0].ID, true
		}
		return 0, false
	}
	var own, shared []Wallet
	for _, w := range wallets {
		switch w.Owner {
		case owner:
			own = append(own, w)
		case 0:
			shared = append(shared, w)
		}
	}
	if len(own) > 0 {
		return pick(own)
	}
	return pick(shared)
}

// Count is what people counted in a wallet at the end of a day.
type Count struct {
	ID      int64
	Account int64
	Day     string
	Amount  int64
}

// Entry is a payment of a wallet: its amount less its fee. Count is the count it is the row of.
type Entry struct {
	Account int64
	Day     string
	Amount  int64
	Count   int64
}

// Settle returns what the row of each count must be, by count id (spec §7.12): what was counted
// less the opening balance and everything else in the wallet until the end of that day, the rows
// of earlier counts included. Zero: the count needs no row.
func Settle(opening map[int64]int64, counts []Count, entries []Entry) map[int64]int64 {
	sorted := slices.Clone(counts)
	slices.SortFunc(sorted, func(a, b Count) int {
		return cmp.Or(cmp.Compare(a.Account, b.Account), strings.Compare(a.Day, b.Day))
	})
	out := make(map[int64]int64, len(counts))
	for _, c := range sorted {
		have := opening[c.Account]
		for _, e := range entries {
			if e.Account == c.Account && e.Day <= c.Day && e.Count == 0 {
				have += e.Amount
			}
		}
		for _, earlier := range sorted {
			if earlier.Account == c.Account && earlier.Day < c.Day {
				have += out[earlier.ID]
			}
		}
		out[c.ID] = c.Amount - have
	}
	return out
}

// Groups of accounts (spec §4.4).
const (
	GroupEveryday = "everyday"
	GroupSavings  = "savings"
	GroupDebt     = "debt"
)

// GroupOf returns the group of an account type; "" for an account that is not in Moneta.
func GroupOf(accountType string) string {
	switch accountType {
	case "savings", "investment":
		return GroupSavings
	case "loan":
		return GroupDebt
	case "":
		return ""
	default:
		return GroupEveryday
	}
}

// What a transfer means for the savings (spec §7.4).
const (
	KindPlain   = "plain"   // between everyday accounts
	KindIn      = "in"      // paid in to savings
	KindOut     = "out"     // taken out of savings
	KindBetween = "between" // from one pot to another: a reallocation
)

// KindOf says what a transfer between accounts of two groups means for the savings.
func KindOf(from, to string) string {
	switch {
	case from == GroupSavings && to == GroupSavings:
		return KindBetween
	case from == GroupSavings:
		return KindOut
	case to == GroupSavings:
		return KindIn
	default:
		return KindPlain
	}
}

// Move is a transfer that was taken out of or paid in to savings.
type Move struct {
	ID     int64
	Day    string
	Amount int64 // positive
}

// ChainDays is how many days the second transfer of one move of savings may come after the first.
const ChainDays = 7

// Chains finds moves of savings through another account (spec §7.4): a taken out and, at most
// seven days later, a paid in of the same amount, 1% more or less. Each transfer is in at most
// one chain, the nearest first. Answered are pairs that people said are two moves.
func Chains(outs, ins []Move, answered func(out, in int64) bool) [][2]int64 {
	type pair struct {
		out, in Move
		gap     int
	}
	var all []pair
	for _, o := range outs {
		for _, i := range ins {
			gap := days(i.Day, o.Day)
			if i.Day < o.Day || gap > ChainDays || abs(i.Amount-o.Amount)*100 > o.Amount {
				continue
			}
			if answered != nil && answered(o.ID, i.ID) {
				continue
			}
			all = append(all, pair{o, i, gap})
		}
	}
	slices.SortStableFunc(all, func(a, b pair) int {
		return cmp.Or(cmp.Compare(a.gap, b.gap), cmp.Compare(abs(a.in.Amount-a.out.Amount), abs(b.in.Amount-b.out.Amount)),
			cmp.Compare(a.out.ID, b.out.ID), cmp.Compare(a.in.ID, b.in.ID))
	})
	used := map[int64]bool{}
	var out [][2]int64
	for _, p := range all {
		if used[p.out.ID] || used[p.in.ID] {
			continue
		}
		used[p.out.ID], used[p.in.ID] = true, true
		out = append(out, [2]int64{p.out.ID, p.in.ID})
	}
	slices.SortFunc(out, func(a, b [2]int64) int { return cmp.Compare(a[0], b[0]) })
	return out
}

func abs(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}
