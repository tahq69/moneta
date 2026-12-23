package server

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
)

type conditionBody = obj

func who(words ...string) conditionBody {
	return obj{"kind": "text", "place": "who", "fit": "contains", "words": words}
}

type ruleBody struct {
	ID         int64
	On         bool
	Name       string
	Category   int64
	Payments   int64
	Last       string
	Pack       string
	Conditions []struct {
		Kind, Place, Fit string
		Words            []string
	}
}

type matchBody struct {
	Transaction transactionBody
	Group       string
	Rule        int64
}

type previewBody struct {
	Checked int
	Matches []matchBody
	Tagged  []int64
}

type doneBody struct {
	Changed int
	Undo    int64
	Rule    int64
}

type packBody struct {
	ID, Name, Bank string
	News           bool
	Rules          []struct {
		Key      string
		Category int64
		State    string
	}
}

func rulePath(id int64) string { return fmt.Sprintf("/api/rules/%d", id) }
func undoPath(id int64) string { return fmt.Sprintf("/api/undo/%d", id) }

func (c *client) rules() []ruleBody {
	c.app.t.Helper()
	var out struct{ Rules []ruleBody }
	c.do(http.MethodGet, "/api/rules", nil).want(http.StatusOK).decode(&out)
	return out.Rules
}

func (c *client) preview(body obj) previewBody {
	c.app.t.Helper()
	var out previewBody
	c.do(http.MethodPost, "/api/rules/preview", body).want(http.StatusOK).decode(&out)
	return out
}

func (c *client) saveRule(id int64, body obj) doneBody {
	c.app.t.Helper()
	var out doneBody
	if id == 0 {
		c.do(http.MethodPost, "/api/rules", body).want(http.StatusCreated).decode(&out)
	} else {
		c.do(http.MethodPut, rulePath(id), body).want(http.StatusOK).decode(&out)
	}
	return out
}

func (c *client) packs() []packBody {
	c.app.t.Helper()
	var out struct{ Packs []packBody }
	c.do(http.MethodGet, "/api/rule-packs", nil).want(http.StatusOK).decode(&out)
	return out.Packs
}

// groups says which payment is in which group of a preview: "Corner Shop" → "change".
func groups(p previewBody) map[string][]string {
	out := map[string][]string{}
	for _, m := range p.Matches {
		out[m.Group] = append(out[m.Group], m.Transaction.Who)
	}
	return out
}

func (c *client) choose(id, category int64) {
	c.app.t.Helper()
	c.do(http.MethodPut, transactionPath(id), obj{"category": category, "note": ""}).want(http.StatusNoContent)
}

func TestRulePreviewSaveAndUndo(t *testing.T) {
	_, c, _ := imported(t)
	groceries, cafes := c.category("Groceries"), c.category("Cafes and restaurants")
	page := c.transactions("?month=2026-11")
	var bakeries []transactionBody
	for _, x := range page.Transactions {
		if x.Who == "Bakery on the Square" {
			bakeries = append(bakeries, x)
		}
	}
	if len(bakeries) != 2 {
		t.Fatalf("bakeries: %+v", bakeries)
	}
	c.choose(bakeries[0].ID, cafes.ID)

	rule := obj{"conditions": []obj{who("BAKERY")}, "category": groceries.ID}
	p := c.preview(rule)
	if p.Checked != 7 || len(p.Matches) != 2 {
		t.Fatalf("preview %+v", p)
	}
	byID := map[int64]string{}
	for _, m := range p.Matches {
		byID[m.Transaction.ID] = m.Group
	}
	if byID[bakeries[0].ID] != "manual" || byID[bakeries[1].ID] != "change" {
		t.Fatalf("groups %v", byID)
	}

	done := c.saveRule(0, rule)
	if done.Changed != 1 || done.Rule == 0 || done.Undo == 0 {
		t.Fatalf("done %+v", done)
	}
	after := c.transactions("?month=2026-11")
	for _, x := range after.Transactions {
		switch x.ID {
		case bakeries[0].ID:
			if x.Category != cafes.ID || x.By != "manual" || x.Rule != 0 {
				t.Errorf("chosen by hand: %+v", x)
			}
		case bakeries[1].ID:
			if x.Category != groceries.ID || x.By != "rule" || x.Rule != done.Rule {
				t.Errorf("sorted by the rule: %+v", x)
			}
		}
	}
	rules := c.rules()
	if len(rules) != 1 || rules[0].Payments != 1 || rules[0].Last != "2026-11-05" || !rules[0].On || rules[0].Category != groceries.ID {
		t.Fatalf("rules %+v", rules)
	}
	if got := c.transactions(fmt.Sprintf("?month=all&rule=%d", done.Rule)); got.Count != 1 {
		t.Fatalf("payments of the rule: %d", got.Count)
	}
	if got := c.category("Groceries"); got.Payments != 1 {
		t.Fatalf("groceries %+v", got)
	}

	// Undo takes the rule and what it did away.
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
	if got := byWho(c.transactions(fmt.Sprintf("?month=2026-11&search=%s", "bakery")), "Bakery on the Square"); got.ID == 0 {
		t.Fatal("no bakery")
	}
	for _, x := range c.transactions("?month=2026-11").Transactions {
		if x.ID == bakeries[1].ID && (x.Category != 0 || x.By != "" || x.Rule != 0) {
			t.Errorf("after undo: %+v", x)
		}
		if x.ID == bakeries[0].ID && x.Category != cafes.ID {
			t.Errorf("the choice by hand changed: %+v", x)
		}
	}
	if got := c.rules(); len(got) != 0 {
		t.Fatalf("rules after undo: %+v", got)
	}
	// Only once.
	c.do(http.MethodPost, undoPath(done.Undo), nil).wantError(http.StatusNotFound, "error.undo_gone")

	// Also those chosen by hand, but not the one that was unticked.
	done = c.saveRule(0, with(rule, obj{"manual": true, "except": []int64{bakeries[1].ID}}))
	if done.Changed != 1 {
		t.Fatalf("with manual: %+v", done)
	}
	for _, x := range c.transactions("?month=2026-11").Transactions {
		if x.ID == bakeries[0].ID && (x.Category != groceries.ID || x.By != "rule") {
			t.Errorf("chosen by hand before: %+v", x)
		}
		if x.ID == bakeries[1].ID && x.Category != 0 {
			t.Errorf("unticked: %+v", x)
		}
	}
}

func TestRuleChecks(t *testing.T) {
	_, c, _ := imported(t)
	groceries := c.category("Groceries")
	for _, body := range []obj{
		{"conditions": []obj{}, "category": groceries.ID},
		{"conditions": []obj{who(" ")}, "category": groceries.ID},
		{"conditions": []obj{{"kind": "amount", "fit": "between", "amount": 500, "to": 100}}, "category": groceries.ID},
	} {
		c.do(http.MethodPost, "/api/rules/preview", body).wantError(http.StatusUnprocessableEntity, "error.rule_incomplete")
		c.do(http.MethodPost, "/api/rules", body).wantError(http.StatusUnprocessableEntity, "error.rule_incomplete")
	}
	// Before the category is chosen the preview shows what the rule fits; saving needs it.
	noCategory := obj{"conditions": []obj{who("shop")}}
	if got := groups(c.preview(noCategory)); len(got["change"]) != 1 || len(got["same"]) != 0 {
		t.Errorf("preview without a category: %v", got)
	}
	c.do(http.MethodPost, "/api/rules", noCategory).wantError(http.StatusUnprocessableEntity, "error.rule_incomplete")
	c.do(http.MethodPost, "/api/rules/preview", obj{"conditions": []obj{who("shop")}, "category": 99999}).want(http.StatusNotFound)
	c.do(http.MethodPost, "/api/rules", obj{"conditions": []obj{who("shop")}, "category": 99999}).want(http.StatusNotFound)
	if len(c.rules()) != 0 {
		t.Fatal("a rule was saved")
	}
}

// The first rule that fits decides; a new one goes after the family's own rules, unless people
// put it before one of them. A changed rule that no longer fits a payment lets it go.
func TestRuleOrder(t *testing.T) {
	_, c, _ := imported(t)
	groceries, other, cafes := c.category("Groceries"), c.category("Other"), c.category("Cafes and restaurants")
	shop := c.saveRule(0, obj{"conditions": []obj{who("corner")}, "category": groceries.ID})

	any := obj{"conditions": []obj{{"kind": "direction", "direction": "out"}}, "category": other.ID}
	p := groups(c.preview(any))
	if !slices.Equal(p["other"], []string{"Corner Shop"}) || len(p["change"]) != 5 {
		t.Fatalf("preview %v", p)
	}
	for _, m := range c.preview(any).Matches {
		if m.Group == "other" && m.Rule != shop.Rule {
			t.Fatalf("winner %+v", m)
		}
	}
	first := c.saveRule(0, with(any, obj{"before": []int64{shop.Rule}}))
	if first.Changed != 6 {
		t.Fatalf("before the other rule: %+v", first)
	}
	rules := c.rules()
	if rules[0].ID != first.Rule || rules[1].ID != shop.Rule {
		t.Fatalf("order %+v", rules)
	}

	// Moving changes no payment; apply all does.
	c.do(http.MethodPut, rulePath(shop.Rule)+"/position", obj{"position": 0}).want(http.StatusNoContent)
	if rules := c.rules(); rules[0].ID != shop.Rule {
		t.Fatalf("after moving %+v", rules)
	}
	var check struct {
		Rules []struct {
			Rule         int64
			Transactions []transactionBody
		}
	}
	c.do(http.MethodGet, "/api/rules/check", nil).want(http.StatusOK).decode(&check)
	if len(check.Rules) != 1 || check.Rules[0].Rule != shop.Rule || check.Rules[0].Transactions[0].Who != "Corner Shop" {
		t.Fatalf("check %+v", check)
	}
	var applied doneBody
	c.do(http.MethodPost, "/api/rules/apply", nil).want(http.StatusOK).decode(&applied)
	if applied.Changed != 1 || byWho(c.transactions("?month=2026-11"), "Corner Shop").Category != groceries.ID {
		t.Fatalf("apply %+v", applied)
	}

	// A rule that is changed and no longer fits: its payment goes to the next rule.
	p = groups(c.preview(obj{"rule": shop.Rule, "conditions": []obj{who("bakery")}, "category": cafes.ID}))
	if !slices.Equal(p["lost"], []string{"Corner Shop"}) || len(p["change"]) != 2 {
		t.Fatalf("preview of a change %v", p)
	}
	changed := c.saveRule(shop.Rule, obj{"conditions": []obj{who("bakery")}, "category": cafes.ID, "name": "Bread"})
	if changed.Changed != 3 {
		t.Fatalf("changed %+v", changed)
	}
	if got := byWho(c.transactions("?month=2026-11"), "Corner Shop"); got.Category != other.ID || got.Rule != first.Rule {
		t.Fatalf("lost one: %+v", got)
	}
	if rules := c.rules(); rules[0].ID != shop.Rule || rules[0].Name != "Bread" {
		t.Fatalf("a changed rule keeps its place: %+v", rules)
	}

	// Off: it does not decide when all rules run again.
	c.do(http.MethodPut, rulePath(first.Rule)+"/on", obj{"on": false}).want(http.StatusNoContent)
	if rules := c.rules(); rules[1].On {
		t.Fatal("still on")
	}
}

func TestDeleteRule(t *testing.T) {
	_, c, _ := imported(t)
	groceries := c.category("Groceries")
	keep := c.saveRule(0, obj{"conditions": []obj{who("corner")}, "category": groceries.ID})
	clear := c.saveRule(0, obj{"conditions": []obj{who("bakery")}, "category": groceries.ID})

	var done doneBody
	c.do(http.MethodDelete, rulePath(keep.Rule), nil).want(http.StatusOK).decode(&done)
	if got := byWho(c.transactions("?month=2026-11"), "Corner Shop"); got.Category != groceries.ID || got.By != "manual" || got.Rule != 0 {
		t.Fatalf("kept: %+v", got)
	}
	c.do(http.MethodDelete, rulePath(clear.Rule)+"?clear=true", nil).want(http.StatusOK).decode(&done)
	if done.Changed != 2 {
		t.Fatalf("cleared %+v", done)
	}
	if got := byWho(c.transactions("?month=2026-11"), "Bakery on the Square"); got.Category != 0 || got.By != "" {
		t.Fatalf("cleared: %+v", got)
	}
	if len(c.rules()) != 0 {
		t.Fatal("rules left")
	}
	// Undo brings the rule back with its payments.
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
	rules := c.rules()
	if len(rules) != 1 || rules[0].ID != clear.Rule || rules[0].Payments != 2 {
		t.Fatalf("after undo %+v", rules)
	}
	c.do(http.MethodDelete, rulePath(99999), nil).want(http.StatusNotFound)
}

func TestReleaseTransaction(t *testing.T) {
	_, c, _ := imported(t)
	groceries, other := c.category("Groceries"), c.category("Other")
	shop := byWho(c.transactions("?month=2026-11"), "Corner Shop")
	c.choose(shop.ID, other.ID)
	rule := c.saveRule(0, obj{"conditions": []obj{who("corner")}, "category": groceries.ID})

	var out struct {
		doneBody
		Category int64
	}
	c.do(http.MethodPost, transactionPath(shop.ID)+"/release", nil).want(http.StatusOK).decode(&out)
	if out.Category != groceries.ID || out.Changed != 1 {
		t.Fatalf("release %+v", out)
	}
	if got := byWho(c.transactions("?month=2026-11"), "Corner Shop"); got.By != "rule" || got.Rule != rule.Rule {
		t.Fatalf("released %+v", got)
	}
	c.do(http.MethodPost, undoPath(out.Undo), nil).want(http.StatusNoContent)
	if got := byWho(c.transactions("?month=2026-11"), "Corner Shop"); got.Category != other.ID || got.By != "manual" {
		t.Fatalf("after undo %+v", got)
	}
}

// Rules sort what is imported, and payments in cash written down without a category.
func TestRulesOnNewPayments(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	groceries, other := c.category("Groceries"), c.category("Other")
	rule := c.saveRule(0, obj{"conditions": []obj{who("corner", "market")}, "category": groceries.ID})
	checking := c.addAccount(newAccount(c.person("Anna").ID, "Swedbank", "checking", ""))
	file := statement(t, "swedbank.csv")
	r := c.read(file)
	c.do(http.MethodPost, "/api/imports", with(file, obj{"format": r.Format.ID, "account": checking})).want(http.StatusCreated)
	if got := byWho(c.transactions("?month=2026-11"), "Corner Shop"); got.Category != groceries.ID || got.Rule != rule.Rule {
		t.Fatalf("imported %+v", got)
	}

	wallet := newAccount(c.person("Anna").ID, "", "cash", "")
	wallet["since"] = "2026-11-01"
	cash := c.addAccount(wallet)
	c.do(http.MethodPost, "/api/cash", obj{"account": cash, "date": "2026-11-20", "amount": -5_00, "who": "Market"}).want(http.StatusCreated)
	c.do(http.MethodPost, "/api/cash", obj{"account": cash, "date": "2026-11-21", "amount": -6_00, "who": "Market", "category": other.ID}).want(http.StatusCreated)
	for _, x := range c.transactions("?month=2026-11&search=market").Transactions {
		if x.Amount == -5_00 && (x.Category != groceries.ID || x.By != "rule") {
			t.Errorf("cash without a category: %+v", x)
		}
		if x.Amount == -6_00 && (x.Category != other.ID || x.By != "manual") {
			t.Errorf("cash with a category: %+v", x)
		}
	}
}

func TestCategoryWithRules(t *testing.T) {
	c := newTestApp(t).setUp()
	gifts, other := c.category("Gifts"), c.category("Other")
	rule := c.saveRule(0, obj{"conditions": []obj{who("flowers")}, "category": gifts.ID})
	var cats struct {
		Categories []struct{ ID, Rules int64 }
	}
	c.do(http.MethodGet, "/api/categories", nil).want(http.StatusOK).decode(&cats)
	for _, x := range cats.Categories {
		if x.ID == gifts.ID && x.Rules != 1 {
			t.Fatalf("rules of gifts: %+v", x)
		}
	}
	c.do(http.MethodDelete, categoryPath(gifts.ID), nil).wantError(http.StatusConflict, "error.category_in_use")
	c.do(http.MethodDelete, categoryPath(gifts.ID)+fmt.Sprintf("?to=%d", other.ID), nil).want(http.StatusNoContent)
	if got := c.rules(); got[0].ID != rule.Rule || got[0].Category != other.ID {
		t.Fatalf("moved rule %+v", got)
	}
}

func TestRulePacks(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.header.Set("Accept-Language", "lv")
	packs := c.packs()
	if len(packs) < 3 || packs[0].Bank == "" || packs[len(packs)-1].ID != "latvia" || packs[len(packs)-1].News {
		t.Fatalf("packs %+v", packs)
	}
	latvia := packs[len(packs)-1]
	if latvia.Name != "Latvijas veikali un pakalpojumi" { // the language of the page
		t.Fatalf("name %q", latvia.Name)
	}
	own := c.saveRule(0, obj{"conditions": []obj{who("corner")}, "category": c.category("Groceries").ID})
	other := c.category("Other")
	c.do(http.MethodPost, "/api/rule-packs", obj{"picks": []obj{
		{"key": "latvia/groceries"}, {"key": "latvia/fuel", "category": other.ID},
	}}).want(http.StatusNoContent)
	rules := c.rules()
	if len(rules) != 3 || rules[1].Pack == "" || rules[2].Category != other.ID || rules[0].ID != own.Rule {
		t.Fatalf("rules %+v", rules)
	}
	// A new rule of the family goes before the ready-made ones.
	mine := c.saveRule(0, obj{"conditions": []obj{who("bakery")}, "category": c.category("Cafes and restaurants").ID})
	if rules := c.rules(); rules[1].ID != mine.Rule {
		t.Fatalf("order %+v", rules)
	}

	// A deleted ready-made rule is "gone", not offered as new. One Moneta learns later is news.
	c.do(http.MethodDelete, rulePath(rules[1].ID), nil).want(http.StatusOK) // latvia/groceries
	app.exec("DELETE FROM pack_rules_seen WHERE seed_key = 'latvia/phone'")
	for _, p := range c.packs() {
		if p.ID != "latvia" {
			continue
		}
		states := map[string]string{}
		for _, r := range p.Rules {
			states[r.Key] = r.State
		}
		if !p.News || states["latvia/groceries"] != "gone" || states["latvia/fuel"] != "had" || states["latvia/phone"] != "" {
			t.Fatalf("latvia %+v", p)
		}
	}
	// Adding the same rule twice adds it once.
	c.do(http.MethodPost, "/api/rule-packs", obj{"picks": []obj{{"key": "latvia/fuel"}}}).want(http.StatusNoContent)
	if got := len(c.rules()); got != 3 {
		t.Fatalf("rules %d", got)
	}
	c.do(http.MethodPost, "/api/rule-packs", obj{"picks": []obj{{"key": "latvia/nothing"}}}).want(http.StatusNotFound)
}

func TestSetUpWithRules(t *testing.T) {
	app := newTestApp(t)
	var ready struct {
		Packs      []packBody
		Categories []categoryBody
	}
	app.client().do(http.MethodGet, "/api/setup/rule-packs", nil).want(http.StatusOK).decode(&ready)
	if len(ready.Packs) == 0 || len(ready.Categories) != 36 {
		t.Fatalf("ready %+v", ready)
	}
	for _, p := range ready.Packs {
		// The loans pack has rules for debts, which have no category.
		if p.ID != "loans" && p.Rules[0].Category == 0 {
			t.Fatalf("ready %+v", ready)
		}
	}
	c := app.client()
	c.do(http.MethodPost, "/api/setup", with(validSetup(), obj{"rules": []string{"swedbank/fees", "latvia/groceries"}})).want(http.StatusOK)
	rules := c.rules()
	if len(rules) != 2 || rules[0].Category != c.category("Bank fees").ID || rules[1].Category != c.category("Groceries").ID {
		t.Fatalf("rules %+v", rules)
	}

	bad := newTestApp(t).client()
	bad.do(http.MethodPost, "/api/setup", with(validSetup(), obj{"rules": []string{"nope/nothing"}})).want(http.StatusUnprocessableEntity)
	if bad.session().SetupRequired != true {
		t.Fatal("a bad setup was saved")
	}
}

func TestRulesIsolation(t *testing.T) {
	app, c, _ := imported(t)
	groceries := c.category("Groceries")
	shop := byWho(c.transactions("?month=2026-11"), "Corner Shop")
	done := c.saveRule(0, obj{"conditions": []obj{who("corner")}, "category": groceries.ID})

	other := app.otherHousehold()
	theirs := other.category("Groceries")
	if len(other.rules()) != 0 {
		t.Fatal("rules of another household are seen")
	}
	if p := other.preview(obj{"conditions": []obj{who("corner")}, "category": theirs.ID}); p.Checked != 0 || len(p.Matches) != 0 {
		t.Fatalf("payments of another household in a preview: %+v", p)
	}
	rule := obj{"conditions": []obj{who("corner")}, "category": theirs.ID}
	other.do(http.MethodPost, "/api/rules/preview", with(rule, obj{"rule": done.Rule})).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/rules/preview", with(rule, obj{"payment": shop.ID})).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/rules/preview", with(rule, obj{"category": groceries.ID})).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/rules", with(rule, obj{"category": groceries.ID})).want(http.StatusNotFound)
	other.do(http.MethodPut, rulePath(done.Rule), rule).want(http.StatusNotFound)
	other.do(http.MethodPut, rulePath(done.Rule)+"/on", obj{"on": false}).want(http.StatusNotFound)
	other.do(http.MethodPut, rulePath(done.Rule)+"/position", obj{"position": 0}).want(http.StatusNotFound)
	other.do(http.MethodDelete, rulePath(done.Rule), nil).want(http.StatusNotFound)
	other.do(http.MethodPost, transactionPath(shop.ID)+"/release", nil).want(http.StatusNotFound)
	other.do(http.MethodGet, transactionPath(shop.ID), nil).want(http.StatusNotFound)
	var one transactionBody
	c.do(http.MethodGet, transactionPath(shop.ID), nil).want(http.StatusOK).decode(&one)
	if one.Who != "Corner Shop" || one.Rule != done.Rule || len(one.Raw) == 0 {
		t.Fatalf("one payment: %+v", one)
	}
	other.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/rule-packs", obj{"picks": []obj{{"key": "latvia/fuel", "category": groceries.ID}}}).want(http.StatusNotFound)

	var applied doneBody
	other.do(http.MethodPost, "/api/rules/apply", nil).want(http.StatusOK).decode(&applied)
	if applied.Changed != 0 {
		t.Fatal("apply all reached another household")
	}
	if rules := c.rules(); len(rules) != 1 || !rules[0].On || rules[0].Payments != 1 {
		t.Fatalf("own rules changed: %+v", rules)
	}
}
