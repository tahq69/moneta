package recurring

import "testing"

func TestStep(t *testing.T) {
	for _, c := range []struct {
		day   string
		every Every
		times int
		want  string
	}{
		{"2026-01-31", Month, 1, "2026-02-28"},
		{"2026-01-31", Month, 2, "2026-03-31"},
		{"2026-03-15", Month, -1, "2026-02-15"},
		{"2026-01-10", Week, 1, "2026-01-17"},
		{"2026-01-10", TwoWeeks, -1, "2025-12-27"},
		{"2026-11-30", Quarter, 1, "2027-02-28"},
		{"2024-02-29", Year, 1, "2025-02-28"},
		{"2026-12-05", HalfYear, 1, "2027-06-05"},
	} {
		if got := Step(c.day, c.every, c.times); got != c.want {
			t.Errorf("Step(%s, %s, %d) = %s, want %s", c.day, c.every, c.times, got, c.want)
		}
	}
}

func monthly(from string, n int, amount int64) []Dated {
	var out []Dated
	for i := range n {
		out = append(out, Dated{Date: Step(from, Month, i), Amount: amount})
	}
	return out
}

func TestDetect(t *testing.T) {
	t.Run("monthly", func(t *testing.T) {
		p, ok := Detect(monthly("2026-06-05", 6, 1299), "2026-12-19")
		if !ok || p.Every != Month || p.Next != "2027-01-05" || p.Amount != 1299 || p.Varies {
			t.Fatalf("got %+v, %v", p, ok)
		}
	})
	t.Run("too few", func(t *testing.T) {
		if _, ok := Detect(monthly("2026-10-05", 2, 1299), "2026-12-19"); ok {
			t.Fatal("two payments are not enough")
		}
	})
	t.Run("same day twice counts once", func(t *testing.T) {
		l := append(monthly("2026-10-05", 2, 1299), Dated{Date: "2026-11-05", Amount: 1299})
		if _, ok := Detect(l, "2026-12-19"); ok {
			t.Fatal("two days are not enough")
		}
	})
	t.Run("a skipped month still fits", func(t *testing.T) {
		l := monthly("2026-01-05", 8, 500)
		l = append(l[:3], l[4:]...)
		if p, ok := Detect(l, "2026-12-19"); !ok || p.Every != Month {
			t.Fatalf("got %+v, %v", p, ok)
		}
	})
	t.Run("irregular", func(t *testing.T) {
		l := []Dated{{"2026-01-01", 100}, {"2026-01-09", 100}, {"2026-03-20", 100}, {"2026-03-22", 100}}
		if _, ok := Detect(l, "2026-12-19"); ok {
			t.Fatal("no period")
		}
	})
	t.Run("weekly", func(t *testing.T) {
		var l []Dated
		for i := range 5 {
			l = append(l, Dated{Date: Step("2026-12-01", Week, i-4), Amount: 300})
		}
		if p, ok := Detect(l, "2026-12-19"); !ok || p.Every != Week {
			t.Fatalf("got %+v, %v", p, ok)
		}
	})
	t.Run("amounts that change each time vary", func(t *testing.T) {
		l := monthly("2026-06-05", 6, 0)
		for i, a := range []int64{4000, 6500, 5200, 8100, 3900, 7000} {
			l[i].Amount = a
		}
		p, ok := Detect(l, "2026-12-19")
		if !ok || !p.Varies || p.Amount != 6500 {
			t.Fatalf("got %+v, %v", p, ok)
		}
	})
}

func series() Series {
	return Series{ID: 1, Kind: KindOut, Every: Month, Next: "2026-12-05", Amount: 1000}
}

func TestOf(t *testing.T) {
	t.Run("paid on time", func(t *testing.T) {
		l := Of(series(), monthly("2026-09-05", 4, 1000), "2026-12-19")
		if l.Next != "2027-01-05" || l.Missing != "" || l.Change != nil || l.Since != "2026-09-05" || l.Last.Date != "2026-12-05" {
			t.Fatalf("got %+v", l)
		}
	})
	t.Run("late", func(t *testing.T) {
		l := Of(series(), monthly("2026-08-05", 3, 1000), "2026-11-15")
		if l.Missing != "2026-11-05" || l.Change != nil {
			t.Fatalf("got %+v", l)
		}
	})
	t.Run("a skipped day is not missing", func(t *testing.T) {
		s := series()
		s.Skipped = []string{"2026-11-05"}
		if l := Of(s, monthly("2026-08-05", 3, 1000), "2026-11-15"); l.Missing != "" {
			t.Fatalf("got %+v", l)
		}
	})
	t.Run("not late yet", func(t *testing.T) {
		if l := Of(series(), monthly("2026-09-05", 3, 1000), "2026-12-07"); l.Missing != "" || l.Next != "2026-12-05" {
			t.Fatalf("got %+v", l)
		}
	})
	t.Run("a new price", func(t *testing.T) {
		own := monthly("2026-08-05", 4, 1000)
		own[2].Amount, own[3].Amount = 1200, 1200
		l := Of(series(), own, "2026-12-19")
		if l.Change == nil || l.Change.Kind != ChangePrice || l.Change.From != 1000 || l.Change.To != 1200 || l.Change.On != "2026-10-05" {
			t.Fatalf("got %+v", l.Change)
		}
	})
	t.Run("a price that came back is no change", func(t *testing.T) {
		own := monthly("2026-08-05", 4, 1000)
		own[1].Amount = 1200
		if l := Of(series(), own, "2026-12-19"); l.Change != nil {
			t.Fatalf("got %+v", l.Change)
		}
	})
	t.Run("a few cents are no change", func(t *testing.T) {
		own := monthly("2026-08-05", 4, 1000)
		own[3].Amount = 1010
		if l := Of(series(), own, "2026-12-19"); l.Change != nil {
			t.Fatalf("got %+v", l.Change)
		}
	})
	t.Run("an answered change stays quiet", func(t *testing.T) {
		own := monthly("2026-08-05", 4, 1000)
		own[3].Amount = 1200
		s := series()
		s.Answered = "2026-12-05"
		if l := Of(s, own, "2026-12-19"); l.Change != nil {
			t.Fatalf("got %+v", l.Change)
		}
	})
	t.Run("varying amounts are no change", func(t *testing.T) {
		own := monthly("2026-08-05", 4, 1000)
		own[3].Amount = 2000
		s := series()
		s.Varies = true
		if l := Of(s, own, "2026-12-19"); l.Change != nil {
			t.Fatalf("got %+v", l.Change)
		}
	})
	t.Run("probably stopped", func(t *testing.T) {
		l := Of(series(), monthly("2026-03-05", 3, 1000), "2026-12-19")
		if l.Change == nil || l.Change.Kind != ChangeStopped || l.Change.Last != "2026-05-05" {
			t.Fatalf("got %+v", l.Change)
		}
	})
	t.Run("an ended one has no changes", func(t *testing.T) {
		s := series()
		s.Ended = "2026-06-01"
		if l := Of(s, monthly("2026-03-05", 3, 1000), "2026-12-19"); l.Change != nil || l.Missing != "" {
			t.Fatalf("got %+v", l)
		}
	})
	t.Run("no payments yet", func(t *testing.T) {
		l := Of(series(), nil, "2026-12-19")
		if l.Last != nil || l.Change != nil || l.Next != "2027-01-05" {
			t.Fatalf("got %+v", l)
		}
	})
}

func TestDuesOf(t *testing.T) {
	dues := func(s Series, own []Dated, month, today string) []Due {
		return DuesOf(s, own, Of(s, own, today), month, today)
	}
	t.Run("paid, due and late", func(t *testing.T) {
		own := monthly("2026-09-05", 3, 1000) // Sep, Oct, Nov
		if got := dues(series(), own, "2026-11", "2026-12-19"); len(got) != 1 || got[0].State != StatePaid || got[0].Day != "2026-11-05" {
			t.Fatalf("paid: %+v", got)
		}
		if got := dues(series(), own, "2026-12", "2026-12-19"); len(got) != 1 || got[0].State != StateLate || got[0].Day != "2026-12-05" {
			t.Fatalf("late: %+v", got)
		}
		if got := dues(series(), own, "2026-12", "2026-12-03"); len(got) != 1 || got[0].State != StateDue {
			t.Fatalf("due: %+v", got)
		}
	})
	t.Run("not before its first payment, not after its end", func(t *testing.T) {
		own := monthly("2026-09-05", 2, 1000)
		if got := dues(series(), own, "2026-08", "2026-10-20"); len(got) != 0 {
			t.Fatalf("before: %+v", got)
		}
		s := series()
		s.Ended = "2026-10-05"
		if got := dues(s, own, "2026-12", "2026-12-19"); len(got) != 0 {
			t.Fatalf("after: %+v", got)
		}
	})
	t.Run("skipped", func(t *testing.T) {
		s := series()
		s.Skipped = []string{"2026-12-05"}
		got := dues(s, monthly("2026-09-05", 3, 1000), "2026-12", "2026-12-19")
		if len(got) != 1 || got[0].State != StateSkipped {
			t.Fatalf("got %+v", got)
		}
	})
	t.Run("new: nothing before the first day", func(t *testing.T) {
		if got := dues(series(), nil, "2026-11", "2026-12-19"); len(got) != 0 {
			t.Fatalf("got %+v", got)
		}
		if got := dues(series(), nil, "2026-12", "2026-12-19"); len(got) != 1 || got[0].State != StateLate {
			t.Fatalf("got %+v", got)
		}
	})
}
