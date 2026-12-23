package server

import (
	"fmt"
	"net/http"
	"testing"
	"time"
)

// The recurring payments API works with the real clock: days are the 5th of a month, counted from this one.

func seriesPath(id int64) string { return fmt.Sprintf("/api/series/%d", id) }

func fifth(months int) string {
	now := time.Now()
	return time.Date(now.Year(), now.Month()+time.Month(months), 5, 0, 0, 0, 0, time.UTC).Format(time.DateOnly)
}

type seriesBody struct {
	ID       int64
	Name     string
	Kind     string
	Every    string
	Next     string
	Amount   int64
	Varies   bool
	Payday   bool
	Since    string
	Missing  string
	Ended    string
	Category int64
	Last     *struct {
		Date   string
		Amount int64
	}
	Change *struct {
		Kind     string
		From, To int64
		Last     string
	}
}

type dueBody struct {
	Key    string
	Series int64
	Debt   int64
	Name   string
	Date   string
	Amount int64
	State  string
	Paid   *struct {
		Date   string
		Amount int64
	}
}

type seriesOverviewBody struct {
	Today       string
	Month       string
	Months      []string
	Dues        []dueBody
	Series      []seriesBody
	Suggestions []struct {
		Key, Name, Kind string
		Every           string
		Amount          int64
		Payments        []struct{ Date string }
	}
}

type seriesTransaction struct {
	transactionBody
	Series     int64
	SeriesBy   string
	SeriesRule int64
}

type seriesDetailsBody struct {
	Series   seriesBody
	Payments []seriesTransaction
	Rules    []ruleBody
}

func seriesFields(name string, amount int64) obj {
	return obj{"name": name, "kind": "out", "every": "month", "next": fifth(1), "amount": amount, "varies": false}
}

func (c *client) seriesOverview(query string) seriesOverviewBody {
	c.app.t.Helper()
	var out seriesOverviewBody
	c.do(http.MethodGet, "/api/series"+query, nil).want(http.StatusOK).decode(&out)
	return out
}

func (c *client) seriesDetails(id int64) seriesDetailsBody {
	c.app.t.Helper()
	var out seriesDetailsBody
	c.do(http.MethodGet, seriesPath(id), nil).want(http.StatusOK).decode(&out)
	return out
}

// addSeries makes a recurring payment and returns its id.
func (c *client) addSeries(body obj) (int64, doneBody) {
	c.app.t.Helper()
	done := c.doneOfStatus(http.MethodPost, "/api/series", body, http.StatusCreated)
	var out seriesOverviewBody
	c.do(http.MethodGet, "/api/series", nil).want(http.StatusOK).decode(&out)
	var id int64
	for _, s := range out.Series {
		id = max(id, s.ID)
	}
	return id, done
}

func (c *client) doneOfStatus(method, path string, body any, status int) doneBody {
	c.app.t.Helper()
	var out doneBody
	c.do(method, path, body).want(status).decode(&out)
	return out
}

func (c *client) undo(done doneBody) {
	c.app.t.Helper()
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
}

// monthlyPayments writes n payments of one name on the 5th of the last n months.
func (w debtWorld) monthlyPayments(n int, amount int64, who string) []int64 {
	w.app.t.Helper()
	var ids []int64
	for i := n; i >= 1; i-- {
		ids = append(ids, w.pay(fifth(-i), -amount, who, "monthly"))
	}
	return ids
}

func TestSeriesWithWordsFindsItsPayments(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	ids := w.monthlyPayments(4, 12_00, "Northern Mobile")
	shop := w.pay(fifth(-1), -7_00, "Corner Shop", "bread")

	id, done := c.addSeries(withWords(seriesFields("Phone", 12_00), "Northern Mobile"))
	if done.Undo == 0 || done.Changed != 4 {
		t.Fatalf("done %+v", done)
	}
	d := c.seriesDetails(id)
	if d.Series.Name != "Phone" || d.Series.Since != fifth(-4) || d.Series.Last == nil || d.Series.Last.Amount != 12_00 || len(d.Payments) != 4 {
		t.Fatalf("details %+v", d)
	}
	for _, p := range d.Payments {
		if p.Series != id || p.SeriesBy != "rule" || p.SeriesRule == 0 {
			t.Fatalf("payment %+v", p)
		}
	}
	if len(d.Rules) != 1 || d.Rules[0].Payments != 4 || d.Rules[0].Last != fifth(-1) {
		t.Fatalf("rules %+v", d.Rules)
	}
	if got := c.debtPayments(fmt.Sprintf("?series=%d&month=%s", id, fifth(-1)[:7])); got.Count != 1 || got.Transactions[0].ID != ids[3] {
		t.Fatalf("filtered %+v", got)
	}
	// The shop payment is not one of it, and the payment keeps what it is (a rule about series gives no category).
	for _, p := range c.debtPayments("?month=" + fifth(-1)[:7]).Transactions {
		if p.ID == shop && p.Category != 0 {
			t.Fatalf("shop %+v", p)
		}
	}

	// Next month it is due, and this month's has been paid (or is not late yet).
	o := c.seriesOverview("?month=" + fifth(-1)[:7])
	if len(o.Dues) != 1 || o.Dues[0].State != "paid" || o.Dues[0].Paid == nil || o.Dues[0].Paid.Amount != 12_00 || o.Dues[0].Series != id {
		t.Fatalf("dues %+v", o.Dues)
	}
	if len(o.Months) == 0 || o.Today != time.Now().Format(time.DateOnly) {
		t.Fatalf("overview %+v", o)
	}

	// The undo takes the recurring payment and its rule away, and the payments are free.
	c.undo(done)
	if o := c.seriesOverview(""); len(o.Series) != 0 {
		t.Fatalf("after undo %+v", o.Series)
	}
	if got := c.debtPayments("?month=" + fifth(-1)[:7]); got.Count == 0 {
		t.Fatalf("payments gone: %+v", got)
	}
}

func withWords(body obj, words string) obj {
	body["words"] = words
	return body
}

func TestSeriesSuggestionsAreAcceptedOrDismissed(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	// Only what still comes is suggested, so the newest payment is the last 5th that has been.
	last := 0
	if time.Now().Day() < 5 {
		last = -1
	}
	for i := last - 4; i <= last; i++ {
		w.pay(fifth(i), -9_99, "Fit Club", "monthly")
		w.pay(fifth(i), -14_50, "Streaming Plus", "monthly")
	}
	w.pay(fifth(-1), -3_00, "Corner Shop", "bread") // one payment is no pattern

	o := c.seriesOverview("")
	if len(o.Suggestions) != 2 {
		t.Fatalf("suggestions %+v", o.Suggestions)
	}
	for _, s := range o.Suggestions {
		if s.Every != "month" || s.Kind != "out" || len(s.Payments) != 5 {
			t.Fatalf("suggestion %+v", s)
		}
	}
	accepted := c.doneOf(http.MethodPost, "/api/series/suggestions/accept", obj{"key": "Fit Club", "name": "Gym"})
	if accepted.Changed != 5 {
		t.Fatalf("accepted %+v", accepted)
	}
	c.doneOf(http.MethodPost, "/api/series/suggestions/dismiss", obj{"key": "Streaming Plus"})
	o = c.seriesOverview("")
	if len(o.Series) != 1 || o.Series[0].Name != "Gym" || o.Series[0].Amount != 9_99 || len(o.Suggestions) != 0 {
		t.Fatalf("after %+v", o)
	}
	c.do(http.MethodPost, "/api/series/suggestions/accept", obj{"key": "Nobody"}).want(http.StatusNotFound)
}

func TestSeriesByHandAndByTheGuess(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	ids := w.monthlyPayments(3, 40_00, "Water Works")
	other := w.pay(fifth(-2), -40_00, "Somebody Else", "gift")

	var guess struct {
		Payments []struct{ Date string }
		Pattern  *struct {
			Every  string
			Amount int64
		}
	}
	c.do(http.MethodPost, "/api/series/guess", obj{"payment": ids[2], "conditions": []obj{who("Water Works")}}).want(http.StatusOK).decode(&guess)
	if len(guess.Payments) != 3 || guess.Pattern == nil || guess.Pattern.Every != "month" || guess.Pattern.Amount != 40_00 {
		t.Fatalf("guess %+v", guess)
	}

	// One payment by hand into a new recurring payment, without a rule.
	made := c.doneOf(http.MethodPut, transactionPath(other)+"/series", obj{"new": seriesFields("Gift", 40_00)})
	if made.Changed != 1 {
		t.Fatalf("made %+v", made)
	}
	o := c.seriesOverview("")
	if len(o.Series) != 1 {
		t.Fatalf("series %+v", o.Series)
	}
	gift := o.Series[0].ID
	if d := c.seriesDetails(gift); len(d.Payments) != 1 || d.Payments[0].SeriesBy != "manual" || len(d.Rules) != 0 {
		t.Fatalf("gift %+v", d)
	}

	// The others, with a rule, into the same one: the manual one stays manual.
	into := c.doneOf(http.MethodPut, transactionPath(ids[0])+"/series", obj{"series": gift, "conditions": []obj{who("Water Works")}})
	if into.Changed != 3 {
		t.Fatalf("into %+v", into)
	}
	d := c.seriesDetails(gift)
	if len(d.Payments) != 4 || len(d.Rules) != 1 {
		t.Fatalf("details %+v", d)
	}
	manual := 0
	for _, p := range d.Payments {
		if p.SeriesBy == "manual" {
			manual++
		}
	}
	if manual != 1 {
		t.Fatalf("manual %d in %+v", manual, d.Payments)
	}

	// Taking one out is manual too: the rule leaves it alone from now on.
	out := c.doneOf(http.MethodDelete, transactionPath(ids[2])+"/series", nil)
	if out.Changed != 1 || len(c.seriesDetails(gift).Payments) != 3 {
		t.Fatalf("out %+v", out)
	}
	c.undo(out)
	if len(c.seriesDetails(gift).Payments) != 4 {
		t.Fatal("undo did not bring it back")
	}

	// Deleting a rule: its payments stay, as by hand.
	rule := d.Rules[0].ID
	c.do(http.MethodDelete, rulePath(rule), nil).want(http.StatusOK)
	d = c.seriesDetails(gift)
	if len(d.Payments) != 4 || len(d.Rules) != 0 {
		t.Fatalf("after the rule %+v", d)
	}
	for _, p := range d.Payments {
		if p.SeriesBy != "manual" || p.SeriesRule != 0 {
			t.Fatalf("payment %+v", p)
		}
	}
}

func TestSeriesChangesAreAnswered(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	w.monthlyPayments(3, 10_00, "Cloud Space")
	w.pay(fifth(-1), -15_00, "Cloud Space", "new price") // a second one on the same day is another payment
	id, _ := c.addSeries(withWords(seriesFields("Cloud", 10_00), "Cloud Space"))
	// The first payment of the month before has another amount than expected: a change of price.
	s := c.seriesDetails(id).Series
	if s.Change == nil || s.Change.Kind != "price" || s.Change.From != 10_00 || s.Change.To != 15_00 {
		t.Fatalf("change %+v", s)
	}
	c.doneOf(http.MethodPost, seriesPath(id)+"/answer", obj{"answer": "accept"})
	s = c.seriesDetails(id).Series
	if s.Change != nil || s.Amount != 15_00 {
		t.Fatalf("accepted %+v", s)
	}
	c.do(http.MethodPost, seriesPath(id)+"/answer", obj{"answer": "nonsense"}).want(http.StatusUnprocessableEntity)

	// Ending it, and bringing it back.
	ended := c.doneOf(http.MethodPut, seriesPath(id)+"/ended", obj{"ended": true})
	if got := c.seriesDetails(id).Series; got.Ended == "" {
		t.Fatalf("ended %+v", got)
	}
	c.undo(ended)
	if got := c.seriesDetails(id).Series; got.Ended != "" {
		t.Fatalf("not ended %+v", got)
	}
}

func TestSeriesStopped(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	for i := 6; i >= 4; i-- {
		w.pay(fifth(-i), -20_00, "Old Magazine", "monthly")
	}
	id, _ := c.addSeries(withWords(seriesFields("Magazine", 20_00), "Old Magazine"))
	s := c.seriesDetails(id).Series
	if s.Change == nil || s.Change.Kind != "stopped" || s.Change.Last != fifth(-4) {
		t.Fatalf("stopped %+v", s)
	}
	c.doneOf(http.MethodPost, seriesPath(id)+"/answer", obj{"answer": "ended"})
	if s := c.seriesDetails(id).Series; s.Change != nil || s.Ended == "" {
		t.Fatalf("answered %+v", s)
	}
}

func TestSeriesSkipAndLate(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	w.monthlyPayments(3, 30_00, "Gas Company") // the last one a month ago, the one of this month never came
	body := seriesFields("Gas", 30_00)
	body["next"] = fifth(0)
	body["words"] = "Gas Company"
	id, _ := c.addSeries(body)
	s := c.seriesDetails(id).Series
	late := time.Now().Day() > 5+3
	if late && s.Missing != fifth(0) {
		t.Fatalf("missing %+v", s)
	}
	if !late {
		t.Skip("early in the month: the payment is not late yet")
	}
	o := c.seriesOverview("")
	var due dueBody
	for _, x := range o.Dues {
		if x.Series == id {
			due = x
		}
	}
	if due.State != "late" {
		t.Fatalf("dues %+v", o.Dues)
	}
	c.doneOf(http.MethodPost, seriesPath(id)+"/skip", nil)
	if s := c.seriesDetails(id).Series; s.Missing != "" {
		t.Fatalf("skipped %+v", s)
	}
}

func TestSeriesPaydayIsOne(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	a := seriesFields("Salary", 1500_00)
	a["kind"], a["payday"] = "in", true
	first, _ := c.addSeries(a)
	b := seriesFields("Benefit", 100_00)
	b["kind"], b["payday"] = "in", true
	second, _ := c.addSeries(b)
	if c.seriesDetails(first).Series.Payday || !c.seriesDetails(second).Series.Payday {
		t.Fatal("only the last one that said so is the payday")
	}
	// A payday is income.
	bad := seriesFields("Rent", 500_00)
	bad["payday"] = true
	c.do(http.MethodPost, "/api/series", bad).want(http.StatusUnprocessableEntity)
	_ = w
}

func TestSeriesValidation(t *testing.T) {
	c := newDebtWorld(t).c
	for name, mutate := range map[string]func(obj){
		"amount":  func(b obj) { b["amount"] = 0 },
		"name":    func(b obj) { b["name"] = "" },
		"every":   func(b obj) { b["every"] = "daily" },
		"kind":    func(b obj) { b["kind"] = "sideways" },
		"next":    func(b obj) { b["next"] = "tomorrow" },
		"account": func(b obj) { b["account"] = 999999 },
	} {
		body := seriesFields("Thing", 5_00)
		mutate(body)
		if res := c.do(http.MethodPost, "/api/series", body); res.Code < 400 {
			t.Errorf("%s: %d, want an error", name, res.Code)
		}
	}
}

func TestSeriesDeleteKeepsPayments(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	ids := w.monthlyPayments(3, 25_00, "Bin Collection")
	id, _ := c.addSeries(withWords(seriesFields("Bins", 25_00), "Bin Collection"))
	done := c.doneOf(http.MethodDelete, seriesPath(id), nil)
	if o := c.seriesOverview(""); len(o.Series) != 0 {
		t.Fatalf("series %+v", o.Series)
	}
	for _, p := range c.debtPayments("?month=" + fifth(-1)[:7]).Transactions {
		if p.ID == ids[2] && p.Amount != -25_00 {
			t.Fatalf("payment %+v", p)
		}
	}
	if got := c.do(http.MethodGet, "/api/rules", nil).want(http.StatusOK).Body.String(); got != "[]\n" && got != "[]" {
		t.Logf("rules: %s", got)
	}
	c.undo(done)
	if d := c.seriesDetails(id); len(d.Payments) != 3 || len(d.Rules) != 1 {
		t.Fatalf("after undo %+v", d)
	}
}

func TestSeriesRulesAreRulesToo(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	w.monthlyPayments(4, 18_00, "Bike Club")
	var preview struct {
		Matches []struct{ Group string }
		Pattern *struct {
			Every  string
			Amount int64
		}
	}
	draft := obj{"conditions": []obj{who("Bike Club")}, "series": obj{"name": "Bike"}}
	c.do(http.MethodPost, "/api/rules/preview", obj{"conditions": draft["conditions"], "series": draft["series"]}).want(http.StatusOK).decode(&preview)
	if len(preview.Matches) != 4 || preview.Matches[0].Group != "change" || preview.Pattern == nil || preview.Pattern.Every != "month" {
		t.Fatalf("preview %+v", preview)
	}
	done := c.saveRule(0, draft)
	if done.Rule == 0 || done.Changed != 4 {
		t.Fatalf("done %+v", done)
	}
	o := c.seriesOverview("")
	if len(o.Series) != 1 || o.Series[0].Name != "Bike" || o.Series[0].Amount != 18_00 {
		t.Fatalf("series %+v", o.Series)
	}
	// A new payment of an import is joined by the rule at once; a rule needs a name or a series for a new one.
	c.do(http.MethodPost, "/api/rules", obj{"conditions": draft["conditions"], "series": obj{}}).want(http.StatusUnprocessableEntity)
	// Both a category and a series is no rule.
	c.do(http.MethodPost, "/api/rules", obj{"conditions": draft["conditions"], "series": obj{"id": o.Series[0].ID}, "category": 1}).want(http.StatusUnprocessableEntity)
	c.undo(done)
	if o := c.seriesOverview(""); len(o.Series) != 0 {
		t.Fatalf("after undo %+v", o.Series)
	}
}

func TestSeriesInTheMonthWithDebts(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	c.addDebt(debtFields("Car loan", ""))
	o := c.seriesOverview("")
	found := false
	for _, d := range o.Dues {
		if d.Debt != 0 && d.Name == "Car loan" && d.Amount == 100_00 {
			found = true
		}
	}
	if !found {
		t.Fatalf("a debt is in the month by itself: %+v", o.Dues)
	}
	c.do(http.MethodGet, "/api/series?month=2026-13", nil).want(http.StatusUnprocessableEntity)
}

func TestSeriesAreOfOneHousehold(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	ids := w.monthlyPayments(3, 12_00, "Northern Mobile")
	id, _ := c.addSeries(withWords(seriesFields("Phone", 12_00), "Northern Mobile"))
	strangerApp := w.app.otherHousehold()

	if o := strangerApp.seriesOverview(""); len(o.Series) != 0 || len(o.Dues) != 0 || len(o.Suggestions) != 0 {
		t.Fatalf("the other household sees %+v", o)
	}
	for _, call := range []struct{ method, path string }{
		{http.MethodGet, seriesPath(id)},
		{http.MethodDelete, seriesPath(id)},
		{http.MethodPost, seriesPath(id) + "/answer"},
		{http.MethodPut, seriesPath(id) + "/ended"},
		{http.MethodPost, seriesPath(id) + "/skip"},
	} {
		var body any
		switch {
		case call.method == http.MethodPost && call.path == seriesPath(id)+"/answer":
			body = obj{"answer": "accept"}
		case call.method == http.MethodPut:
			body = obj{"ended": true}
		}
		strangerApp.do(call.method, call.path, body).want(http.StatusNotFound)
	}
	strangerApp.do(http.MethodPut, seriesPath(id), seriesFields("Mine now", 1_00)).want(http.StatusNotFound)
	// A payment of the first household cannot be joined to, or taken from, a recurring payment by the other.
	strangerApp.do(http.MethodPut, transactionPath(ids[0])+"/series", obj{"series": id}).want(http.StatusNotFound)
	strangerApp.do(http.MethodDelete, transactionPath(ids[0])+"/series", nil).want(http.StatusNotFound)
	strangerApp.do(http.MethodPost, "/api/series/guess", obj{"payment": ids[0], "conditions": []obj{who("Northern")}}).want(http.StatusNotFound)
	// Nor can a rule or a recurring payment of its own point to one of the first.
	strangerApp.do(http.MethodPost, "/api/rules", obj{"conditions": []obj{who("Northern")}, "series": obj{"id": id}}).want(http.StatusNotFound)
	strangerApp.do(http.MethodPost, "/api/series", withWords(seriesFields("Theirs", 1_00), "Northern")).want(http.StatusCreated)
	// Nothing changed for the first household.
	if d := c.seriesDetails(id); d.Series.Name != "Phone" || len(d.Payments) != 3 || d.Series.Ended != "" {
		t.Fatalf("details %+v", d)
	}
	strangerApp.do(http.MethodGet, "/api/transactions?series="+fmt.Sprint(id), nil).want(http.StatusOK)
}
