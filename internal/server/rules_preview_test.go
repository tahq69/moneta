package server

import (
	"net/http"
	"testing"
	"time"
)

// What the preview of a rule says will change is what saving it changes.

func previewDay(n int) string {
	return time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC).AddDate(0, 0, n).Format(time.DateOnly)
}

// saveAsShown previews a rule, saves it and fails when the two numbers differ.
func (c *client) saveAsShown(id int64, body obj, want int) doneBody {
	c.app.t.Helper()
	preview := body
	if id != 0 {
		preview = with(body, obj{"rule": id})
	}
	p := c.preview(preview)
	done := c.saveRule(id, body)
	if p.Changed == nil || *p.Changed != want || done.Changed != want {
		shown := -1
		if p.Changed != nil {
			shown = *p.Changed
		}
		c.app.t.Errorf("preview says %d, saving changed %d, want %d", shown, done.Changed, want)
	}
	return done
}

func TestRulePreviewCountsWhatSavingChanges(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	groceries, other := c.category("Groceries"), c.category("Other")

	// Three payments older than the newest thousand.
	for day := range 3 {
		w.pay(previewDay(day), -460, "Bakery", "bread")
	}
	for i := range 1100 {
		w.pay(previewDay(10+i%500), -100, "Filler", "x")
	}
	newest := w.pay(previewDay(900), -460, "Bakery", "bread")

	rule := obj{"conditions": []obj{who("bakery")}, "category": groceries.ID}
	if p := c.preview(rule); p.Checked != 1104 || len(p.Matches) != 4 {
		t.Fatalf("checked %d, matches %d", p.Checked, len(p.Matches))
	}
	// Without a result there is nothing to count yet.
	if p := c.preview(obj{"conditions": []obj{who("bakery")}}); p.Changed != nil {
		t.Errorf("changed without a result: %d", *p.Changed)
	}
	// What is unticked is not counted, and previewing saved nothing.
	if p := c.preview(with(rule, obj{"except": []int64{newest}})); p.Changed == nil || *p.Changed != 3 {
		t.Errorf("with one unticked: %+v", p.Changed)
	}
	if got := c.rules(); len(got) != 0 {
		t.Fatalf("the preview saved a rule: %+v", got)
	}
	done := c.saveAsShown(0, rule, 4)

	// A changed rule: the four it no longer fits change too.
	w.pay(previewDay(901), -300, "Cafe", "coffee")
	c.saveAsShown(done.Rule, obj{"conditions": []obj{who("cafe")}, "category": groceries.ID}, 5)

	// Another rule decides until this one goes before it.
	later := obj{"conditions": []obj{who("caf")}, "category": other.ID}
	c.saveAsShown(0, with(later, obj{"before": []int64{done.Rule}}), 1)
}

func TestRulePreviewCountsBothSidesOfTransfers(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	savings := c.addAccount(newAccount(c.person("Anna").ID, "Jar", "savings", ""))
	// A statement of the savings account makes its sides real payments, not lines Moneta adds.
	w.app.exec(`INSERT INTO import_batches (household_id, account_id, file_name, format_name, date_from, date_to,
			added, known, skipped)
		SELECT household_id, id, 'jar.csv', 'Jar', '2024-01-01', '2024-03-01', 2, 0, 0
		FROM accounts WHERE id = ?`, savings)
	for _, day := range []int{1, 40} {
		w.pay(previewDay(day), -50_00, "Me", "save")
		w.app.pay(savings, previewDay(day), 50_00, "Jar side", "save")
	}
	w.app.exec(`UPDATE transactions SET batch_id = (SELECT MAX(id) FROM import_batches) WHERE account_id = ?`, savings)

	c.saveAsShown(0, obj{"conditions": []obj{who("me")}, "transfer": obj{"account": savings}}, 4)
}

func TestRulePreviewCountsDebtsTagsAndRecurringPayments(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	for day := range 3 {
		w.pay(previewDay(day*30), -100_00, "Northern Credit", "instalment")
		w.pay(previewDay(day*30+1), -999, "Stream", "monthly")
	}
	var tag struct{ ID int64 }
	c.do(http.MethodPost, "/api/tags", obj{"name": "Trip", "color": 1}).want(http.StatusCreated).decode(&tag)

	debt := c.addDebt(debtFields("Car loan", ""))
	c.saveAsShown(0, obj{"conditions": []obj{who("northern")}, "debt": obj{"debt": debt, "part": "principal"}}, 3)
	c.saveAsShown(0, obj{"conditions": []obj{who("stream")}, "tags": []int64{tag.ID}}, 3)
	c.saveAsShown(0, obj{"conditions": []obj{who("stream")}, "series": obj{"name": "Films"}}, 3)
}
