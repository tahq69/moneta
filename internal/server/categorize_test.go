package server

import (
	"net/http"
	"testing"
)

type categorizedBody struct {
	Payments int
	Left     int
	Undo     int64
}

const categorizePath = "/api/category-payments"

func (c *client) categorize(category int64, payments ...int64) categorizedBody {
	c.app.t.Helper()
	var out categorizedBody
	c.do(http.MethodPut, categorizePath, obj{"category": category, "payments": payments}).want(http.StatusOK).decode(&out)
	return out
}

func (c *client) payment(id int64) transactionBody {
	c.app.t.Helper()
	var out transactionBody
	c.do(http.MethodGet, transactionPath(id), nil).want(http.StatusOK).decode(&out)
	return out
}

func TestCategoryForSeveralPayments(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	groceries, cafes := c.category("Groceries"), c.category("Cafes and restaurants")
	a := w.pay(debtDay(-6), -20_00, "Lido Cafe", "lunch")
	b := w.pay(debtDay(-5), -30_00, "Lido Cafe", "dinner")
	rule := c.saveRule(0, obj{"conditions": []obj{who("Lido")}, "category": groceries.ID})
	free := w.pay(debtDay(-4), -9_00, "Corner Shop", "bread")
	move := w.pay(debtDay(-3), -500_00, "Savings", "to savings")
	c.doneOf(http.MethodPut, transactionPath(move)+"/transfer", obj{"account": 0})

	loan := w.pay(debtDay(-1), -300_00, "Northern Credit", "instalment")
	c.doneOf(http.MethodPut, transactionPath(loan)+"/debt", obj{"id": c.addDebt(debtFields("Car loan", "")), "interest": 0})

	got := c.categorize(cafes.ID, a, b, free, move, loan, a)
	if got.Payments != 3 || got.Left != 2 || got.Undo == 0 {
		t.Fatalf("categorized %+v", got)
	}
	for _, id := range []int64{a, b, free} {
		if p := c.payment(id); p.Category != cafes.ID || p.By != "manual" || p.Rule != 0 {
			t.Fatalf("payment %+v", p)
		}
	}
	if p := c.payment(move); p.Category != 0 {
		t.Fatalf("the transfer changed: %+v", p)
	}
	// Chosen by hand: locked, so rules leave them.
	c.doneOf(http.MethodPost, "/api/rules/apply", nil)
	if p := c.payment(a); p.Category != cafes.ID {
		t.Fatalf("a rule changed a choice: %+v", p)
	}

	// One undo takes all of them back to what they were.
	d := w.pay(debtDay(-2), -5_00, "Lido Cafe", "coffee")
	c.doneOf(http.MethodPost, "/api/rules/apply", nil)
	got = c.categorize(cafes.ID, d, free)
	c.undo(doneBody{Undo: got.Undo})
	if p := c.payment(d); p.Category != groceries.ID || p.By != "rule" || p.Rule != rule.Rule {
		t.Fatalf("after undo %+v", p)
	}
	if p := c.payment(free); p.Category != cafes.ID {
		t.Fatalf("undo took an older choice away: %+v", p)
	}

	// Nothing to change: the undo before it stays.
	got = c.categorize(cafes.ID, d)
	if again := c.categorize(cafes.ID, d); again.Undo != 0 || again.Payments != 1 {
		t.Fatalf("again %+v", again)
	}
	if only := c.categorize(cafes.ID, move); only.Payments != 0 || only.Left != 1 || only.Undo != 0 {
		t.Fatalf("only a transfer %+v", only)
	}
	c.undo(doneBody{Undo: got.Undo})
}

func TestCategoryForSeveralIsAllOrNothing(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	mine := c.category("Groceries")
	p := w.pay(debtDay(-2), -5_00, "Shop", "x")

	other := w.app.otherHousehold()
	theirAccount := other.addAccount(newAccount(nil, "Swedbank", "checking", ""))
	theirPayment := w.app.pay(theirAccount, debtDay(-2), -7_00, "Shop", "y")
	theirs := other.category("Groceries")

	for _, tc := range []struct {
		category int64
		payments []int64
	}{
		{mine.ID, []int64{p, theirPayment}},
		{theirs.ID, []int64{p}},
		{mine.ID, []int64{p, 999999}},
	} {
		c.do(http.MethodPut, categorizePath, obj{"category": tc.category, "payments": tc.payments}).want(http.StatusNotFound)
	}
	c.do(http.MethodPut, categorizePath, obj{"category": 0, "payments": []int64{p}}).want(http.StatusUnprocessableEntity)
	c.do(http.MethodPut, categorizePath, obj{"category": mine.ID, "payments": []int64{}}).want(http.StatusUnprocessableEntity)
	if got := c.payment(p); got.Category != 0 {
		t.Fatalf("changed %+v", got)
	}
}
