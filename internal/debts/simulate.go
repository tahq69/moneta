package debts

import (
	"slices"
	"strings"
)

// Simulate runs debts month by month from start ("2026-12"). plan nil is the baseline: only the
// usual payments. lumps are one-off extra payments by month (may be nil).
func Simulate(debts []Open, start string, plan *Plan, lumps map[string]int64) Course {
	left := make(map[int64]int64, len(debts))
	for _, d := range debts {
		left[d.ID] = d.Left
	}
	// freed is the usual payment of the debts the plan has finished: it can go to the others.
	// An open debt pays only what it asks for (its schedule may ask less than its payment).
	freed := func() int64 {
		var sum int64
		for _, d := range debts {
			if d.Left > 0 && left[d.ID] <= 0 {
				sum += d.Payment
			}
		}
		return sum
	}
	anyOpen := func() bool {
		for _, d := range debts {
			if left[d.ID] > 0 {
				return true
			}
		}
		return false
	}
	// give pays up to amount on a debt and returns what was not used.
	var paid int64
	give := func(id, amount int64) int64 {
		pay := min(amount, left[id])
		if pay < 0 {
			pay = 0
		}
		left[id] -= pay
		paid += pay
		return amount - pay
	}

	var months []Month
	var total int64
	by := make(map[int64]int64, len(debts))
	month := start
	for anyOpen() && len(months) < Limit {
		paid = 0
		var interest, asked int64
		due := make(map[int64]int64, len(debts))
		var open []Open
		free := freed()
		for _, d := range debts {
			if left[d.ID] <= 0 {
				continue
			}
			open = append(open, d)
			cost, owed := costOf(d, left[d.ID], month)
			left[d.ID] += cost
			interest += cost
			by[d.ID] += cost
			due[d.ID] = owed
			asked += owed
		}
		for _, d := range open {
			give(d.ID, due[d.ID])
		}

		// The money on top: the extra, and with roll-over what finished debts freed and what a
		// debt that ended this month did not need.
		var more int64
		if plan != nil {
			if plan.Strategy == ByOne {
				more = plan.Extra
			} else {
				more = max(0, free+asked+plan.Extra-paid)
			}
		}
		more += lumps[month]
		var extra map[int64]int64
		if more > 0 {
			for _, d := range order(open, left, plan) {
				if left[d.ID] > 0 {
					rest := give(d.ID, more)
					if rest < more {
						if extra == nil {
							extra = map[int64]int64{}
						}
						extra[d.ID] = more - rest
					}
					more = rest
				}
			}
		}

		snapshot := make(map[int64]int64, len(left))
		for id, v := range left {
			snapshot[id] = v
		}
		months = append(months, Month{Month: month, Left: snapshot, Paid: paid, Interest: interest, Extra: extra})
		total += interest
		month = AddMonths(month, 1)
	}

	c := Course{Interest: total, InterestBy: by, Months: months}
	if anyOpen() {
		c.Months = months[:min(Shown, len(months))]
		return c
	}
	c.Free = AddMonths(start, -1)
	if len(months) > 0 {
		c.Free = months[len(months)-1].Month
	}
	return c
}

// order says who gets the extra money first: ties go to the lower id.
func order(open []Open, left map[int64]int64, plan *Plan) []Open {
	list := slices.Clone(open)
	byRate := func(a, b Open) int {
		if a.Rate != b.Rate {
			return cmp(b.Rate, a.Rate)
		}
		return cmp(a.ID, b.ID)
	}
	switch {
	case plan != nil && plan.Strategy == BySize:
		slices.SortStableFunc(list, func(a, b Open) int {
			if left[a.ID] != left[b.ID] {
				return cmp(left[a.ID], left[b.ID])
			}
			return cmp(a.ID, b.ID)
		})
	case plan != nil && plan.Strategy == ByOne && plan.Debt != 0:
		slices.SortStableFunc(list, func(a, b Open) int {
			if (a.ID == plan.Debt) != (b.ID == plan.Debt) {
				if a.ID == plan.Debt {
					return -1
				}
				return 1
			}
			return byRate(a, b)
		})
	default:
		slices.SortStableFunc(list, byRate)
	}
	return list
}

func cmp(a, b int64) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

// costOf is what a debt adds in a month (interest) and what it asks for. With a lender's
// schedule the interest follows what is really left, and the instalment stays as it is: money
// paid on top makes the debt end sooner, it does not make the instalments smaller. Only a debt
// that owes more than the schedule says pays more, in the same proportion. Without a schedule:
// the rate and the usual payment.
func costOf(d Open, left int64, month string) (cost, due int64) {
	var rest, interest, total int64
	var inMonth bool
	later := false
	for _, r := range d.Schedule {
		if len(r.Date) < 7 {
			continue
		}
		if strings.HasPrefix(r.Date, month) {
			inMonth = true
			interest += r.Interest
			total += r.Principal + r.Interest
		}
		if r.Date >= month+"-01" {
			rest += r.Principal
		}
		if r.Date[:7] > month {
			later = true
		}
	}
	if inMonth && rest > 0 {
		return MulDiv(interest, left, rest), max(total, MulDiv(total, left, rest))
	}
	if later {
		return 0, 0
	}
	return MonthlyInterest(left, d.Rate), d.Payment
}

// PayoffOf is what a plan does, beside the baseline and the other strategies with the same extra.
func PayoffOf(debts []Open, start string, plan Plan, lumps map[string]int64) Payoff {
	one := plan.Debt
	if one == 0 {
		var best *Open
		for i := range debts {
			d := &debts[i]
			if best == nil || d.Rate > best.Rate || (d.Rate == best.Rate && d.ID < best.ID) {
				best = d
			}
		}
		if best != nil {
			one = best.ID
		}
	}
	out := Payoff{Strategies: make(map[string]Ending, len(Strategies))}
	for _, s := range Strategies {
		c := Simulate(debts, start, &Plan{Strategy: s, Extra: plan.Extra, Debt: one}, lumps)
		out.Strategies[s] = Ending{Free: c.Free, Interest: c.Interest}
		if s == plan.Strategy {
			out.Plan = c
		}
	}
	out.Baseline = Simulate(debts, start, nil, nil)
	return out
}
