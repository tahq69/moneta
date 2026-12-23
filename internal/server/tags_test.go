package server

import (
	"fmt"
	"net/http"
	"testing"
)

type tagLinkBody struct {
	ID   int64
	By   string
	Rule int64
}

type tagBody struct {
	ID       int64
	Name     string
	Color    int64
	Archived bool
	Payments int64
	Rules    int64
	Cost     int64
	From, To string
}

type tagReportBody struct {
	Tag    tagBody
	Years  []int
	Spent  int64
	Back   int64
	Count  int64
	Parts  []partBody
	Months []struct {
		Month  string
		Amount int64
	}
	Payments []transactionBody
}

func tagPath(id int64) string { return fmt.Sprintf("/api/tags/%d", id) }

func (c *client) tags() []tagBody {
	c.app.t.Helper()
	var out struct{ Tags []tagBody }
	c.do(http.MethodGet, "/api/tags", nil).want(http.StatusOK).decode(&out)
	return out.Tags
}

func (c *client) addTag(name string) int64 {
	c.app.t.Helper()
	var out tagBody
	c.do(http.MethodPost, "/api/tags", obj{"name": name, "color": 1}).want(http.StatusCreated).decode(&out)
	return out.ID
}

func (c *client) tagPayments(tag int64, on bool, payments ...int64) {
	c.app.t.Helper()
	c.doneOf(http.MethodPut, "/api/tag-payments", obj{"tags": []int64{tag}, "payments": payments, "on": on})
}

func (c *client) tagReport(tag int64, query string) tagReportBody {
	c.app.t.Helper()
	var out tagReportBody
	c.do(http.MethodGet, tagPath(tag)+"/report"+query, nil).want(http.StatusOK).decode(&out)
	return out
}

func (c *client) tagsOf(payment int64) []tagLinkBody {
	c.app.t.Helper()
	var out transactionBody
	c.do(http.MethodGet, transactionPath(payment), nil).want(http.StatusOK).decode(&out)
	return out.Tags
}

func TestTagsCreateChangeArchiveAndDelete(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	vacation := c.addTag("Vacation 2026")

	// The same name is refused, also when only accents and case differ.
	for _, name := range []string{"Vacation 2026", "  vacation   2026 ", "VACATIÓN 2026"} {
		c.do(http.MethodPost, "/api/tags", obj{"name": name, "color": 2}).want(http.StatusConflict)
	}
	c.do(http.MethodPost, "/api/tags", obj{"name": "", "color": 2}).want(http.StatusUnprocessableEntity)
	c.do(http.MethodPost, "/api/tags", obj{"name": "Car", "color": 9}).want(http.StatusUnprocessableEntity)

	car := c.addTag("Car")
	c.do(http.MethodPut, tagPath(car), obj{"name": "Vacation 2026", "color": 3}).want(http.StatusConflict)
	c.do(http.MethodPut, tagPath(car), obj{"name": "The car", "color": 3}).want(http.StatusNoContent)
	c.do(http.MethodPut, tagPath(car)+"/archived", obj{"archived": true}).want(http.StatusNoContent)

	byName := map[string]tagBody{}
	for _, tag := range c.tags() {
		byName[tag.Name] = tag
	}
	if got := byName["The car"]; got.Color != 3 || !got.Archived || len(byName) != 2 {
		t.Fatalf("tags %+v", byName)
	}

	// Deleting keeps the payments, and can be undone with the payments that had the tag.
	p := w.pay(debtDay(-3), -50_00, "Hotel", "room")
	c.tagPayments(vacation, true, p)
	done := c.doneOf(http.MethodDelete, tagPath(vacation), nil)
	if len(c.tags()) != 1 || len(c.tagsOf(p)) != 0 || c.transactions("?month=all").Count != 1 {
		t.Fatalf("after delete: %+v", c.tags())
	}
	c.undo(done)
	if got := c.tagsOf(p); len(got) != 1 || got[0].ID != vacation || got[0].By != "manual" {
		t.Fatalf("after undo: %+v", got)
	}
	if len(c.tags()) != 2 {
		t.Fatalf("tags after undo: %+v", c.tags())
	}
}

func TestTagsByHandAreNotAddedAgainByRules(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	trip := c.addTag("Trip")
	a := w.pay(debtDay(-5), -20_00, "Lido Cafe", "lunch")
	b := w.pay(debtDay(-4), -30_00, "Lido Cafe", "dinner")
	other := w.pay(debtDay(-3), -9_00, "Corner Shop", "bread")

	c.tagPayments(trip, true, a, other)
	if got := c.transactions("?month=all&tag=" + fmt.Sprint(trip)); got.Count != 2 {
		t.Fatalf("filter by tag: %+v", got)
	}

	// People take the tag off: a rule that adds it leaves that payment alone, also when run again.
	c.tagPayments(trip, false, a)
	p := c.preview(obj{"conditions": []obj{who("Lido")}, "tags": []int64{trip}})
	groups := map[int64]string{}
	for _, m := range p.Matches {
		groups[m.Transaction.ID] = m.Group
	}
	if groups[b] != "change" || groups[a] == "change" || len(p.Tagged) != 0 {
		t.Fatalf("preview %+v", p)
	}
	rule := c.saveRule(0, obj{"conditions": []obj{who("Lido")}, "tags": []int64{trip}})
	if got := c.tagsOf(b); len(got) != 1 || got[0].By != "rule" || got[0].Rule != rule.Rule {
		t.Fatalf("by the rule: %+v", got)
	}
	if got := c.tagsOf(a); len(got) != 0 {
		t.Fatalf("taken off by hand but added again: %+v", got)
	}
	c.doneOf(http.MethodPost, "/api/rules/apply", nil)
	if got := c.tagsOf(a); len(got) != 0 {
		t.Fatalf("added again by apply: %+v", got)
	}
	// What people put on by hand stays, and a rule never takes it off.
	if got := c.tagsOf(other); len(got) != 1 || got[0].By != "manual" {
		t.Fatalf("by hand: %+v", got)
	}

	// People put it back: it is theirs now, so deleting the rule leaves it.
	c.tagPayments(trip, true, a)
	c.doneOf(http.MethodDelete, rulePath(rule.Rule), nil)
	for _, id := range []int64{a, b} {
		if got := c.tagsOf(id); len(got) != 1 || got[0].By != "manual" {
			t.Fatalf("after deleting the rule %d: %+v", id, got)
		}
	}
}

func TestRuleTagsOnPreviewSaveUndoAndNewPayments(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	groceries := c.category("Groceries")
	trip := c.addTag("Trip")
	a := w.pay(debtDay(-5), -20_00, "Lido Cafe", "lunch")
	b := w.pay(debtDay(-4), -30_00, "Lido Cafe", "dinner")
	keep := w.pay(debtDay(-3), -9_00, "Corner Shop", "bread")

	// A rule gives a category and tags together; the preview says which payments get a tag.
	body := obj{"conditions": []obj{who("Lido")}, "category": groceries.ID, "tags": []int64{trip}}
	p := c.preview(body)
	if len(p.Matches) != 2 || len(p.Tagged) != 2 {
		t.Fatalf("preview %+v", p)
	}
	done := c.saveRule(0, body)
	if done.Changed != 2 {
		t.Fatalf("changed %d", done.Changed)
	}
	for _, id := range []int64{a, b} {
		if got := c.tagsOf(id); len(got) != 1 || got[0].ID != trip || got[0].By != "rule" {
			t.Fatalf("payment %d: %+v", id, got)
		}
	}
	if got := c.tagsOf(keep); len(got) != 0 {
		t.Fatalf("no rule fits: %+v", got)
	}
	if rules := c.rules(); len(rules) == 0 || rules[0].Payments != 2 {
		t.Fatalf("rules %+v", rules)
	}
	if tags := c.tags(); tags[0].Payments != 2 || tags[0].Rules != 1 {
		t.Fatalf("tag use %+v", tags)
	}

	// Undo takes the tags and the rule away.
	c.undo(done)
	if len(c.tagsOf(a))+len(c.tagsOf(b)) != 0 || len(c.rules()) != 0 {
		t.Fatalf("after undo: %+v %+v", c.tagsOf(a), c.rules())
	}

	// A rule that only tags does not touch categories, and works on new payments.
	only := c.saveRule(0, obj{"conditions": []obj{who("Lido")}, "tags": []int64{trip}})
	if got := c.transactions("?month=all&search=lido"); got.Transactions[0].Category != 0 || got.Transactions[1].Category != 0 {
		t.Fatalf("categories changed: %+v", got)
	}
	wallet := newAccount(c.person("Anna").ID, "", "cash", "")
	wallet["since"] = debtDay(-30)
	cash := c.addAccount(wallet)
	var made struct{ ID int64 }
	c.do(http.MethodPost, "/api/cash", obj{"account": cash, "date": debtDay(-1), "amount": -5_00, "who": "Lido Cafe"}).want(http.StatusCreated).decode(&made)
	if got := c.tagsOf(made.ID); len(got) != 1 || got[0].By != "rule" || got[0].Rule != only.Rule {
		t.Fatalf("new payment: %+v", got)
	}

	// A tag cannot be one of another household, and a rule about tags cannot become another kind.
	other := w.app.otherHousehold()
	theirs := other.addTag("Theirs")
	c.do(http.MethodPost, "/api/rules", obj{"conditions": []obj{who("Lido")}, "tags": []int64{theirs}}).want(http.StatusNotFound)
	c.do(http.MethodPut, rulePath(only.Rule), obj{"conditions": []obj{who("Lido")}, "category": groceries.ID}).want(http.StatusUnprocessableEntity)
}

func TestTagReportLeavesOutTransfersAndAddsUp(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	groceries := c.category("Groceries")
	trip := c.addTag("Trip")

	hotel := w.pay(debtDay(-6), -100_00, "Hotel", "room")
	food := w.pay(debtDay(-5), -40_00, "Lido Cafe", "dinner")
	deposit := w.pay(debtDay(-2), 30_00, "Hotel", "deposit back")
	move := w.pay(debtDay(-4), -500_00, "Savings", "to savings")
	c.choose(food, groceries.ID)
	c.do(http.MethodPut, transactionPath(move)+"/transfer", obj{"account": 0}).want(http.StatusOK)
	c.tagPayments(trip, true, hotel, food, deposit, move)

	r := c.tagReport(trip, "")
	if r.Spent != 140_00 || r.Back != 30_00 || r.Count != 3 || len(r.Payments) != 4 {
		t.Fatalf("report %+v", r)
	}
	var total int64
	for _, m := range r.Months {
		total += m.Amount
	}
	if total != 110_00 {
		t.Fatalf("months %+v", r.Months)
	}
	if tags := c.tags(); tags[0].Cost != 110_00 || tags[0].Payments != 4 {
		t.Fatalf("cost %+v", tags)
	}

	// One category, and a period without payments.
	if r := c.tagReport(trip, fmt.Sprintf("?category=%d", groceries.ID)); len(r.Payments) != 1 || r.Payments[0].ID != food {
		t.Fatalf("by category %+v", r.Payments)
	}
	if r := c.tagReport(trip, "?period=2001"); r.Count != 0 || len(r.Payments) != 0 {
		t.Fatalf("empty period %+v", r)
	}
}

func TestTagsOfAnotherHousehold(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	mine := c.addTag("Mine")
	p := w.pay(debtDay(-2), -5_00, "Shop", "x")

	other := w.app.otherHousehold()
	theirAccount := other.addAccount(newAccount(nil, "Swedbank", "checking", ""))
	theirPayment := w.app.pay(theirAccount, debtDay(-2), -7_00, "Shop", "y")
	theirs := other.addTag("Theirs")

	if len(other.tags()) != 1 || other.tags()[0].ID != theirs {
		t.Fatalf("their tags: %+v", other.tags())
	}
	path := tagPath(theirs)
	for _, tc := range []struct {
		method, path string
		body         any
	}{
		{http.MethodPut, path, obj{"name": "Mine now", "color": 2}},
		{http.MethodPut, path + "/archived", obj{"archived": true}},
		{http.MethodPut, "/api/tag-payments", obj{"tags": []int64{theirs}, "payments": []int64{p}, "on": true}},
		{http.MethodGet, path + "/report", nil},
		{http.MethodDelete, path, nil},
		// Their payment with my tag.
		{http.MethodPut, "/api/tag-payments", obj{"tags": []int64{mine}, "payments": []int64{theirPayment}, "on": true}},
	} {
		c.do(tc.method, tc.path, tc.body).want(http.StatusNotFound)
	}
	if len(c.tagsOf(p)) != 0 || len(other.tags()) != 1 {
		t.Fatal("something changed")
	}
}
