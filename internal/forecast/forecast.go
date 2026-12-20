// Package forecast works out what is free until payday (spec §7.7): which expected payments count,
// which income is the payday and what is left of the money until the day before it. Pure functions:
// the service finds the expected payments and the balances. The balance of every day is added up
// by the screens from the same events.
package forecast

import (
	"cmp"
	"slices"
	"strings"
	"time"
)

// Kinds of events, the same as the kinds of recurring payments.
const (
	KindOut  = "out"
	KindIn   = "in"
	KindMove = "move"
)

// MaxDays is how far ahead people can look.
const MaxDays = 120

// Event is a payment or income that is expected: of a recurring payment (Series) or of a debt (Debt).
type Event struct {
	Key      string
	Series   int64
	Debt     int64
	Name     string
	Kind     string
	Category int64
	Account  int64
	To       int64  // a move: the account it goes to; 0: not known
	Date     string // one that should be here by now is expected today
	Late     string // then: the day it should have come
	Amount   int64  // cents without a sign
	About    bool   // the amount is another one each time
	Payday   bool   // an income: people said it is the payday; in the result: it is of the payday series
}

// Account is an account of every day with what is on it now.
type Account struct {
	ID      int64
	Balance int64
	Counted bool // its money is there to spend
}

// Forecast is what the dashboard and the page that looks ahead show.
type Forecast struct {
	Today    string
	Payday   string // the day of the next payday; "": there is no income to count to
	Until    string // the last day that the free money has to last
	Start    int64  // what is in the counted accounts now
	Free     int64  // what is left of it after what is expected until Until
	Events   []Event
	Accounts []Account
}

// Change is what an event does to the money of the accounts together. A move between two of
// them changes nothing.
func Change(e Event, counted func(account int64) bool) int64 {
	here := counted(e.Account)
	if e.Kind == KindIn {
		if here {
			return e.Amount
		}
		return 0
	}
	var change int64
	if here {
		change = -e.Amount
	}
	if e.Kind == KindMove && e.To != 0 && counted(e.To) {
		change += e.Amount
	}
	return change
}

// Build works out the forecast of a day. Events of accounts that are not counted are left out, unless
// they move money into one that is; so are those further away than MaxDays. The payday is the next
// income of the series that people chose, or else of the largest one.
func Build(today string, accounts []Account, events []Event) Forecast {
	counted := func(id int64) bool {
		return slices.ContainsFunc(accounts, func(a Account) bool { return a.ID == id && a.Counted })
	}
	f := Forecast{Today: today, Accounts: accounts, Events: []Event{}}
	for _, a := range accounts {
		if a.Counted {
			f.Start += a.Balance
		}
	}
	last := addDays(today, MaxDays)
	for _, e := range events {
		if !counted(e.Account) && (e.Kind != KindMove || !counted(e.To)) {
			continue
		}
		if e.Date < today {
			e.Late, e.Date = e.Date, today
		}
		if e.Date > last {
			continue
		}
		f.Events = append(f.Events, e)
	}
	slices.SortStableFunc(f.Events, func(a, b Event) int { return cmp.Or(strings.Compare(a.Date, b.Date), strings.Compare(a.Key, b.Key)) })

	salary := paydaySeries(f.Events, today)
	for i := range f.Events {
		e := &f.Events[i]
		e.Payday = salary != 0 && e.Kind == KindIn && e.Series == salary
		if e.Payday && f.Payday == "" && e.Date > today {
			f.Payday = e.Date
		}
	}
	if f.Payday != "" {
		f.Until = addDays(f.Payday, -1)
	} else {
		f.Until = endOfMonth(today)
	}
	f.Free = f.Start
	for _, e := range f.Events {
		if e.Date <= f.Until {
			f.Free += Change(e, counted)
		}
	}
	return f
}

// paydaySeries is the income that starts the month: the one people chose, or else the largest one that
// is still to come. 0: there is none.
func paydaySeries(events []Event, today string) int64 {
	var income []Event
	for _, e := range events {
		if e.Kind == KindIn && e.Series != 0 && e.Date > today {
			income = append(income, e)
		}
	}
	if i := slices.IndexFunc(income, func(e Event) bool { return e.Payday }); i >= 0 {
		return income[i].Series
	}
	if len(income) == 0 {
		return 0
	}
	return slices.MaxFunc(income, func(a, b Event) int { return cmp.Compare(a.Amount, b.Amount) }).Series
}

func addDays(day string, days int) string {
	t, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return day
	}
	return t.AddDate(0, 0, days).Format(time.DateOnly)
}

func endOfMonth(day string) string {
	t, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return day
	}
	return time.Date(t.Year(), t.Month()+1, 0, 0, 0, 0, 0, time.UTC).Format(time.DateOnly)
}
