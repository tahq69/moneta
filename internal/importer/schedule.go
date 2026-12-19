package importer

import (
	"regexp"
	"slices"
	"time"
)

// ScheduleRoles say what a column of a repayment schedule holds.
var ScheduleRoles = []string{"ignore", "date", "left", "principal", "interest", "fee", "total"}

// ScheduleSettings say how to read the cells of a repayment schedule.
type ScheduleSettings struct {
	Separator string `json:"separator"`
	// The line of the first instalment, from 1.
	FirstLine int      `json:"firstLine" minimum:"1"`
	Decimal   string   `json:"decimal"`
	Dates     string   `json:"dates" enum:"DD.MM.YYYY,YYYY-MM-DD,DD/MM/YYYY,MM/DD/YYYY"`
	Columns   []string `json:"columns" nullable:"false" maxItems:"200" enum:"ignore,date,left,principal,interest,fee,total"`
}

func (s ScheduleSettings) column(role string) int { return slices.Index(s.Columns, role) }

// ScheduleLine is one instalment of a schedule.
type ScheduleLine struct {
	// The row of the file, from 1.
	Line   int
	Status string
	// "2026-03-05"
	Date string
	// Cents, never negative.
	Principal, Interest, Fee int64
	// What is left to pay after this instalment, when the schedule says.
	Left *int64
	// Why the line cannot be read: a text in internal/i18n with Value for its %s, and the column to blame (-1: none).
	Problem, Value string
	Column         int
}

// ScheduleTerms are the terms of a loan that the schedule shows.
type ScheduleTerms struct {
	// What was owed on AsOf, in cents.
	Balance int64
	AsOf    string
	// Per year, in hundredths of a percent (1250 = 12.50 %).
	Rate int64
	// The next instalment (principal and interest), its day of the month.
	Payment int64
	Day     int
	// The date of the last instalment.
	Last string
}

// ScheduleResult is what a schedule means.
type ScheduleResult struct {
	Lines []ScheduleLine
	Terms *ScheduleTerms
	// The number of columns of the widest row.
	Width int
}

// MissingScheduleRoles lists the roles a schedule needs and the columns lack.
func MissingScheduleRoles(columns []string) []string {
	missing := []string{}
	has := func(role string) bool { return slices.Contains(columns, role) }
	if !has("date") {
		missing = append(missing, "date")
	}
	if !has("principal") && !has("left") && (!has("total") || !has("interest")) {
		missing = append(missing, "principal")
	}
	return missing
}

// ReadSchedule reads the rows of a repayment schedule. today is a day "2026-03-05".
func ReadSchedule(rows [][]string, s ScheduleSettings, today string) ScheduleResult {
	var res ScheduleResult
	for _, row := range rows {
		res.Width = max(res.Width, len(row))
	}
	dc := s.column("date")
	if dc < 0 {
		return res
	}
	cl, cp, ci, cf, ct := s.column("left"), s.column("principal"), s.column("interest"), s.column("fee"), s.column("total")
	amountColumns := []int{cl, cp, ci, cf, ct}

	var good []int      // indexes in res.Lines of the lines that are fine
	var prevLeft *int64 // the balance of the row before, for a schedule that has only balances
	for i, row := range rows {
		number := i + 1
		if number < s.FirstLine {
			continue
		}
		dateText := cell(row, dc)
		if dateText == "" {
			continue
		}
		line := ScheduleLine{Line: number, Column: -1}
		date, _, ok := readWhen(dateText, s.Dates)
		if !ok {
			line.Status, line.Problem, line.Value, line.Column = StatusProblem, "import.not_a_date", dateText, dc
			res.Lines = append(res.Lines, line)
			continue
		}
		line.Date = date
		hasAmount := false
		for _, c := range amountColumns {
			hasAmount = hasAmount || cell(row, c) != ""
		}
		if !hasAmount {
			continue
		}
		var values [5]int64
		var present [5]bool
		failed := false
		for k, c := range amountColumns {
			text := cell(row, c)
			if text == "" {
				continue
			}
			v, ok := readAmount(text, s.Decimal)
			if !ok {
				line.Status, line.Problem, line.Value, line.Column = StatusProblem, "import.not_an_amount", text, c
				failed = true
				break
			}
			values[k], present[k] = abs(v), true
		}
		if failed {
			res.Lines = append(res.Lines, line)
			continue
		}
		left, principal, interest, fee, total := values[0], values[1], values[2], values[3], values[4]
		line.Interest, line.Fee = interest, fee
		if present[0] {
			line.Left = &left
		}
		switch {
		case present[1]:
			line.Principal = principal
		case present[4]:
			line.Principal = total - interest - fee
		case present[0]:
			if prevLeft == nil {
				line.Status, line.Problem, line.Value, line.Column = StatusProblem, "import.no_amount", "", cl
				res.Lines = append(res.Lines, line)
				prevLeft = &left
				continue
			}
			line.Principal = *prevLeft - left
		}
		if present[0] {
			prevLeft = &left
		}
		if line.Principal+line.Interest+line.Fee == 0 {
			continue
		}
		line.Status = StatusNew
		good = append(good, len(res.Lines))
		res.Lines = append(res.Lines, line)
	}
	if len(good) == 0 {
		return res
	}
	first := &res.Lines[good[0]]
	if len(good) > 1 {
		second := &res.Lines[good[1]]
		if first.Left != nil && second.Left != nil && *first.Left-first.Principal == *second.Left {
			for _, g := range good {
				if l := &res.Lines[g]; l.Left != nil {
					v := *l.Left - l.Principal
					l.Left = &v
				}
			}
		}
	}
	res.Terms = scheduleTerms(res.Lines, good, today)
	return res
}

func scheduleTerms(lines []ScheduleLine, good []int, today string) *ScheduleTerms {
	first, last := lines[good[0]], lines[good[len(good)-1]]
	var balance int64
	if first.Left != nil {
		balance = *first.Left + first.Principal
	} else {
		for _, g := range good {
			balance += lines[g].Principal
		}
	}
	if balance <= 0 {
		return nil
	}
	start, err := time.Parse(time.DateOnly, first.Date)
	if err != nil {
		return nil
	}
	end := start.AddDate(1, 0, 0).Format(time.DateOnly)
	var interestYear, n int64
	for _, g := range good {
		if lines[g].Date < end {
			interestYear += lines[g].Interest
			n++
		}
	}
	if n < 12 {
		interestYear = (interestYear*24 + n) / (2 * n)
	}
	next := last
	for _, g := range good {
		if lines[g].Date > today {
			next = lines[g]
			break
		}
	}
	day := 0
	if t, err := time.Parse(time.DateOnly, next.Date); err == nil {
		day = t.Day()
	}
	return &ScheduleTerms{
		Balance: balance,
		AsOf:    start.AddDate(0, 0, -1).Format(time.DateOnly),
		Rate:    (interestYear*20000 + balance) / (2 * balance),
		Payment: next.Principal + next.Interest,
		Day:     day,
		Last:    last.Date,
	}
}

var scheduleWords = []struct {
	role  string
	words *regexp.Regexp
}{
	{"principal", regexp.MustCompile(`(?i)principal|pamatsumma|основн`)},
	{"interest", regexp.MustCompile(`(?i)interest|procent|процент`)},
	{"fee", regexp.MustCompile(`(?i)fee|komisij|комисс`)},
	{"left", regexp.MustCompile(`(?i)balance|left|atlikums|остаток`)},
	{"total", regexp.MustCompile(`(?i)payment|total|kopā|maksājum|итого|платеж|платёж`)},
}

// GuessSchedule makes settings for a schedule, as a start for the user.
func GuessSchedule(text string) ScheduleSettings {
	s := ScheduleSettings{Separator: guessSeparator(text), Decimal: ".", Dates: DateFormats[0]}
	if looksSpaced(text) {
		s.Separator = SeparatorSpaces
	}
	rows := Split(text, s.Separator)
	first, dateColumn := -1, -1
	for _, format := range DateFormats {
		for i, row := range rows {
			if c := slices.IndexFunc(row, func(cell string) bool { _, _, ok := readWhen(cell, format); return ok }); c >= 0 {
				first, dateColumn, s.Dates = i, c, format
				break
			}
		}
		if first >= 0 {
			break
		}
	}
	width := 0
	for i, row := range rows {
		// With spaces the header has more words than the lines have cells: only the lines count.
		if s.Separator != SeparatorSpaces || first < 0 || i >= first {
			width = max(width, len(row))
		}
	}
	s.Columns = slices.Repeat([]string{"ignore"}, width)
	s.FirstLine = max(first, 0) + 1
	if first < 0 {
		return s
	}
	s.Columns[dateColumn] = "date"
	if slices.ContainsFunc(rows[first], func(cell string) bool { return commaCents.MatchString(cell) }) {
		s.Decimal = ","
	}
	// With spaces a header of several words ("Due date") has more cells than the lines: its names mean nothing.
	if first > 0 && (s.Separator != SeparatorSpaces || len(rows[first-1]) == len(rows[first])) {
		for _, rw := range scheduleWords {
			for c, name := range rows[first-1] {
				if c < width && s.Columns[c] == "ignore" && rw.words.MatchString(name) {
					s.Columns[c] = rw.role
					break
				}
			}
		}
	}
	if !slices.ContainsFunc(s.Columns, func(r string) bool { return r != "ignore" && r != "date" }) {
		s.guessFromNumbers(rows[first:], dateColumn)
	}
	return s
}

// guessFromNumbers finds the columns by how their numbers behave: what is left falls, so does the interest.
func (s *ScheduleSettings) guessFromNumbers(dated [][]string, dateColumn int) {
	type numbers struct {
		column     int
		values     []int64
		firstValue int64
		sum        int64
		falling    bool
	}
	var cols []numbers
	for c := range s.Columns {
		if c == dateColumn {
			continue
		}
		var values []int64
		ok := true
		for _, row := range dated {
			text := cell(row, c)
			if text == "" {
				continue
			}
			v, good := readAmount(text, s.Decimal)
			if !good {
				ok = false
				break
			}
			values = append(values, abs(v))
		}
		if !ok || len(values) < 2 {
			continue
		}
		n := numbers{column: c, values: values, firstValue: values[0]}
		down := 0
		for i, v := range values {
			n.sum += v
			if i > 0 && v < values[i-1] {
				down++
			}
		}
		n.falling = down*4 >= (len(values)-1)*3
		cols = append(cols, n)
	}
	taken := map[int]bool{}
	take := func(i int, role string) {
		if i >= 0 {
			s.Columns[cols[i].column] = role
			taken[i] = true
		}
	}
	pickFalling := func(role string) {
		best := -1
		for i, n := range cols {
			if n.falling && !taken[i] && (best < 0 || n.firstValue > cols[best].firstValue) {
				best = i
			}
		}
		take(best, role)
	}
	pickFalling("left")
	pickFalling("interest")
	// A column that is always another one plus the interest is the whole payment, and that other one the principal.
	if in := slices.IndexFunc(cols, func(n numbers) bool { return s.Columns[n.column] == "interest" }); in >= 0 {
		for p, pn := range cols {
			for t, tn := range cols {
				if p == t || taken[p] || taken[t] || len(pn.values) != len(tn.values) || len(pn.values) != len(cols[in].values) {
					continue
				}
				if !slices.ContainsFunc(pn.values, func(v int64) bool { return v != 0 }) {
					continue
				}
				same := true
				for i := range pn.values {
					same = same && pn.values[i]+cols[in].values[i] == tn.values[i]
				}
				if same {
					take(p, "principal")
					take(t, "total")
					return
				}
			}
		}
	}
	best := -1
	for i, n := range cols {
		if !taken[i] && (best < 0 || n.sum > cols[best].sum) {
			best = i
		}
	}
	take(best, "principal")
}
