package server

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

type forecastEventBody struct {
	Key     string
	Series  int64
	Name    string
	Kind    string
	Account int64
	To      int64
	Date    string
	Late    string
	Amount  int64
	Payday  bool
}

type dashboardBody struct {
	Today    string
	Forecast *struct {
		Today    string
		Payday   string
		Until    string
		Start    int64
		Free     int64
		Events   []forecastEventBody
		Accounts []struct {
			ID      int64
			Balance int64
			Counted bool
		}
	}
	Attention []struct {
		Kind       string
		Count      int
		Name       string
		Date       string
		Series     int64
		Debt       int64
		Account    int64
		Difference int64
	}
}

func (c *client) dashboard() dashboardBody {
	c.app.t.Helper()
	var out dashboardBody
	c.do(http.MethodGet, "/api/dashboard", nil).want(http.StatusOK).decode(&out)
	return out
}

func (d dashboardBody) attentionOf(kind string) int {
	for _, a := range d.Attention {
		if a.Kind == kind {
			return a.Count
		}
	}
	return 0
}

func forecastPath(account int64) string { return fmt.Sprintf("/api/accounts/%d/forecast", account) }

func TestDashboardWithoutRecurringPayments(t *testing.T) {
	w := newDebtWorld(t)
	w.app.backedUp()
	raw := w.c.do(http.MethodGet, "/api/dashboard", nil).want(http.StatusOK).Body.String()
	if strings.Contains(raw, "null") || strings.Contains(raw, "forecast") {
		t.Fatalf("nothing is known yet, yet: %s", raw)
	}
	if d := w.c.dashboard(); d.Forecast != nil || len(d.Attention) != 0 {
		t.Fatalf("dashboard %+v", d)
	}
}

func TestDashboardForecastAddsUp(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	w.pay(fifth(-1), 500_00, "Employer", "the money that is there")
	salary := seriesFields("Salary", 900_00)
	salary["kind"], salary["payday"], salary["account"] = "in", true, w.account
	rent := seriesFields("Rent", 300_00)
	rent["account"] = w.account
	small := seriesFields("Small job", 950_00)
	small["kind"], small["account"] = "in", w.account
	c.addSeries(salary)
	c.addSeries(rent)
	c.addSeries(small)

	d := c.dashboard()
	f := d.Forecast
	if f == nil || d.Today != time.Now().Format(time.DateOnly) {
		t.Fatalf("dashboard %+v", d)
	}
	if f.Start != 500_00 || len(f.Accounts) != 1 || f.Accounts[0].ID != w.account || !f.Accounts[0].Counted {
		t.Fatalf("start %+v", f)
	}
	if f.Payday <= d.Today {
		t.Fatalf("payday %s is not after %s", f.Payday, d.Today)
	}
	until, _ := time.Parse(time.DateOnly, f.Payday)
	if f.Until != until.AddDate(0, 0, -1).Format(time.DateOnly) {
		t.Fatalf("until %s, payday %s", f.Until, f.Payday)
	}
	// The salary is the payday because people said so, and not the larger of the other incomes.
	paydays := 0
	for _, e := range f.Events {
		if e.Payday {
			paydays++
			if e.Name != "Salary" {
				t.Fatalf("payday event %+v", e)
			}
		}
	}
	if paydays == 0 {
		t.Fatalf("no payday in %+v", f.Events)
	}
	// What is free is what is there with everything that is expected until the day before payday.
	want := f.Start
	for _, e := range f.Events {
		if e.Date > f.Until {
			continue
		}
		if e.Kind == "in" {
			want += e.Amount
		} else {
			want -= e.Amount
		}
	}
	if f.Free != want {
		t.Fatalf("free %d, start and events make %d: %+v", f.Free, want, f.Events)
	}
	for i := 1; i < len(f.Events); i++ {
		if f.Events[i].Date < f.Events[i-1].Date {
			t.Fatalf("events are not in order: %+v", f.Events)
		}
	}
	// The money that came in has no category: people are asked about it.
	if d.attentionOf("unsorted") != 1 {
		t.Fatalf("attention %+v", d.Attention)
	}
}

func TestDashboardLeavesOutAnAccountThatDoesNotCount(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	w.pay(fifth(-1), 500_00, "Employer", "the money that is there")
	rent := seriesFields("Rent", 300_00)
	rent["account"] = w.account
	c.addSeries(rent)
	if f := c.dashboard().Forecast; f == nil || f.Start != 500_00 || len(f.Events) == 0 {
		t.Fatalf("forecast %+v", f)
	}

	c.do(http.MethodPut, forecastPath(w.account), obj{"counted": false}).want(http.StatusNoContent)
	f := c.dashboard().Forecast
	if f == nil || f.Start != 0 || len(f.Events) != 0 || len(f.Accounts) != 1 || f.Accounts[0].Counted || f.Accounts[0].Balance != 500_00 {
		t.Fatalf("account left out: %+v", f)
	}
	c.do(http.MethodPut, forecastPath(w.account), obj{"counted": true}).want(http.StatusNoContent)
	if f := c.dashboard().Forecast; f.Start != 500_00 {
		t.Fatalf("account counted again: %+v", f)
	}
	c.do(http.MethodPut, forecastPath(w.account+100), obj{"counted": true}).want(http.StatusNotFound)
}

func TestDashboardOfAnotherHousehold(t *testing.T) {
	w := newDebtWorld(t)
	w.app.backedUp()
	w.pay(fifth(-1), 500_00, "Employer", "the money that is there")
	rent := seriesFields("Rent", 300_00)
	rent["account"] = w.account
	w.c.addSeries(rent)

	other := w.app.otherHousehold()
	if d := other.dashboard(); d.Forecast != nil || len(d.Attention) != 0 {
		t.Fatalf("a stranger sees %+v", d)
	}
	other.do(http.MethodPut, forecastPath(w.account), obj{"counted": false}).want(http.StatusNotFound)
	if f := w.c.dashboard().Forecast; f == nil || !f.Accounts[0].Counted {
		t.Fatalf("an account of another household was changed: %+v", f)
	}
}

type ruleSuggestionBody struct {
	Key      string
	Words    string
	Payment  int64
	Category int64
	ByHand   int
	Changes  int
}

func (c *client) ruleSuggestions() []ruleSuggestionBody {
	c.app.t.Helper()
	var out struct{ Suggestions []ruleSuggestionBody }
	c.do(http.MethodGet, "/api/rules/suggestions", nil).want(http.StatusOK).decode(&out)
	return out.Suggestions
}

func TestRuleSuggestions(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	groceries := c.category("Groceries")
	var shop []int64
	for i := 1; i <= 4; i++ {
		shop = append(shop, w.pay(fifth(-i), -10_00, fmt.Sprintf("Garden Cafe %d", 100+i), "coffee"))
	}
	// Two payments by hand are no pattern; three are.
	c.choose(shop[0], groceries.ID)
	c.choose(shop[1], groceries.ID)
	if got := c.ruleSuggestions(); len(got) != 0 {
		t.Fatalf("two payments: %+v", got)
	}
	c.choose(shop[2], groceries.ID)
	got := c.ruleSuggestions()
	if len(got) != 1 || got[0].ByHand != 3 || got[0].Category != groceries.ID || got[0].Changes != 1 {
		t.Fatalf("three payments: %+v", got)
	}
	if !strings.Contains(strings.ToLower(got[0].Words), "garden cafe") {
		t.Fatalf("words %q", got[0].Words)
	}
	if d := c.dashboard(); d.attentionOf("rules") != 1 {
		t.Fatalf("attention %+v", d.Attention)
	}

	// Said no to: never again, until the undo.
	done := c.doneOf(http.MethodPost, "/api/rules/suggestions/dismiss", obj{"key": got[0].Key})
	if len(c.ruleSuggestions()) != 0 {
		t.Fatal("a dismissed suggestion is offered")
	}
	c.undo(done)
	if len(c.ruleSuggestions()) != 1 {
		t.Fatal("the undo does not offer it again")
	}

	// A rule that gives the result already: nothing to suggest.
	c.saveRule(0, obj{"conditions": []obj{who("garden cafe")}, "category": groceries.ID})
	if got := c.ruleSuggestions(); len(got) != 0 {
		t.Fatalf("a rule does it already: %+v", got)
	}
}

func TestRuleSuggestionsOfAnotherHousehold(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	groceries := c.category("Groceries")
	for i := 1; i <= 3; i++ {
		c.choose(w.pay(fifth(-i), -10_00, "Garden Cafe", "coffee"), groceries.ID)
	}
	got := c.ruleSuggestions()
	if len(got) != 1 {
		t.Fatalf("suggestions %+v", got)
	}
	other := w.app.otherHousehold()
	if len(other.ruleSuggestions()) != 0 {
		t.Fatal("a stranger sees suggestions")
	}
	// Their no changes nothing here.
	other.doneOf(http.MethodPost, "/api/rules/suggestions/dismiss", obj{"key": got[0].Key})
	if len(c.ruleSuggestions()) != 1 {
		t.Fatal("a dismissal of another household reached this one")
	}
}
