package server

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

// The debts API works with the real clock: days are given as a distance from today.

func debtDay(offset int) string { return time.Now().AddDate(0, 0, offset).Format(time.DateOnly) }

// nextMonth is the first month that has not begun yet: "2026-12".
func nextMonth() string {
	now := time.Now()
	return time.Date(now.Year(), now.Month()+1, 1, 0, 0, 0, 0, time.UTC).Format("2006-01")
}

type debtBody struct {
	ID        int64
	Name      string
	Kind      string
	Lender    string
	Reference string
	Balance   int64
	AsOf      string
	Rate      int64
	Payment   int64
	Day       int64
	Left      int64
	Closed    string
	Interest  struct{ Year, Total int64 }
	Next      *struct {
		Date   string
		Amount int64
	}
	Missing string
}

type courseBody struct {
	Free     string
	Interest int64
	Months   []struct {
		Month string
		Left  map[string]int64
	}
}

type overviewBody struct {
	Today string
	Debts []debtBody
	Plan  struct {
		Strategy string
		Extra    int64
		Debt     int64
	}
	Payoff struct {
		Plan, Baseline courseBody
		Strategies     map[string]struct {
			Free     string
			Interest int64
		}
	}
	Past     []struct{ Month string }
	Progress *struct{ Since string }
	Unknown  []struct {
		Reference, Lender string
		Payments          int64
		Last              string
	}
}

type instalmentBody struct {
	ID                       int64
	Date                     string
	Principal, Interest, Fee int64
	Left                     int64
	State                    string
}

type debtDetailsBody struct {
	Debt     debtBody
	Schedule []instalmentBody
	Payments []struct {
		Transaction debtTransaction
		Due         string
		Extra       bool
	}
	Past   []struct{ Month string }
	Course courseBody
	Rules  []int64
}

type debtTransaction struct {
	transactionBody
	Debt *struct{ ID, Interest int64 }
}

type debtPage struct {
	Transactions []debtTransaction
	Count        int64
	Summary      struct {
		Spent int64
		Parts []struct {
			Category int64
			Debts    bool
			Amount   int64
		}
	}
}

type scheduleReadingBody struct {
	Settings obj
	Cells    [][]string
	Lines    []struct {
		Line                     int
		Status                   string
		Date                     string
		Principal, Interest, Fee int64
		Problem                  string
	}
	Terms *struct {
		Balance, Rate, Payment int64
		Day                    int
		Last                   string
	}
}

func debtPath(id int64) string { return fmt.Sprintf("/api/debts/%d", id) }

func (c *client) overview() overviewBody {
	c.app.t.Helper()
	var out overviewBody
	c.do(http.MethodGet, "/api/debts", nil).want(http.StatusOK).decode(&out)
	return out
}

func (c *client) debtDetails(id int64) debtDetailsBody {
	c.app.t.Helper()
	var out debtDetailsBody
	c.do(http.MethodGet, debtPath(id), nil).want(http.StatusOK).decode(&out)
	return out
}

func (c *client) debtPayments(query string) debtPage {
	c.app.t.Helper()
	var out debtPage
	c.do(http.MethodGet, "/api/transactions"+query, nil).want(http.StatusOK).decode(&out)
	return out
}

// debtFields is a debt as the form sends it: 1000.00 left, 12% a year, 100.00 a month.
func debtFields(name, reference string) obj {
	return obj{
		"name": name, "kind": "loan", "lender": "Northern Credit", "reference": reference,
		"balance": 1000_00, "asOf": debtDay(-40), "rate": 1200, "payment": 100_00, "day": 15,
	}
}

func (c *client) addDebt(body obj) int64 {
	c.app.t.Helper()
	var out struct{ ID int64 }
	c.do(http.MethodPost, "/api/debts", body).want(http.StatusCreated).decode(&out)
	if out.ID == 0 {
		c.app.t.Fatal("no id of the debt")
	}
	return out.ID
}

func (c *client) doneOf(method, path string, body any) doneBody {
	c.app.t.Helper()
	var out doneBody
	c.do(method, path, body).want(http.StatusOK).decode(&out)
	return out
}

// pay writes a payment in an account without a statement, the way an import would.
func (a *testApp) pay(account int64, day string, amount int64, who, description string) int64 {
	a.t.Helper()
	n := a.queryInt("SELECT COUNT(*) FROM transactions")
	a.exec(`INSERT INTO transactions (household_id, account_id, booked_on, amount, counterparty, description, external_id)
		SELECT household_id, id, ?, ?, ?, ?, ? FROM accounts WHERE id = ?`,
		day, amount, who, description, fmt.Sprintf("test-%d", n+1), account)
	return a.queryInt("SELECT MAX(id) FROM transactions")
}

type debtWorld struct {
	app     *testApp
	c       *client
	account int64
}

func newDebtWorld(t *testing.T) debtWorld {
	t.Helper()
	app := newTestApp(t)
	c := app.setUp()
	account := c.addAccount(newAccount(c.person("Anna").ID, "Swedbank", "checking", ""))
	return debtWorld{app: app, c: c, account: account}
}

func (w debtWorld) pay(day string, amount int64, who, description string) int64 {
	w.app.t.Helper()
	return w.app.pay(w.account, day, amount, who, description)
}

// A schedule of n monthly instalments from next month, 175.00 + 37.00 each, with the balance before each.
func debtSchedule(n int) []byte {
	now := time.Now()
	var b strings.Builder
	b.WriteString("Date;Balance;Principal;Interest\n")
	left := int64(740000)
	for i := range n {
		due := time.Date(now.Year(), now.Month()+time.Month(1+i), 15, 0, 0, 0, 0, time.UTC)
		principal := int64(17500 + 100*i)
		fmt.Fprintf(&b, "%s;%d,%02d;%d,%02d;37,00\n", due.Format("02.01.2006"), left/100, left%100, principal/100, principal%100)
		left -= principal
	}
	return []byte(b.String())
}

func TestDebtsCreateListAndChange(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	if o := c.overview(); len(o.Debts) != 0 || len(o.Unknown) != 0 || o.Plan.Strategy != "rate" || o.Progress != nil {
		t.Fatalf("empty overview %+v", o)
	}
	if raw := c.do(http.MethodGet, "/api/debts", nil).Body.String(); strings.Contains(raw, "null") {
		t.Fatalf("a list is null: %s", raw)
	}

	id := c.addDebt(debtFields("Car loan", ""))
	// Something paid before the day of the balance is already in it; a payment after it makes the debt smaller.
	before := w.pay(debtDay(-50), -50_00, "Northern Credit", "old")
	first := w.pay(debtDay(-20), -300_00, "Northern Credit", "instalment")
	second := w.pay(debtDay(-5), -100_00, "Northern Credit", "instalment")
	for _, p := range []struct{ id, interest int64 }{{before, 0}, {first, 0}, {second, 10_00}} {
		c.doneOf(http.MethodPut, transactionPath(p.id)+"/debt", obj{"id": id, "interest": p.interest})
	}
	o := c.overview()
	if len(o.Debts) != 1 {
		t.Fatalf("overview %+v", o)
	}
	d := o.Debts[0]
	if d.ID != id || d.Name != "Car loan" || d.Left != 1000_00-300_00-90_00 || d.Interest.Total != 10_00 || d.Closed != "" || d.Next == nil {
		t.Fatalf("debt %+v", d)
	}
	if o.Payoff.Plan.Free == "" || len(o.Payoff.Plan.Months) == 0 || len(o.Payoff.Strategies) != 3 || o.Payoff.Baseline.Interest == 0 {
		t.Fatalf("payoff %+v", o.Payoff)
	}
	// Optional texts may be left out.
	body := debtFields("Phone", "")
	delete(body, "lender")
	delete(body, "reference")
	c.addDebt(body)

	details := c.debtDetails(id)
	if details.Debt.Left != d.Left || len(details.Payments) != 3 || len(details.Schedule) != 0 || details.Rules == nil {
		t.Fatalf("details %+v", details)
	}
	if details.Payments[0].Transaction.ID != second || details.Payments[0].Transaction.Debt == nil || details.Payments[0].Transaction.Debt.Interest != 10_00 {
		t.Fatalf("newest payment %+v", details.Payments[0])
	}

	changed := debtFields("Car loan 2", "QL-9032")
	changed["balance"] = 2000_00
	c.do(http.MethodPut, debtPath(id), changed).want(http.StatusNoContent)
	if got := c.debtDetails(id).Debt; got.Name != "Car loan 2" || got.Reference != "QL-9032" || got.Left != 2000_00-300_00-90_00 {
		t.Fatalf("changed %+v", got)
	}

	// Close and open again with the undo.
	done := c.doneOf(http.MethodPut, debtPath(id)+"/closed", obj{"closed": true})
	if done.Undo == 0 {
		t.Fatalf("done %+v", done)
	}
	if got := c.debtDetails(id).Debt; got.Closed != debtDay(0) || got.Left != 0 {
		t.Fatalf("closed %+v", got)
	}
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
	if got := c.debtDetails(id).Debt; got.Closed != "" || got.Left == 0 {
		t.Fatalf("opened again %+v", got)
	}

	// Delete: the payments are nothing again and the rule is gone; the undo brings everything back.
	rule := c.saveRule(0, obj{"conditions": []obj{who("Northern")}, "debt": obj{"debt": id, "part": "principal"}})
	if rule.Rule == 0 {
		t.Fatalf("rule %+v", rule)
	}
	if got := c.debtPayments("?month=all&debt=" + fmt.Sprint(id)); got.Count != 3 {
		t.Fatalf("payments of the debt %d", got.Count)
	}
	done = c.doneOf(http.MethodDelete, debtPath(id), nil)
	if done.Undo == 0 {
		t.Fatalf("done %+v", done)
	}
	c.do(http.MethodGet, debtPath(id), nil).want(http.StatusNotFound)
	if got := c.debtPayments("?month=all&debt=" + fmt.Sprint(id)); got.Count != 0 {
		t.Fatalf("payments of a deleted debt %d", got.Count)
	}
	if len(c.rules()) != 0 || len(c.overview().Debts) != 1 {
		t.Fatalf("rules %+v", c.rules())
	}
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
	if got := c.debtDetails(id); got.Debt.Name != "Car loan 2" || len(got.Payments) != 3 {
		t.Fatalf("restored %+v", got)
	}
	if got := c.debtPayments("?month=all&debt=" + fmt.Sprint(id)); got.Count != 3 {
		t.Fatalf("payments after the undo %d", got.Count)
	}
	if rules := c.rules(); len(rules) != 1 || rules[0].ID != rule.Rule {
		t.Fatalf("rules after the undo %+v", rules)
	}
}

func TestDebtPaymentsAreMarkedByHandAndByRule(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	id := c.addDebt(debtFields("Car loan", ""))
	day := debtDay(-3)
	month := day[:7]
	byRule := w.pay(day, -120_00, "Northern Credit", "instalment")
	byHand := w.pay(day, -80_00, "Friend", "paid for the loan")
	other := w.pay(day, -7_00, "Corner Shop", "bread")
	c.saveRule(0, obj{"conditions": []obj{who("Northern")}, "debt": obj{"debt": id, "part": "principal"}})

	c.doneOf(http.MethodPut, transactionPath(byHand)+"/debt", obj{"id": id, "interest": 5_00})
	page := c.debtPayments("?month=" + month)
	debtsPart := 0
	for _, p := range page.Summary.Parts {
		if p.Debts {
			debtsPart++
			if p.Amount != 200_00 {
				t.Fatalf("debts part %d, want 200.00", p.Amount)
			}
		}
	}
	if debtsPart != 1 {
		t.Fatalf("summary %+v", page.Summary)
	}
	for _, x := range page.Transactions {
		if x.ID == other && (x.Debt != nil || x.Category != 0) {
			t.Fatalf("a shop payment %+v", x)
		}
	}
	for _, q := range []string{"?month=" + month + "&kind=debt", "?month=" + month + "&debt=" + fmt.Sprint(id)} {
		if got := c.debtPayments(q); got.Count != 2 {
			t.Fatalf("%s: %d payments", q, got.Count)
		}
	}
	rated := c.debtPayments("?month=" + month + "&kind=debt")
	for _, x := range rated.Transactions {
		switch x.ID {
		case byRule:
			if x.By != "rule" || x.Debt == nil || x.Debt.ID != id || x.Debt.Interest != 0 {
				t.Fatalf("by rule %+v", x)
			}
		case byHand:
			if x.By != "manual" || x.Debt == nil || x.Debt.Interest != 5_00 {
				t.Fatalf("by hand %+v", x)
			}
		default:
			t.Fatalf("unexpected %+v", x)
		}
	}

	// A payment that is taken out stays out, also when the rules run again.
	c.doneOf(http.MethodDelete, transactionPath(byRule)+"/debt", nil)
	c.doneOf(http.MethodPost, "/api/rules/apply", nil)
	got := c.debtPayments("?month=" + month + "&kind=debt")
	if got.Count != 1 || got.Transactions[0].ID != byHand {
		t.Fatalf("after taking one out: %+v", got.Transactions)
	}
	for _, x := range c.debtPayments("?month=" + month).Transactions {
		if x.ID == byRule && (x.Debt != nil || x.By != "manual") {
			t.Fatalf("taken out %+v", x)
		}
	}
	// A payment that pays no debt cannot be taken out.
	c.do(http.MethodDelete, transactionPath(other)+"/debt", nil).wantError(http.StatusConflict, "error.not_debt_payment")
	// More interest than the payment is not possible.
	c.do(http.MethodPut, transactionPath(other)+"/debt", obj{"id": id, "interest": 8_00}).want(http.StatusUnprocessableEntity)
}

func TestRulesByContractNumber(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	rule := c.saveRule(0, obj{
		"conditions": []obj{{"kind": "text", "place": "any", "fit": "contains", "words": []string{"loan"}}},
		"debt":       obj{"part": "principal"},
	})
	known1 := w.pay(debtDay(-9), -120_00, "Northern Credit", "Loan QL-9032, principal")
	known2 := w.pay(debtDay(-8), -10_00, "Northern Credit", "Loan QL-9032, interest")
	w.pay(debtDay(-7), -50_00, "Other Bank", "Loan ZZ-1111")
	c.doneOf(http.MethodPost, "/api/rules/apply", nil)

	o := c.overview()
	if len(o.Debts) != 0 || len(o.Unknown) != 2 {
		t.Fatalf("unknown loans %+v", o.Unknown)
	}
	for _, u := range o.Unknown {
		switch u.Reference {
		case "QL-9032":
			if u.Payments != 2 || u.Lender != "Northern Credit" || u.Last != debtDay(-8) {
				t.Fatalf("unknown %+v", u)
			}
		case "ZZ-1111":
			if u.Payments != 1 || u.Lender != "Other Bank" {
				t.Fatalf("unknown %+v", u)
			}
		default:
			t.Fatalf("unknown %+v", u)
		}
	}

	// A debt with the number makes the payments its own.
	id := c.addDebt(debtFields("Car loan", "QL-9032"))
	got := c.debtPayments("?month=all&kind=debt")
	if got.Count != 2 {
		t.Fatalf("payments of debts %+v", got.Transactions)
	}
	for _, x := range got.Transactions {
		if (x.ID != known1 && x.ID != known2) || x.Debt == nil || x.Debt.ID != id || x.By != "rule" || x.Rule != rule.Rule {
			t.Fatalf("payment %+v", x)
		}
	}
	o = c.overview()
	if len(o.Unknown) != 1 || o.Unknown[0].Reference != "ZZ-1111" {
		t.Fatalf("unknown after %+v", o.Unknown)
	}
	if details := c.debtDetails(id); len(details.Rules) != 1 || details.Rules[0] != rule.Rule || len(details.Payments) != 2 {
		t.Fatalf("details %+v", details)
	}
}

func TestDebtPlanIsSavedNotPreviewed(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	id := c.addDebt(debtFields("Car loan", ""))
	plans := func() int64 { return w.app.queryInt("SELECT COUNT(*) FROM debt_plans") }

	var plain, lump struct {
		Plan       courseBody
		Baseline   courseBody
		Strategies map[string]struct{ Interest int64 }
	}
	plan := obj{"strategy": "size", "extra": 50_00}
	for range 2 {
		c.do(http.MethodPost, "/api/debts/preview", obj{"plan": plan}).want(http.StatusOK).decode(&plain)
	}
	c.do(http.MethodPost, "/api/debts/preview", obj{"plan": plan, "once": obj{"month": nextMonth(), "amount": 300_00}}).want(http.StatusOK).decode(&lump)
	if plans() != 0 || c.overview().Plan.Strategy != "rate" {
		t.Fatalf("a preview saved a plan (%d)", plans())
	}
	if plain.Plan.Free == "" || lump.Plan.Interest >= plain.Plan.Interest || plain.Baseline.Interest <= plain.Plan.Interest {
		t.Fatalf("preview %+v, with one more payment %+v", plain, lump)
	}

	c.do(http.MethodPut, "/api/debts/plan", plan).want(http.StatusNoContent)
	if plans() != 1 {
		t.Fatalf("plans %d, want 1", plans())
	}
	if o := c.overview(); o.Plan.Strategy != "size" || o.Plan.Extra != 50_00 || o.Progress != nil {
		t.Fatalf("plan %+v", o.Plan)
	}
	// The same plan again is not a new one.
	c.do(http.MethodPut, "/api/debts/plan", plan).want(http.StatusNoContent)
	if plans() != 1 {
		t.Fatalf("plans after saving the same %d, want 1", plans())
	}
	c.do(http.MethodPut, "/api/debts/plan", obj{"strategy": "one", "extra": 50_00, "debt": id}).want(http.StatusNoContent)
	if o := c.overview(); plans() != 2 || o.Plan.Strategy != "one" || o.Plan.Debt != id {
		t.Fatalf("plans %d, plan %+v", plans(), o.Plan)
	}
}

func TestDebtSchedule(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	id := c.addDebt(debtFields("Car loan", ""))
	file := debtSchedule(6)
	path := debtPath(id)

	var read scheduleReadingBody
	c.do(http.MethodPost, path+"/schedule/read", obj{"file": file}).want(http.StatusOK).decode(&read)
	if read.Settings["separator"] != ";" || read.Settings["decimal"] != "," || read.Settings["firstLine"] != float64(2) ||
		fmt.Sprint(read.Settings["columns"]) != "[date left principal interest]" {
		t.Fatalf("guess %+v", read.Settings)
	}
	if len(read.Lines) != 6 || len(read.Cells) != 7 || read.Terms == nil || read.Terms.Day != 15 || read.Terms.Payment != 212_00 {
		t.Fatalf("reading %+v", read)
	}
	for _, l := range read.Lines {
		if l.Status != "good" || l.Principal == 0 || l.Interest != 37_00 || l.Problem != "" {
			t.Fatalf("line %+v", l)
		}
	}
	if len(c.debtDetails(id).Schedule) != 0 {
		t.Fatal("reading saved a schedule")
	}
	// A line that cannot be read says why, in the language of the request.
	bad := append(append([]byte{}, file...), []byte("soon;1,00;1,00;1,00\n")...)
	var problem scheduleReadingBody
	c.do(http.MethodPost, path+"/schedule/read", obj{"file": bad, "settings": read.Settings}).want(http.StatusOK).decode(&problem)
	last := problem.Lines[len(problem.Lines)-1]
	if len(problem.Lines) != 7 || last.Status != "problem" || !strings.Contains(last.Problem, "soon") {
		t.Fatalf("problem line %+v", last)
	}
	c.do(http.MethodPost, path+"/schedule/read", obj{"file": []byte("   ")}).wantError(http.StatusUnprocessableEntity, "error.not_a_schedule")

	// Without a column for the date, nothing can be saved.
	columns := obj{"separator": ";", "firstLine": 2, "decimal": ",", "dates": "DD.MM.YYYY", "columns": []string{"ignore", "left", "principal", "interest"}}
	c.do(http.MethodPut, path+"/schedule", obj{"file": file, "settings": columns}).wantError(http.StatusUnprocessableEntity, "error.schedule_incomplete")

	c.do(http.MethodPut, path+"/schedule", obj{"file": file, "settings": read.Settings}).want(http.StatusNoContent)
	got := c.debtDetails(id)
	if len(got.Schedule) != 6 || got.Debt.Payment != read.Terms.Payment || got.Debt.Day != 15 || got.Debt.Rate != read.Terms.Rate ||
		got.Debt.Balance != read.Terms.Balance || got.Debt.Name != "Car loan" || got.Debt.Reference != "" {
		t.Fatalf("saved %+v, terms %+v", got, read.Terms)
	}
	// Saving again replaces the schedule.
	c.do(http.MethodPut, path+"/schedule", obj{"file": file, "settings": read.Settings}).want(http.StatusNoContent)
	if n := len(c.debtDetails(id).Schedule); n != 6 {
		t.Fatalf("schedule has %d instalments after saving twice", n)
	}

	// One instalment: change, add, delete with the undo.
	first := got.Schedule[0]
	c.do(http.MethodPut, path+"/instalments/"+fmt.Sprint(first.ID), obj{"date": first.Date, "principal": 180_00, "interest": 30_00, "fee": 2_00}).want(http.StatusNoContent)
	var added struct{ ID int64 }
	c.do(http.MethodPost, path+"/instalments", obj{"date": debtDay(400), "principal": 10_00, "interest": 1_00, "fee": 0}).want(http.StatusCreated).decode(&added)
	got = c.debtDetails(id)
	if len(got.Schedule) != 7 || got.Schedule[0].Principal != 180_00 || got.Schedule[0].Fee != 2_00 || got.Schedule[6].ID != added.ID {
		t.Fatalf("changed schedule %+v", got.Schedule)
	}
	done := c.doneOf(http.MethodDelete, path+"/instalments/"+fmt.Sprint(added.ID), nil)
	if n := len(c.debtDetails(id).Schedule); n != 6 || done.Undo == 0 {
		t.Fatalf("after deleting one: %d", n)
	}
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
	if n := len(c.debtDetails(id).Schedule); n != 7 {
		t.Fatalf("after the undo: %d", n)
	}
	done = c.doneOf(http.MethodDelete, path+"/instalments", nil)
	if n := len(c.debtDetails(id).Schedule); n != 0 || done.Undo == 0 {
		t.Fatalf("after clearing: %d", n)
	}
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
	if n := len(c.debtDetails(id).Schedule); n != 7 {
		t.Fatalf("after the undo of clearing: %d", n)
	}
	// An instalment of nothing is not one, and 0 is not the id of one.
	c.do(http.MethodPost, path+"/instalments", obj{"date": debtDay(10), "principal": 0, "interest": 0, "fee": 0}).want(http.StatusUnprocessableEntity)
	c.do(http.MethodDelete, path+"/instalments/0", nil).want(http.StatusNotFound)
	c.do(http.MethodDelete, path+"/instalments/999999", nil).want(http.StatusNotFound)
}

func TestDebtInvalidInput(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	id := c.addDebt(debtFields("Car loan", ""))
	for _, change := range map[string]obj{
		"kind":        {"kind": "pirate"},
		"day 0":       {"day": 0},
		"day 32":      {"day": 32},
		"balance":     {"balance": -1},
		"rate":        {"rate": 100_01},
		"payment":     {"payment": -1},
		"original":    {"original": -1},
		"no name":     {"name": ""},
		"blank name":  {"name": "   "},
		"not a date":  {"asOf": "yesterday"},
		"missing day": {"asOf": "2026-02-30"},
	} {
		body := with(debtFields("Car loan", ""), change)
		c.do(http.MethodPost, "/api/debts", body).want(http.StatusUnprocessableEntity)
		c.do(http.MethodPut, debtPath(id), body).want(http.StatusUnprocessableEntity)
	}
	if n := len(c.overview().Debts); n != 1 {
		t.Fatalf("%d debts after invalid ones", n)
	}
	c.do(http.MethodPost, "/api/debts", obj{"name": "x"}).want(http.StatusUnprocessableEntity)

	for _, plan := range []obj{
		{"strategy": "rate", "extra": -1},
		{"strategy": "luck", "extra": 0},
		{"strategy": "one", "extra": 0, "debt": id + 100},
	} {
		status := http.StatusUnprocessableEntity
		if plan["debt"] != nil {
			status = http.StatusNotFound
		}
		c.do(http.MethodPut, "/api/debts/plan", plan).want(status)
		c.do(http.MethodPost, "/api/debts/preview", obj{"plan": plan}).want(status)
	}
	plan := obj{"strategy": "rate", "extra": 0}
	c.do(http.MethodPost, "/api/debts/preview", obj{"plan": plan, "once": obj{"month": "2026-13", "amount": 1}}).want(http.StatusUnprocessableEntity)
	c.do(http.MethodPost, "/api/debts/preview", obj{"plan": plan, "once": obj{"month": "2026-05", "amount": -1}}).want(http.StatusUnprocessableEntity)
	c.do(http.MethodPost, "/api/debts/preview", obj{"plan": plan, "once": obj{"month": "2026-05", "amount": 0}}).want(http.StatusOK)
	// The paths of the plan are not taken for a debt.
	c.do(http.MethodGet, "/api/debts/plan", nil).want(http.StatusUnprocessableEntity)

	instalment := obj{"date": debtDay(10), "principal": 10_00, "interest": 1_00, "fee": 0}
	for _, change := range []obj{{"date": "soon"}, {"principal": -1}, {"fee": -1}} {
		c.do(http.MethodPost, debtPath(id)+"/instalments", with(instalment, change)).want(http.StatusUnprocessableEntity)
	}
}

// Everything a household has is invisible to another: 404, never 403.
func TestDebtsOfAnotherHousehold(t *testing.T) {
	w := newDebtWorld(t)
	c := w.c
	id := c.addDebt(debtFields("Car loan", "QL-9032"))
	file := debtSchedule(3)
	var read scheduleReadingBody
	c.do(http.MethodPost, debtPath(id)+"/schedule/read", obj{"file": file}).want(http.StatusOK).decode(&read)
	c.do(http.MethodPut, debtPath(id)+"/schedule", obj{"file": file, "settings": read.Settings}).want(http.StatusNoContent)
	instalment := c.debtDetails(id).Schedule[0]
	payment := w.pay(debtDay(-4), -100_00, "Northern Credit", "instalment")
	c.doneOf(http.MethodPut, transactionPath(payment)+"/debt", obj{"id": id, "interest": 1_00})
	c.saveRule(0, obj{"conditions": []obj{who("Northern")}, "debt": obj{"debt": id, "part": "both"}})

	other := w.app.otherHousehold()
	theirAccount := other.addAccount(newAccount(nil, "Swedbank", "checking", ""))
	theirs := w.app.pay(theirAccount, debtDay(-4), -30_00, "Northern Credit", "instalment")
	path := debtPath(id)
	instalmentPath := fmt.Sprintf("%s/instalments/%d", path, instalment.ID)
	fields := debtFields("Mine now", "")
	row := obj{"date": debtDay(10), "principal": 10_00, "interest": 1_00, "fee": 0}
	plan := obj{"strategy": "one", "extra": 10_00, "debt": id}

	for _, r := range []struct {
		method, path string
		body         any
	}{
		{http.MethodGet, path, nil},
		{http.MethodPut, path, fields},
		{http.MethodPut, path + "/closed", obj{"closed": true}},
		{http.MethodDelete, path, nil},
		{http.MethodPost, path + "/instalments", row},
		{http.MethodPut, instalmentPath, row},
		{http.MethodDelete, instalmentPath, nil},
		{http.MethodDelete, path + "/instalments", nil},
		{http.MethodPost, path + "/schedule/read", obj{"file": file}},
		{http.MethodPut, path + "/schedule", obj{"file": file, "settings": read.Settings}},
		{http.MethodPut, "/api/debts/plan", plan},
		{http.MethodPost, "/api/debts/preview", obj{"plan": plan}},
		// A payment of another household, or a debt of another household.
		{http.MethodPut, transactionPath(payment) + "/debt", obj{"id": id, "interest": 0}},
		{http.MethodPut, transactionPath(theirs) + "/debt", obj{"id": id, "interest": 0}},
		{http.MethodDelete, transactionPath(payment) + "/debt", nil},
		{http.MethodPost, "/api/rules", obj{"conditions": []obj{who("Northern")}, "debt": obj{"debt": id, "part": "both"}}},
	} {
		if res := other.do(r.method, r.path, r.body); res.Code != http.StatusNotFound {
			t.Errorf("%s %s: %d, want 404 (%s)", r.method, r.path, res.Code, res.Body.String())
		}
	}
	// A payment of the other household cannot be taken out of a debt that it does not pay.
	other.do(http.MethodDelete, transactionPath(theirs)+"/debt", nil).want(http.StatusConflict)

	if o := other.overview(); len(o.Debts) != 0 || len(o.Unknown) != 0 {
		t.Fatalf("the other household sees %+v", o)
	}
	if got := other.debtPayments("?month=all&debt=" + fmt.Sprint(id)); got.Count != 0 {
		t.Fatalf("payments of a debt of another household: %d", got.Count)
	}
	// Nothing of it changed.
	if got := c.debtDetails(id); got.Debt.Name != "Car loan" || got.Debt.Closed != "" || len(got.Schedule) != 3 || len(got.Payments) != 1 {
		t.Fatalf("debt changed: %+v", got)
	}
	if got := c.overview().Plan; got.Strategy != "rate" {
		t.Fatalf("plan changed: %+v", got)
	}
	// Their own debts are theirs.
	own := other.addDebt(debtFields("Mortgage", ""))
	if own == id {
		t.Fatal("the same id for two debts")
	}
	other.doneOf(http.MethodPut, transactionPath(theirs)+"/debt", obj{"id": own, "interest": 0})
	c.do(http.MethodGet, debtPath(own), nil).want(http.StatusNotFound)
	c.do(http.MethodPut, transactionPath(payment)+"/debt", obj{"id": own, "interest": 0}).want(http.StatusNotFound)
}
