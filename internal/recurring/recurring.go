// Package recurring works out what recurring payments mean (spec §7.6, §10.6): how often payments
// come, which ones are due in a month, what changed, and which payments look recurring. Pure
// functions: no database. Days are "2006-01-02", amounts are cents without a sign.
package recurring

import (
	"slices"
	"strings"
	"time"
)

// Every is how often a payment comes. The names are kept in the database and sent to the app.
type Every string

const (
	Week      Every = "week"
	TwoWeeks  Every = "twoWeeks"
	Month     Every = "month"
	TwoMonths Every = "twoMonths"
	Quarter   Every = "quarter"
	HalfYear  Every = "halfYear"
	Year      Every = "year"
)

// Everys are all of them, the shortest first.
var Everys = []Every{Week, TwoWeeks, Month, TwoMonths, Quarter, HalfYear, Year}

// Kinds of recurring payments: money out, money in, or only moved to another own account.
const (
	KindOut  = "out"
	KindIn   = "in"
	KindMove = "move"
)

type cadence struct {
	days   int     // a step in days; 0 for a step in months
	months int     // a step in months
	length float64 // typical gap in days
	slack  int     // how many days it may come earlier or later
}

var cadences = map[Every]cadence{
	Week:      {days: 7, length: 7, slack: 2},
	TwoWeeks:  {days: 14, length: 14, slack: 3},
	Month:     {months: 1, length: 30.4, slack: 5},
	TwoMonths: {months: 2, length: 61, slack: 7},
	Quarter:   {months: 3, length: 91, slack: 10},
	HalfYear:  {months: 6, length: 182, slack: 14},
	Year:      {months: 12, length: 365, slack: 20},
}

func (e Every) Valid() bool { _, ok := cadences[e]; return ok }

// Slack is how many days a payment may come earlier or later than its day.
func (e Every) Slack() int { return cadences[e].slack }

// Length is how many days there are between two payments, about.
func (e Every) Length() float64 { return cadences[e].length }

const layout = "2006-01-02"

func parse(day string) time.Time {
	t, _ := time.Parse(layout, day)
	return t
}

// Days is how many days there are from one day to another (negative: the other is earlier).
func Days(from, to string) int { return int(parse(to).Sub(parse(from)).Hours() / 24) }

// Step is the day this many steps after (or before, when negative) a day. In a shorter month it is
// the last day: stepping is always from the same day, so a 31st comes back after February.
func Step(day string, e Every, times int) string {
	c := cadences[e]
	t := parse(day)
	if c.days != 0 {
		return t.AddDate(0, 0, c.days*times).Format(layout)
	}
	first := time.Date(t.Year(), t.Month()+time.Month(c.months*times), 1, 0, 0, 0, 0, time.UTC)
	last := first.AddDate(0, 1, -1).Day()
	return time.Date(first.Year(), first.Month(), min(t.Day(), last), 0, 0, 0, 0, time.UTC).Format(layout)
}

// Dated is a payment of a series, or one that may become one.
type Dated struct {
	Date   string
	Amount int64
}

// Pattern is when payments come and how much they are, as Moneta sees it.
type Pattern struct {
	Every  Every
	Next   string // the day of the next one
	Amount int64
	Varies bool // another amount each time: Amount is about the usual one
}

// isOther tells whether an amount is another price, and not only some cents: at least 0.50 and 3%.
func isOther(a, b int64) bool {
	d := abs(a - b)
	return d >= 50 && float64(d) >= float64(b)*0.03
}

func abs[T int64 | float64](n T) T {
	if n < 0 {
		return -n
	}
	return n
}

func middle(list []int64) int64 {
	s := slices.Clone(list)
	slices.Sort(s)
	return s[len(s)/2]
}

// OldestFirst orders payments by day.
func OldestFirst(a, b Dated) int { return strings.Compare(a.Date, b.Date) }

// Detect finds how often payments come when most of the gaps between them are alike (spec §10.6):
// at least three payments on different days, and at least 75% of the gaps fit the period (a skipped
// period fits too). Next is the first day from `today` on.
func Detect(list []Dated, today string) (Pattern, bool) {
	var payments []Dated
	for _, p := range slices.SortedStableFunc(slices.Values(list), OldestFirst) {
		if len(payments) == 0 || payments[len(payments)-1].Date != p.Date {
			payments = append(payments, p)
		}
	}
	if len(payments) < 3 {
		return Pattern{}, false
	}
	gaps := make([]float64, len(payments)-1)
	whole := make([]int64, len(gaps))
	for i := range gaps {
		whole[i] = int64(Days(payments[i].Date, payments[i+1].Date))
		gaps[i] = float64(whole[i])
	}
	typical := float64(middle(whole))
	var every Every
	for _, e := range Everys {
		if abs(cadences[e].length-typical) <= float64(cadences[e].slack) {
			every = e
			break
		}
	}
	if every == "" {
		return Pattern{}, false
	}
	c := cadences[every]
	fitting := 0
	for _, g := range gaps {
		if abs(g-c.length) <= float64(c.slack) || abs(g-2*c.length) <= float64(c.slack) {
			fitting++
		}
	}
	if float64(fitting) < float64(len(gaps))*0.75 {
		return Pattern{}, false
	}
	changes := 0
	amounts := make([]int64, len(payments))
	for i, p := range payments {
		amounts[i] = p.Amount
		if i > 0 && isOther(p.Amount, payments[i-1].Amount) {
			changes++
		}
	}
	last := payments[len(payments)-1]
	next := Step(last.Date, every, 1)
	for next < today {
		next = Step(next, every, 1)
	}
	out := Pattern{Every: every, Next: next, Amount: last.Amount, Varies: float64(changes) > float64(len(gaps))/2}
	if out.Varies {
		out.Amount = middle(amounts)
	}
	return out, true
}

// daysOf is every day from `from` to `to` on which a series is due, stepping from its anchor.
func daysOf(next string, e Every, from, to string) []string {
	var list []string
	for i := int(float64(Days(next, from))/cadences[e].length) - 1; ; i++ {
		day := Step(next, e, i)
		if day > to {
			return list
		}
		if day >= from {
			list = append(list, day)
		}
	}
}

// ---- What a series is, from its payments ----

// Series is what the calculations need to know about a recurring payment.
type Series struct {
	ID       int64
	Name     string
	Kind     string
	Every    Every
	Next     string // the anchor: all other days are stepped from it
	Amount   int64
	Varies   bool
	Account  int64
	Payday   bool
	Ended    string   // the day it ended; "": it goes on
	Answered string   // the day of the payment up to which a note about a change was answered
	Skipped  []string // days of which people said that nothing comes
}

// Change is something people should know about a series and can answer.
type Change struct {
	Kind string // "price" or "stopped"
	From int64  // price: what was expected
	To   int64  // price: what the last payment was
	On   string // price: the day of the first payment with the other price
	Last string // stopped: the day of its last payment
}

const (
	ChangePrice   = "price"
	ChangeStopped = "stopped"
)

// Look is what the payments of a series say about it.
type Look struct {
	Next    string // the day of the next one: the first not paid yet that is not late
	Since   string // the day of the first payment
	Last    *Dated
	Missing string // a payment that should be here by now: the day it was due
	Change  *Change
}

// Of works out what the payments of a series (the oldest first) say, on a day.
func Of(s Series, own []Dated, today string) Look {
	c := cadences[s.Every]
	slack := float64(c.slack)
	look := Look{Next: s.Next}
	var last *Dated
	if len(own) > 0 {
		last = &own[len(own)-1]
		look.Since, look.Last = own[0].Date, last
	}
	cameOn := func(day string) bool {
		return slices.Contains(s.Skipped, day) ||
			slices.ContainsFunc(own, func(x Dated) bool { return abs(float64(Days(day, x.Date))) <= slack })
	}
	from := Step(today, s.Every, -1)
	if last != nil {
		from = Step(last.Date, s.Every, -1)
	}
	late := func(day string) bool { return float64(Days(day, today)) > slack }
	var open []string
	for _, day := range daysOf(s.Next, s.Every, from, Step(today, s.Every, 2)) {
		if !cameOn(day) && (last == nil || day > last.Date) {
			open = append(open, day)
		}
	}
	if i := slices.IndexFunc(open, func(day string) bool { return !late(day) }); i >= 0 {
		look.Next = open[i]
	}
	if last == nil || s.Ended != "" {
		return look
	}
	answered := s.Answered != "" && s.Answered >= last.Date
	if float64(Days(last.Date, today)) > 2*c.length+slack && !answered {
		look.Change = &Change{Kind: ChangeStopped, Last: last.Date}
		return look
	}
	for i := len(open) - 1; i >= 0; i-- {
		if late(open[i]) {
			look.Missing = open[i]
			break
		}
	}
	if s.Varies || answered {
		return look
	}
	// The first of the payments at the end that all have another price than the expected one.
	first := 0
	for i := len(own) - 1; i >= 0; i-- {
		if !isOther(own[i].Amount, s.Amount) {
			first = i + 1
			break
		}
	}
	if first < len(own) {
		look.Change = &Change{Kind: ChangePrice, From: s.Amount, To: last.Amount, On: own[first].Date}
	}
	return look
}

// States of a payment that is due.
const (
	StatePaid    = "paid"
	StateDue     = "due"
	StateLate    = "late"    // it should be here by now
	StateSkipped = "skipped" // people said that it does not come this time, or later ones came
)

// Due is one time a series is due in a month.
type Due struct {
	On     string // the day it is due
	Day    string // when it was paid, if that was in the month; else when it is due
	Amount int64  // what is expected
	State  string
	Paid   *Dated
}

// DuesOf lists the times a series is due in a month ("2026-03"), and which of them are paid. The
// payments of the series (the oldest first) and what they say (Of) must be for the same day.
func DuesOf(s Series, own []Dated, look Look, month, today string) []Due {
	slack := float64(cadences[s.Every].slack)
	taken := make([]bool, len(own))
	var out []Due
	for _, day := range daysOf(s.Next, s.Every, month+"-01", month+"-31") {
		due := Due{On: day, Day: day, Amount: s.Amount}
		for i, p := range own {
			if !taken[i] && abs(float64(Days(day, p.Date))) <= slack {
				taken[i], due.Paid = true, &own[i]
				break
			}
		}
		switch {
		case due.Paid != nil:
			due.State = StatePaid
			if strings.HasPrefix(due.Paid.Date, month) {
				due.Day = due.Paid.Date
			}
		case (look.Since != "" && day < look.Since) || (look.Since == "" && day < s.Next),
			s.Ended != "" && day > s.Ended,
			look.Change != nil && look.Change.Kind == ChangeStopped && day > look.Change.Last:
			continue
		case slices.Contains(s.Skipped, day) || (look.Last != nil && look.Last.Date > day):
			due.State = StateSkipped
		case float64(Days(day, today)) > slack:
			due.State = StateLate
		default:
			due.State = StateDue
		}
		out = append(out, due)
	}
	return out
}
