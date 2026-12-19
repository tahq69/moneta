// Package debts works out what debts cost and how they go down (spec §7.5): the payoff plan,
// what is left of a debt, which instalments of a lender's schedule were paid, and how the
// household keeps to its plan. Pure functions: no database. Money is integer cents, rates are
// hundredths of a percent a year (12.9% is 1290), days are "2026-03-05" and months "2026-03".
package debts

import "time"

// Limit is how many months a simulation runs; a debt that is not paid off by then is "never".
const Limit = 600

// Shown is how many months of a course that never ends are kept, for the chart.
const Shown = 120

// Strategies say who gets what is paid on top of the usual payments.
const (
	ByRate = "rate" // the highest rate first ("avalanche"); what a paid-off debt paid rolls over
	BySize = "size" // the smallest balance first ("snowball"); rolls over too
	ByOne  = "one"  // one chosen debt, then the next by rate; no roll-over
)

// Strategies in the order the UI shows them.
var Strategies = []string{ByRate, BySize, ByOne}

// Instalment is one row of a lender's schedule.
type Instalment struct {
	Date      string
	Principal int64
	Interest  int64
	Fee       int64
}

// Total is what the instalment asks for.
func (i Instalment) Total() int64 { return i.Principal + i.Interest + i.Fee }

// Open is a debt as the simulation sees it.
type Open struct {
	ID      int64
	Left    int64 // owed at the start of the first month
	Rate    int64
	Payment int64 // the smallest payment of a month
	// The lender's schedule, by date; empty: none. Rows before the first month are ignored.
	Schedule []Instalment
}

// Plan is how the household pays its debts.
type Plan struct {
	Strategy string
	Extra    int64 // cents a month on top of the usual payments
	Debt     int64 // with ByOne: the debt that gets the extra; 0: the one with the highest rate
}

// Month is what is owed at the end of a month, by debt id, and what was paid in it.
type Month struct {
	Month    string
	Left     map[int64]int64
	Paid     int64
	Interest int64
	// Extra is what a plan gave on top of the usual payments, by debt id: the extra, a one-off
	// payment, and what finished debts freed. Empty for months that happened.
	Extra map[int64]int64 `json:",omitempty"`
}

// Course is how debts go down. Free is the month the last one is paid off; empty: never (then
// Months has only the first Shown months).
type Course struct {
	Free     string
	Interest int64
	// InterestBy is Interest by debt id, of all the months simulated.
	InterestBy map[int64]int64
	Months     []Month
}

// Ending is the part of a course that is compared between strategies.
type Ending struct {
	Free     string
	Interest int64
}

// Payoff is what a plan does, beside the baseline (only the usual payments) and the other
// strategies with the same money on top.
type Payoff struct {
	Plan       Course
	Baseline   Course
	Strategies map[string]Ending
}

// MonthlyInterest is what a debt costs in a month: rate / 12 of what is left, rounded half up.
func MonthlyInterest(left, rate int64) int64 { return MulDiv(left, rate, 120_000) }

// MulDiv is a × b / c rounded half away from zero, without floats. c must not be 0.
func MulDiv(a, b, c int64) int64 {
	n := a * b
	if (n < 0) != (c < 0) {
		return -((abs(n) + abs(c)/2) / abs(c))
	}
	return (abs(n) + abs(c)/2) / abs(c)
}

// AddMonths moves a month ("2026-11") by n months: AddMonths("2026-11", 3) is "2027-02".
func AddMonths(month string, n int) string {
	t, err := time.Parse("2006-01", month)
	if err != nil {
		return month
	}
	return t.AddDate(0, n, 0).Format("2006-01")
}

// DaysBetween is how many days lie from a to b ("2026-03-05"); negative when b is earlier. 0
// when one of them is not a day.
func DaysBetween(a, b string) int {
	x, errA := time.Parse(time.DateOnly, a)
	y, errB := time.Parse(time.DateOnly, b)
	if errA != nil || errB != nil {
		return 0
	}
	return int(y.Sub(x).Hours() / 24)
}

func abs(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}
