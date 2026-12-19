package debts

import (
	"fmt"
	"slices"
	"sort"
	"time"
)

// Payment is one payment on a debt, as the bank shows it.
type Payment struct {
	ID       int64
	Day      string
	Amount   int64 // negative: money out; positive: money back
	Interest int64 // the part that was interest, never negative
}

// Principal is the part of a payment that made the debt smaller (money back makes it negative).
func (p Payment) Principal() int64 { return -p.Amount - p.Interest }

// Left is what is owed on a day: the balance at the end of asOf, less what payments after asOf
// (up to and including day) paid off. Never below 0.
func Left(balance int64, asOf string, payments []Payment, day string) int64 {
	left := balance
	for _, p := range payments {
		if p.Day > asOf && p.Day <= day {
			left -= p.Principal()
		}
	}
	return max(left, 0)
}

// Known is a debt with a balance we trust at the end of AsOf, and its payments.
type Known struct {
	ID       int64
	Balance  int64
	AsOf     string
	Payments []Payment
}

// Past is what happened month by month, from first to last (both included): what was left of each
// debt at the month's end, what was paid in all and how much of it was interest.
func Past(known []Known, first, last string) []Month {
	var out []Month
	if first > last {
		return out
	}
	for m := first; m <= last; m = AddMonths(m, 1) {
		month := Month{Month: m, Left: map[int64]int64{}}
		for _, k := range known {
			month.Left[k.ID] = Left(k.Balance, k.AsOf, k.Payments, m+"-31")
			for _, p := range k.Payments {
				if len(p.Day) >= 7 && p.Day[:7] == m {
					month.Paid -= p.Amount
					month.Interest += p.Interest
				}
			}
		}
		out = append(out, month)
	}
	return out
}

// The state of an instalment.
const (
	Done    = "done"    // paid in time, or too old to matter
	Part    = "part"    // paid in part
	Late    = "late"    // paid, but later than Soon days after its date
	Missing = "missing" // not paid, and more than Soon days past
	Next    = "next"    // the first one that is not paid yet
	Later   = "later"   // one after that
)

const (
	Soon  = 5  // days after its date that an instalment still counts as in time
	Early = 10 // days before its date that a payment may count for an instalment
)

// Row is an instalment of the schedule and what became of it.
type Row struct {
	Instalment
	Left       int64 // what is owed after it: the principal of the rows that follow
	State      string
	PaidOn     string // the day of the last payment put on it
	PaidAmount int64
}

// Assigned says what one payment was put on: an instalment (Due), or none (Extra: more than asked).
type Assigned struct {
	Payment int64
	Due     string
	Extra   bool
}

// Match puts money-out payments on the instalments of a schedule, in order, and says what became of
// each row. Rows before from are taken as done; today decides which rows are missing. The callers'
// slices are not changed.
func Match(schedule []Instalment, payments []Payment, from, today string) ([]Row, []Assigned) {
	sched := slices.Clone(schedule)
	sort.SliceStable(sched, func(a, b int) bool { return sched[a].Date < sched[b].Date })
	pays := sortedPayments(payments)

	paid := make([]int64, len(sched))
	rows := make([]Row, len(sched))
	for i, in := range sched {
		rows[i] = Row{Instalment: in}
	}
	assigned := make([]Assigned, 0, len(pays))
	for _, p := range pays {
		if p.Amount >= 0 {
			assigned = append(assigned, Assigned{Payment: p.ID})
			continue
		}
		hit := -1
		for i, in := range sched {
			if in.Total() > 0 && paid[i] < in.Total() && DaysBetween(p.Day, in.Date) <= Early {
				hit = i
				break
			}
		}
		if hit < 0 {
			assigned = append(assigned, Assigned{Payment: p.ID, Extra: true})
			continue
		}
		paid[hit] -= p.Amount
		rows[hit].PaidOn = p.Day
		assigned = append(assigned, Assigned{Payment: p.ID, Due: sched[hit].Date})
	}

	var after int64
	for i := len(rows) - 1; i >= 0; i-- {
		rows[i].Left = after
		after += rows[i].Principal
	}
	next := true
	for i := range rows {
		r := &rows[i]
		r.PaidAmount = paid[i]
		total := r.Total()
		switch {
		case total == 0:
			r.State = Done
		case paid[i] >= total:
			r.State = Done
			if DaysBetween(r.Date, r.PaidOn) > Soon {
				r.State = Late
			}
		case paid[i] > 0:
			r.State = Part
		case r.Date < from:
			r.State = Done
		case DaysBetween(r.Date, today) > Soon:
			r.State = Missing
		case next:
			r.State = Next
			next = false
		default:
			r.State = Later
		}
	}
	return rows, assigned
}

// MatchUsual does the same for a debt without a schedule: the usual payment is due on one day of
// every month, and what is paid beyond it in the month is extra.
func MatchUsual(payments []Payment, payment int64, day int) []Assigned {
	pays := sortedPayments(payments)
	before := map[string]int64{}
	out := make([]Assigned, 0, len(pays))
	for _, p := range pays {
		if p.Amount >= 0 || len(p.Day) < 7 {
			out = append(out, Assigned{Payment: p.ID})
			continue
		}
		month := p.Day[:7]
		if payment > 0 && before[month] >= payment {
			out = append(out, Assigned{Payment: p.ID, Extra: true})
		} else {
			out = append(out, Assigned{Payment: p.ID, Due: dueDay(month, day)})
		}
		before[month] -= p.Amount
	}
	return out
}

// dueDay is the day of a month, moved back to the month's last day when it has fewer days.
func dueDay(month string, day int) string {
	t, err := time.Parse("2006-01", month)
	if err != nil {
		return ""
	}
	last := t.AddDate(0, 1, -1).Day()
	return fmt.Sprintf("%s-%02d", month, min(max(day, 1), last))
}

func sortedPayments(payments []Payment) []Payment {
	pays := slices.Clone(payments)
	sort.SliceStable(pays, func(a, b int) bool {
		if pays[a].Day != pays[b].Day {
			return pays[a].Day < pays[b].Day
		}
		return pays[a].ID < pays[b].ID
	})
	return pays
}

// Snapshot is a plan as it was saved: what was owed then and what the plan said for each month.
type Snapshot struct {
	Saved  string
	Start  map[int64]int64
	Months []Month
}

// Compared is one month of the plan beside what happened (both: what was owed at its end).
type Compared struct {
	Month   string
	Planned int64
	Actual  int64
}

// Step is a milestone: a share of the debt paid off, and the month it was (Done) or will be reached.
type Step struct {
	Percent int
	Month   string
	Done    bool
}

// Progress is how the household keeps to a saved plan. Days is how far ahead (positive) or behind
// (negative) the plan it is, in days of 30 to the month; nil when it never got as low as the plan.
type Progress struct {
	Since    string
	Months   []Compared
	Interest int64
	Days     *int
	Steps    []Step
}

// Total adds up what is owed on all debts.
func Total(left map[int64]int64) int64 {
	var sum int64
	for _, v := range left {
		sum += v
	}
	return sum
}

// ProgressOf compares the past with a saved plan; current is the course from now on.
func ProgressOf(s Snapshot, past []Month, current Course) Progress {
	pr := Progress{Since: s.Saved}
	for i, m := range past {
		var planned int64
		if i < len(s.Months) {
			planned = Total(s.Months[i].Left)
		}
		pr.Months = append(pr.Months, Compared{Month: m.Month, Planned: planned, Actual: Total(m.Left)})
		pr.Interest += m.Interest
	}

	whole := Total(s.Start)
	left := whole
	if len(past) > 0 {
		left = Total(past[len(past)-1].Left)
	}

	// Where on the plan's line (month 0 is the start) the debt now is.
	line := []int64{whole}
	for _, m := range s.Months {
		line = append(line, Total(m.Left))
	}
	b := slices.IndexFunc(line, func(v int64) bool { return v <= left })
	if b >= 0 {
		var place int64
		if b > 0 {
			place = int64(b-1) * 30
			if line[b-1] != line[b] {
				place += MulDiv(line[b-1]-left, 30, line[b-1]-line[b])
			}
		}
		days := int(place) - len(past)*30
		pr.Days = &days
	}

	for _, p := range []int{25, 50, 75, 100} {
		goal := MulDiv(whole, int64(100-p), 100)
		step := Step{Percent: p}
		if i := slices.IndexFunc(past, func(m Month) bool { return Total(m.Left) <= goal }); i >= 0 {
			step.Month, step.Done = past[i].Month, true
		} else if i := slices.IndexFunc(current.Months, func(m Month) bool { return Total(m.Left) <= goal }); i >= 0 {
			step.Month = current.Months[i].Month
		}
		pr.Steps = append(pr.Steps, step)
	}
	return pr
}
