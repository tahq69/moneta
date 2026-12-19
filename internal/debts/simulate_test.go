package debts

import "testing"

func TestSimulateNoDebts(t *testing.T) {
	c := Simulate(nil, "2026-12", nil, nil)
	if c.Free != "2026-11" || len(c.Months) != 0 || c.Interest != 0 {
		t.Fatalf("got %+v", c)
	}
}

func TestSimulateNoRate(t *testing.T) {
	c := Simulate([]Open{{ID: 1, Left: 1000_00, Payment: 100_00}}, "2026-12", nil, nil)
	if len(c.Months) != 10 || c.Free != "2027-09" || c.Interest != 0 {
		t.Fatalf("got free %q months %d interest %d", c.Free, len(c.Months), c.Interest)
	}
}

func TestSimulateEndless(t *testing.T) {
	c := Simulate([]Open{{ID: 1, Left: 5400_00, Rate: 2400, Payment: 100_00}}, "2026-12", nil, nil)
	if c.Free != "" || len(c.Months) != Shown {
		t.Fatalf("got free %q months %d", c.Free, len(c.Months))
	}
}

func TestSimulateLump(t *testing.T) {
	debts := []Open{{ID: 1, Left: 3000_00, Rate: 1200, Payment: 100_00}}
	plan := &Plan{Strategy: ByRate, Extra: 50_00}
	a := Simulate(debts, "2026-12", plan, nil)
	b := Simulate(debts, "2026-12", plan, map[string]int64{"2027-01": 1000_00})
	if len(b.Months) >= len(a.Months) || b.Interest >= a.Interest {
		t.Fatalf("lump did not help: %d/%d months, %d/%d interest", len(b.Months), len(a.Months), b.Interest, a.Interest)
	}
}

func TestSimulateZeroLump(t *testing.T) {
	debts := []Open{{ID: 1, Left: 3000_00, Rate: 1200, Payment: 100_00}}
	plan := &Plan{Strategy: ByRate, Extra: 50_00}
	a := Simulate(debts, "2026-12", plan, nil)
	b := Simulate(debts, "2026-12", plan, map[string]int64{"2027-01": 0})
	if a.Free != b.Free || a.Interest != b.Interest || len(a.Months) != len(b.Months) {
		t.Fatalf("differ: %+v vs %+v", a.Free, b.Free)
	}
}

func twoDebts() []Open {
	return []Open{
		{ID: 1, Left: 500_00, Rate: 500, Payment: 50_00},    // small, low rate
		{ID: 2, Left: 5000_00, Rate: 2000, Payment: 100_00}, // big, high rate
	}
}

func TestSimulateStrategies(t *testing.T) {
	rate := Simulate(twoDebts(), "2026-12", &Plan{Strategy: ByRate, Extra: 100_00}, nil)
	size := Simulate(twoDebts(), "2026-12", &Plan{Strategy: BySize, Extra: 100_00}, nil)
	if rate.Interest >= size.Interest {
		t.Fatalf("rate %d should cost less than size %d", rate.Interest, size.Interest)
	}
	// the small debt gets the extra under size, the big one under rate
	if s, r := size.Months[0], rate.Months[0]; s.Left[1] >= r.Left[1] || s.Left[2] <= r.Left[2] {
		t.Fatalf("size should pay the small debt first: %v vs %v", s.Left, r.Left)
	}
}

func TestSimulateRollOver(t *testing.T) {
	c := Simulate(twoDebts(), "2026-12", &Plan{Strategy: ByRate, Extra: 100_00}, nil)
	for i, m := range c.Months[:len(c.Months)-1] {
		if m.Paid != 250_00 {
			t.Fatalf("month %d paid %d, want 25000", i, m.Paid)
		}
	}
	if last := c.Months[len(c.Months)-1]; last.Paid > 250_00 {
		t.Fatalf("last month paid %d", last.Paid)
	}
}

func TestSimulateByOne(t *testing.T) {
	c := Simulate(twoDebts(), "2026-12", &Plan{Strategy: ByOne, Extra: 100_00, Debt: 1}, nil)
	// debt 1: 500 + interest, pays 50 usual + 100 extra in month one
	m := c.Months[0]
	if want := 500_00 + MonthlyInterest(500_00, 500) - 150_00; m.Left[1] != want {
		t.Fatalf("debt 1 left %d, want %d", m.Left[1], want)
	}
	if want := 5000_00 + MonthlyInterest(5000_00, 2000) - 100_00; m.Left[2] != want {
		t.Fatalf("debt 2 left %d, want %d", m.Left[2], want)
	}
}

func scheduled() []Open {
	var rows []Instalment
	month := "2027-01"
	for i := range 12 {
		rows = append(rows, Instalment{Date: month + "-15", Principal: 100_00, Interest: int64(12-i) * 1_00})
		month = AddMonths(month, 1)
	}
	return []Open{{ID: 1, Left: 1200_00, Rate: 1200, Payment: 112_00, Schedule: rows}}
}

func TestSimulateSchedule(t *testing.T) {
	d := scheduled()
	c := Simulate(d, "2027-01", nil, nil)
	if len(c.Months) != 12 || c.Free != "2027-12" {
		t.Fatalf("free %q months %d", c.Free, len(c.Months))
	}
	var interest int64
	for i, m := range c.Months {
		if want := int64(1200_00 - (i+1)*100_00); m.Left[1] != want {
			t.Fatalf("month %d left %d, want %d", i, m.Left[1], want)
		}
		interest += d[0].Schedule[i].Interest
	}
	if c.Interest != interest {
		t.Fatalf("interest %d, want %d", c.Interest, interest)
	}
}

// A schedule that asks less than the payment of the debt: nothing is left over to give on top.
func TestSimulateScheduleNothingOnTop(t *testing.T) {
	d := scheduled()
	base := Simulate(d, "2027-01", nil, nil)
	for _, s := range Strategies {
		c := Simulate(d, "2027-01", &Plan{Strategy: s}, nil)
		if c.Free != base.Free || c.Interest != base.Interest {
			t.Fatalf("%s: free %q interest %d, baseline %q %d", s, c.Free, c.Interest, base.Free, base.Interest)
		}
		for _, m := range c.Months {
			if len(m.Extra) > 0 {
				t.Fatalf("%s: %s gave %v on top", s, m.Month, m.Extra)
			}
		}
	}
}

// What goes on top, and to which debt: the extra to the dearest, then also what the finished one freed.
func TestSimulateExtraByDebt(t *testing.T) {
	c := Simulate(twoDebts(), "2026-12", &Plan{Strategy: BySize, Extra: 100_00}, nil)
	if got := c.Months[0].Extra; len(got) != 1 || got[1] != 100_00 {
		t.Fatalf("first month on top %v, want 100_00 to debt 1", got)
	}
	gone := -1
	for i, m := range c.Months {
		if m.Left[1] == 0 {
			gone = i
			break
		}
	}
	if gone < 0 || gone+1 >= len(c.Months) {
		t.Fatalf("debt 1 should end before debt 2")
	}
	// The month after: the extra and the 50_00 that debt 1 freed go to debt 2.
	if got := c.Months[gone+1].Extra; len(got) != 1 || got[2] != 150_00 {
		t.Fatalf("after debt 1 ended on top %v, want 150_00 to debt 2", got)
	}
	if base := Simulate(twoDebts(), "2026-12", nil, nil); len(base.Months[0].Extra) > 0 {
		t.Fatalf("the baseline gives nothing on top")
	}
}

func TestSimulateScheduleExtra(t *testing.T) {
	d := scheduled()
	base := Simulate(d, "2027-01", nil, nil)
	c := Simulate(d, "2027-01", &Plan{Strategy: ByRate, Extra: 100_00}, nil)
	if c.Interest >= base.Interest {
		t.Fatalf("plan %d should cost less than baseline %d", c.Interest, base.Interest)
	}
	// Money on top makes it end sooner: the instalments stay as the schedule says.
	if c.Free == "" || c.Free >= base.Free {
		t.Fatalf("plan ends %q, the schedule %q", c.Free, base.Free)
	}
	for i, m := range c.Months[:len(c.Months)-1] {
		if want := d[0].Schedule[i].Total() + 100_00; m.Paid != want {
			t.Fatalf("%s paid %d, want the instalment and 100_00 = %d", m.Month, m.Paid, want)
		}
	}
}

func TestSimulateScheduleLump(t *testing.T) {
	d := scheduled()
	base := Simulate(d, "2027-01", nil, nil)
	c := Simulate(d, "2027-01", &Plan{Strategy: ByRate}, map[string]int64{"2027-02": 300_00})
	if c.Free == "" || c.Free >= base.Free || c.Interest >= base.Interest {
		t.Fatalf("a payment once: ends %q interest %d, the schedule %q %d", c.Free, c.Interest, base.Free, base.Interest)
	}
}

func TestSimulateInterestByDebt(t *testing.T) {
	for _, plan := range []*Plan{nil, {Strategy: ByRate, Extra: 100_00}, {Strategy: BySize, Extra: 100_00}, {Strategy: ByOne, Extra: 100_00, Debt: 1}} {
		c := Simulate(twoDebts(), "2026-12", plan, nil)
		var sum int64
		for _, cents := range c.InterestBy {
			sum += cents
		}
		if sum != c.Interest {
			t.Fatalf("%v: the debts add up to %d, the total is %d", plan, sum, c.Interest)
		}
	}
	// A plan never makes a debt cost more than only the usual payments.
	base := Simulate(twoDebts(), "2026-12", nil, nil)
	for _, s := range Strategies {
		c := Simulate(twoDebts(), "2026-12", &Plan{Strategy: s, Extra: 100_00, Debt: 1}, nil)
		for id, cents := range c.InterestBy {
			if cents > base.InterestBy[id] {
				t.Fatalf("%s: debt %d costs %d, without the plan %d", s, id, cents, base.InterestBy[id])
			}
		}
	}
}

func TestPayoffOf(t *testing.T) {
	lumps := map[string]int64{"2027-01": 500_00}
	plan := Plan{Strategy: BySize, Extra: 100_00}
	p := PayoffOf(twoDebts(), "2026-12", plan, lumps)
	if len(p.Strategies) != 3 {
		t.Fatalf("strategies %d", len(p.Strategies))
	}
	want := Simulate(twoDebts(), "2026-12", &Plan{Strategy: BySize, Extra: 100_00, Debt: 2}, lumps)
	if p.Plan.Free != want.Free || p.Plan.Interest != want.Interest || len(p.Plan.Months) != len(want.Months) {
		t.Fatalf("plan differs from its course")
	}
	if e := p.Strategies[BySize]; e.Free != p.Plan.Free || e.Interest != p.Plan.Interest {
		t.Fatalf("ending %+v", e)
	}
	base := Simulate(twoDebts(), "2026-12", nil, nil)
	if p.Baseline.Interest != base.Interest || p.Baseline.Free != base.Free {
		t.Fatalf("baseline used lumps")
	}
}
