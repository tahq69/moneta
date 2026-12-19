package debts

import (
	"slices"
	"testing"
)

func out(id int64, day string, amount, interest int64) Payment {
	return Payment{ID: id, Day: day, Amount: -amount, Interest: interest}
}

func TestLeft(t *testing.T) {
	pays := []Payment{
		out(1, "2026-01-10", 100_00, 20_00), // principal 80
		out(2, "2026-01-20", 50_00, 50_00),  // interest only
		{ID: 3, Day: "2026-01-25", Amount: 10_00},
		out(4, "2026-01-05", 999_00, 0), // on asOf day: ignored
	}
	tests := []struct {
		name string
		day  string
		want int64
	}{
		{"before any", "2026-01-09", 1000_00},
		{"after first", "2026-01-10", 920_00},
		{"interest only changes nothing", "2026-01-20", 920_00},
		{"refund raises", "2026-01-31", 930_00},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := Left(1000_00, "2026-01-05", pays, tc.day); got != tc.want {
				t.Errorf("got %d, want %d", got, tc.want)
			}
		})
	}
	if got := Left(50_00, "2026-01-01", []Payment{out(1, "2026-01-02", 100_00, 0)}, "2026-01-31"); got != 0 {
		t.Errorf("floor: got %d", got)
	}
}

func TestPast(t *testing.T) {
	known := []Known{
		{ID: 1, Balance: 1000_00, AsOf: "2026-01-31", Payments: []Payment{
			out(1, "2026-02-10", 110_00, 10_00), out(2, "2026-03-10", 110_00, 10_00),
		}},
		{ID: 2, Balance: 500_00, AsOf: "2026-01-31", Payments: []Payment{
			out(3, "2026-02-15", 60_00, 0),
		}},
	}
	got := Past(known, "2026-02", "2026-04")
	if len(got) != 3 {
		t.Fatalf("months: %d", len(got))
	}
	if got[0].Left[1] != 900_00 || got[0].Left[2] != 440_00 || got[0].Paid != 170_00 || got[0].Interest != 10_00 {
		t.Errorf("feb: %+v", got[0])
	}
	if got[1].Left[1] != 800_00 || got[1].Paid != 110_00 {
		t.Errorf("mar: %+v", got[1])
	}
	if got[2].Left[1] != 800_00 || got[2].Paid != 0 || got[2].Month != "2026-04" {
		t.Errorf("apr: %+v", got[2])
	}
	if len(Past(known, "2026-05", "2026-04")) != 0 {
		t.Error("first > last should be empty")
	}
}

func TestMatch(t *testing.T) {
	sched := []Instalment{
		{Date: "2026-03-10", Principal: 90_00, Interest: 10_00},
		{Date: "2026-02-10", Principal: 80_00, Interest: 20_00},
		{Date: "2026-04-10", Principal: 100_00},
		{Date: "2026-05-10", Principal: 100_00},
	}
	states := func(rows []Row) []string {
		var s []string
		for _, r := range rows {
			s = append(s, r.State)
		}
		return s
	}
	tests := []struct {
		name     string
		pays     []Payment
		from     string
		today    string
		want     []string
		wantAsgn []Assigned
	}{
		{
			"on time",
			[]Payment{out(1, "2026-02-10", 100_00, 20_00)},
			"2026-01-01", "2026-02-11",
			[]string{Done, Next, Later, Later},
			[]Assigned{{1, "2026-02-10", false}},
		},
		{
			"late",
			[]Payment{out(1, "2026-02-18", 100_00, 20_00)},
			"2026-01-01", "2026-02-20",
			[]string{Late, Next, Later, Later},
			[]Assigned{{1, "2026-02-10", false}},
		},
		{
			"part",
			[]Payment{out(1, "2026-02-10", 50_00, 10_00)},
			"2026-01-01", "2026-02-11",
			[]string{Part, Next, Later, Later},
			nil,
		},
		{
			"missing", nil, "2026-01-01", "2026-03-01",
			[]string{Missing, Next, Later, Later},
			nil,
		},
		{
			"before from", nil, "2026-03-01", "2026-03-01",
			[]string{Done, Next, Later, Later},
			nil,
		},
		{
			"extra when too early",
			[]Payment{out(1, "2026-02-10", 100_00, 20_00), out(2, "2026-02-11", 5_00, 0)},
			"2026-01-01", "2026-02-11",
			[]string{Done, Next, Later, Later},
			[]Assigned{{1, "2026-02-10", false}, {2, "", true}},
		},
		{
			"30 days early is extra",
			[]Payment{out(1, "2026-01-11", 50_00, 0)},
			"2026-01-01", "2026-01-12",
			[]string{Next, Later, Later, Later},
			[]Assigned{{1, "", true}},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rows, asg := Match(sched, tc.pays, tc.from, tc.today)
			if got := states(rows); !slices.Equal(got, tc.want) {
				t.Errorf("states %v, want %v", got, tc.want)
			}
			if tc.wantAsgn != nil && !slices.Equal(asg, tc.wantAsgn) {
				t.Errorf("assigned %v, want %v", asg, tc.wantAsgn)
			}
		})
	}

	t.Run("extra", func(t *testing.T) {
		// 30 days before the first row's date: too early for any row.
		early := []Payment{out(1, "2026-01-01", 10_00, 0), {ID: 2, Day: "2026-01-02", Amount: 5_00}}
		_, asg := Match(sched, early, "2026-01-01", "2026-01-02")
		if !asg[0].Extra || asg[0].Due != "" || asg[1].Extra || asg[1].Due != "" {
			t.Errorf("assigned %v", asg)
		}
	})
	t.Run("left", func(t *testing.T) {
		rows, _ := Match(sched, nil, "2026-01-01", "2026-01-01")
		want := []int64{290_00, 200_00, 100_00, 0}
		for i, r := range rows {
			if r.Left != want[i] {
				t.Errorf("row %d left %d, want %d", i, r.Left, want[i])
			}
		}
	})
	t.Run("callers slices unchanged", func(t *testing.T) {
		pays := []Payment{out(2, "2026-03-01", 1_00, 0), out(1, "2026-02-01", 1_00, 0)}
		sc := slices.Clone(sched)
		Match(sched, pays, "2026-01-01", "2026-01-01")
		if pays[0].ID != 2 || !slices.Equal(sc, sched) {
			t.Error("input was reordered")
		}
	})
}

func TestMatchUsual(t *testing.T) {
	pays := []Payment{
		out(2, "2026-03-20", 60_00, 0),
		out(1, "2026-03-05", 100_00, 0),
		{ID: 3, Day: "2026-03-25", Amount: 5_00},
		out(4, "2026-04-02", 100_00, 0),
	}
	got := MatchUsual(pays, 100_00, 5)
	want := []Assigned{
		{1, "2026-03-05", false}, {2, "", true}, {3, "", false}, {4, "2026-04-05", false},
	}
	if !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
	feb := MatchUsual([]Payment{out(1, "2026-02-27", 10_00, 0)}, 10_00, 31)
	if feb[0].Due != "2026-02-28" {
		t.Errorf("clamp: %v", feb[0])
	}
}

func lm(month string, v int64) Month {
	return Month{Month: month, Left: map[int64]int64{1: v}}
}

func TestProgressOf(t *testing.T) {
	snap := Snapshot{
		Saved:  "2026-01-15",
		Start:  map[int64]int64{1: 1000_00},
		Months: []Month{lm("2026-02", 900_00), lm("2026-03", 800_00), lm("2026-04", 700_00)},
	}
	tests := []struct {
		name string
		past []Month
		want int
	}{
		{"ahead", []Month{lm("2026-02", 850_00), lm("2026-03", 700_00)}, 30},
		{"behind", []Month{lm("2026-02", 950_00), lm("2026-03", 920_00)}, -60 + 0},
		{"on plan", []Month{lm("2026-02", 900_00), lm("2026-03", 800_00)}, 0},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			p := ProgressOf(snap, tc.past, Course{})
			if p.Days == nil {
				t.Fatal("days nil")
			}
			switch {
			case tc.want > 0 && *p.Days <= 0, tc.want < 0 && *p.Days >= 0, tc.want == 0 && *p.Days != 0:
				t.Errorf("days %d, want sign of %d", *p.Days, tc.want)
			}
		})
	}

	t.Run("behind exact", func(t *testing.T) {
		// 920 lies between 1000 (month 0) and 900 (month 1): place 24 days; minus 60.
		p := ProgressOf(snap, tests[1].past, Course{})
		if *p.Days != -36 {
			t.Errorf("days %d", *p.Days)
		}
	})
	t.Run("never reached", func(t *testing.T) {
		if p := ProgressOf(snap, []Month{lm("2026-02", 600_00)}, Course{}); p.Days != nil {
			t.Error("days should be nil")
		}
	})
	t.Run("steps interest and months", func(t *testing.T) {
		past := []Month{{Month: "2026-02", Left: map[int64]int64{1: 700_00}, Interest: 12_00}, {Month: "2026-03", Left: map[int64]int64{1: 600_00}, Interest: 9_00}}
		cur := Course{Months: []Month{lm("2026-04", 400_00), lm("2026-05", 0)}}
		p := ProgressOf(snap, past, cur)
		if p.Interest != 21_00 || p.Since != "2026-01-15" {
			t.Errorf("interest %d since %s", p.Interest, p.Since)
		}
		if len(p.Months) != 2 || p.Months[1].Planned != 800_00 || p.Months[1].Actual != 600_00 {
			t.Errorf("months %+v", p.Months)
		}
		want := []Step{{25, "2026-02", true}, {50, "2026-04", false}, {75, "2026-05", false}, {100, "2026-05", false}}
		if !slices.Equal(p.Steps, want) {
			t.Errorf("steps %v, want %v", p.Steps, want)
		}
	})
}

func TestTotal(t *testing.T) {
	if got := Total(map[int64]int64{1: 5_00, 2: 7_00}); got != 12_00 {
		t.Errorf("got %d", got)
	}
	if Total(nil) != 0 {
		t.Error("nil")
	}
}
