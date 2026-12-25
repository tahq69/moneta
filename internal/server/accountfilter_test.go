package server

import (
	"fmt"
	"testing"
)

func TestFilterSeveralAccounts(t *testing.T) {
	f := newFamily(t)
	c := f.c
	f.importInto(t, "revolut.csv", f.card)
	query := func(accounts ...int64) string {
		q := "?month=2026-11"
		for _, id := range accounts {
			q += fmt.Sprintf("&account=%d", id)
		}
		return q
	}
	amounts := func(page flowPage) map[int64]int {
		out := map[int64]int{}
		for _, x := range page.Transactions {
			out[x.Amount]++
		}
		return out
	}
	all := c.flows(query())
	checking, card, wallet := c.flows(query(f.checking)), c.flows(query(f.card)), c.flows(query(f.wallet))

	// Both sides of the top-up of the card are ticked: one line, the side the money left. The
	// withdrawal went to the wallet, which is not ticked.
	both := c.flows(query(f.checking, f.card))
	if got := amounts(both); got[-200_00] != 1 || got[200_00] != 0 || got[-40_00] != 1 {
		t.Fatalf("checking and card %+v", both.Transactions)
	}
	if want := checking.Sum + card.Sum; both.Sum != want {
		t.Fatalf("sum of checking and card %d, want %d", both.Sum, want)
	}
	// Only one side ticked: it shows what the transfer did there, also a line that Moneta added.
	apart := c.flows(query(f.card, f.wallet))
	if got := amounts(apart); got[200_00] != 1 || got[40_00] != 1 {
		t.Fatalf("card and wallet %+v", apart.Transactions)
	}
	if want := card.Sum + wallet.Sum; apart.Sum != want {
		t.Fatalf("sum of card and wallet %d, want %d", apart.Sum, want)
	}
	// The side Moneta added is not repeated when its other side is ticked too.
	cash := c.flows(query(f.checking, f.wallet))
	if got := amounts(cash); got[-40_00] != 1 || got[40_00] != 0 {
		t.Fatalf("checking and wallet %+v", cash.Transactions)
	}
	if got := c.flows(query(f.checking, f.card, f.wallet, f.savings)); got.Count != all.Count {
		t.Fatalf("every account %d, all %d", got.Count, all.Count)
	}

	other := f.app.otherHousehold()
	for _, q := range []string{query(f.checking), query(f.checking, f.card)} {
		if got := other.flows(q); got.Count != 0 {
			t.Fatalf("another household sees %+v", got.Transactions)
		}
	}
}
