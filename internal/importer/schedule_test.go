package importer

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

const scheduleExample = "Due date;Balance;Principal;Interest;Payment\n" +
	"15.05.2026;7 400,00;175,62;36,38;212,00\n" +
	"15.06.2026;7 224,38;176,48;35,52;212,00\n"

// flatSchedule is a schedule of n monthly instalments from 2026-05-15: 175.00 + 37.00, 7400.00 owed before the first.
// With after the balance is the one after each instalment, else the one before.
func flatSchedule(n int, after bool) string {
	var b strings.Builder
	b.WriteString("Date;Balance;Principal;Interest\n")
	left := int64(740000)
	for i := range n {
		month := 5 + i
		year := 2026 + (month-1)/12
		month = (month-1)%12 + 1
		principal := int64(17500 + 100*i)
		shown := left
		left -= principal
		if after {
			shown = left
		}
		fmt.Fprintf(&b, "15.%02d.%d;%d,%02d;%d,%02d;37,00\n", month, year, shown/100, shown%100, principal/100, principal%100)
	}
	return b.String()
}

func TestGuessSchedule(t *testing.T) {
	s := GuessSchedule(scheduleExample)
	if s.Separator != ";" || s.Decimal != "," || s.FirstLine != 2 || s.Dates != "DD.MM.YYYY" {
		t.Fatalf("settings: %+v", s)
	}
	want := []string{"date", "left", "principal", "interest", "total"}
	if !slices.Equal(s.Columns, want) {
		t.Fatalf("columns: %v, want %v", s.Columns, want)
	}
}

func TestGuessScheduleNames(t *testing.T) {
	s := GuessSchedule("Datums;Pamatsumma;Procenti;Komisija;Atlikums;Kopā\n2026-05-15;175.00;37.00;1.00;7225.00;213.00\n2026-06-15;176.00;36.00;1.00;7049.00;213.00\n")
	want := []string{"date", "principal", "interest", "fee", "left", "total"}
	if !slices.Equal(s.Columns, want) || s.Decimal != "." || s.Dates != "YYYY-MM-DD" || s.FirstLine != 2 {
		t.Fatalf("settings: %+v", s)
	}
}

func TestGuessScheduleWithoutNames(t *testing.T) {
	text := "15.05.2026;7 225,00;37,00;175,00\n15.06.2026;7 049,00;36,00;176,00\n15.07.2026;6 872,00;35,00;177,00\n"
	s := GuessSchedule(text)
	want := []string{"date", "left", "interest", "principal"}
	if !slices.Equal(s.Columns, want) || s.FirstLine != 1 || s.Decimal != "," {
		t.Fatalf("settings: %+v", s)
	}
}

func TestMissingScheduleRoles(t *testing.T) {
	tests := []struct {
		columns []string
		want    []string
	}{
		{[]string{"date", "principal"}, []string{}},
		{[]string{"date", "left"}, []string{}},
		{[]string{"date", "total", "interest"}, []string{}},
		{[]string{"date", "total"}, []string{"principal"}},
		{[]string{"ignore", "interest"}, []string{"date", "principal"}},
		{nil, []string{"date", "principal"}},
	}
	for _, tt := range tests {
		if got := MissingScheduleRoles(tt.columns); !slices.Equal(got, tt.want) {
			t.Errorf("%v: got %v, want %v", tt.columns, got, tt.want)
		}
	}
}

func TestReadScheduleBeforeBecomesAfter(t *testing.T) {
	text := flatSchedule(4, false)
	s := GuessSchedule(text)
	res := ReadSchedule(Split(text, s.Separator), s, "2026-01-01")
	if len(res.Lines) != 4 {
		t.Fatalf("lines: %+v", res.Lines)
	}
	if l := res.Lines[0]; l.Left == nil || *l.Left != 722500 || l.Principal != 17500 || l.Interest != 3700 || l.Line != 2 || l.Date != "2026-05-15" {
		t.Fatalf("first: %+v", l)
	}
	if res.Terms == nil || res.Terms.Balance != 740000 {
		t.Fatalf("terms: %+v", res.Terms)
	}
	if res.Width != 4 {
		t.Fatalf("width: %d", res.Width)
	}
}

func TestReadScheduleAfterStaysAfter(t *testing.T) {
	text := flatSchedule(4, true)
	s := GuessSchedule(text)
	res := ReadSchedule(Split(text, s.Separator), s, "2026-01-01")
	if l := res.Lines[0]; l.Left == nil || *l.Left != 722500 {
		t.Fatalf("first: %+v", l)
	}
	if res.Terms.Balance != 740000 {
		t.Fatalf("balance: %d", res.Terms.Balance)
	}
}

func TestReadScheduleTerms(t *testing.T) {
	text := flatSchedule(14, true)
	s := GuessSchedule(text)
	res := ReadSchedule(Split(text, s.Separator), s, "2026-12-19")
	want := ScheduleTerms{Balance: 740000, AsOf: "2026-05-14", Rate: 600, Payment: 22000, Day: 15, Last: "2027-06-15"}
	if res.Terms == nil || *res.Terms != want {
		t.Fatalf("terms: %+v, want %+v", res.Terms, want)
	}
	// Everything has happened: the last instalment is the next one.
	res = ReadSchedule(Split(text, s.Separator), s, "2030-01-01")
	if res.Terms.Day != 15 || res.Terms.Last != "2027-06-15" {
		t.Fatalf("terms: %+v", res.Terms)
	}
}

func TestReadScheduleRateScaled(t *testing.T) {
	text := flatSchedule(5, true)
	s := GuessSchedule(text)
	res := ReadSchedule(Split(text, s.Separator), s, "2026-01-01")
	if res.Terms == nil || res.Terms.Rate != 600 {
		t.Fatalf("terms: %+v", res.Terms)
	}
}

func TestReadScheduleFromExample(t *testing.T) {
	s := GuessSchedule(scheduleExample)
	res := ReadSchedule(Split(scheduleExample, s.Separator), s, "2026-05-20")
	if len(res.Lines) != 2 || res.Terms == nil {
		t.Fatalf("result: %+v", res)
	}
	// 36,38 + 35,52 over two lines: scaled to a year = 431,40 / 7400,00 = 5.83 %.
	want := ScheduleTerms{Balance: 740000, AsOf: "2026-05-14", Rate: 583, Payment: 21200, Day: 15, Last: "2026-06-15"}
	if *res.Terms != want {
		t.Fatalf("terms: %+v, want %+v", *res.Terms, want)
	}
}

func TestReadSchedulePrincipalFromTotal(t *testing.T) {
	s := ScheduleSettings{Separator: ";", FirstLine: 1, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"date", "total", "interest", "fee"}}
	rows := Split("15.05.2026;212,00;36,38;2,00\n", ";")
	res := ReadSchedule(rows, s, "2026-01-01")
	if len(res.Lines) != 1 || res.Lines[0].Principal != 17362 || res.Lines[0].Fee != 200 || res.Lines[0].Left != nil {
		t.Fatalf("lines: %+v", res.Lines)
	}
}

func TestReadScheduleLeftOnly(t *testing.T) {
	s := ScheduleSettings{Separator: ";", FirstLine: 1, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"date", "left"}}
	res := ReadSchedule(Split("15.05.2026;1000,00\n15.06.2026;800,00\n15.07.2026;550,00\n", ";"), s, "2026-01-01")
	if len(res.Lines) != 3 {
		t.Fatalf("lines: %+v", res.Lines)
	}
	if l := res.Lines[0]; l.Status != StatusProblem || l.Problem != "import.no_amount" || l.Column != 1 {
		t.Fatalf("first: %+v", l)
	}
	if l := res.Lines[1]; l.Status != StatusNew || l.Principal != 20000 {
		t.Fatalf("second: %+v", l)
	}
}

func TestReadScheduleDamagedDate(t *testing.T) {
	text := "Date;Balance;Principal;Interest\n15.05.2026;7 225,00;175,00;37,00\n15 aug;7 050,00;175,00;36,00\n15.07.2026;6 875,00;175,00;35,00\n"
	s := GuessSchedule(text)
	res := ReadSchedule(Split(text, s.Separator), s, "2026-01-01")
	if len(res.Lines) != 3 {
		t.Fatalf("lines: %+v", res.Lines)
	}
	if l := res.Lines[1]; l.Status != StatusProblem || l.Problem != "import.not_a_date" || l.Value != "15 aug" || l.Column != 0 || l.Line != 3 {
		t.Fatalf("problem: %+v", l)
	}
	if res.Lines[0].Status != StatusNew || res.Lines[2].Status != StatusNew {
		t.Fatalf("rest: %+v", res.Lines)
	}
}

func TestReadScheduleBadAmount(t *testing.T) {
	s := ScheduleSettings{Separator: ";", FirstLine: 1, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"date", "principal", "interest"}}
	res := ReadSchedule(Split("15.05.2026;175,00;abc\n15.06.2026;175,00;36,00\n", ";"), s, "2026-01-01")
	if l := res.Lines[0]; l.Problem != "import.not_an_amount" || l.Value != "abc" || l.Column != 2 {
		t.Fatalf("problem: %+v", l)
	}
	if res.Lines[1].Status != StatusNew {
		t.Fatalf("second: %+v", res.Lines[1])
	}
}

func TestReadScheduleHeaderAndZeroSkipped(t *testing.T) {
	s := ScheduleSettings{Separator: ";", FirstLine: 1, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"date", "principal", "interest"}}
	// A dated row without amounts, an empty date, and a row of zeros leave no lines.
	text := "15.04.2026;;\n;100,00;5,00\n15.05.2026;0,00;0,00\n15.06.2026;175,00;36,00\n"
	res := ReadSchedule(Split(text, ";"), s, "2026-01-01")
	if len(res.Lines) != 1 || res.Lines[0].Date != "2026-06-15" || res.Lines[0].Line != 4 {
		t.Fatalf("lines: %+v", res.Lines)
	}
}

func TestReadScheduleTabsAndDots(t *testing.T) {
	text := "Date\tPrincipal\tInterest\n2026-05-15\t1,175.00\t36.38\n2026-06-15\t176.48\t35.52\n"
	s := GuessSchedule(text)
	if s.Separator != "\t" || s.Decimal != "." || s.Dates != "YYYY-MM-DD" {
		t.Fatalf("settings: %+v", s)
	}
	res := ReadSchedule(Split(text, s.Separator), s, "2026-01-01")
	if len(res.Lines) != 2 || res.Lines[0].Principal != 117500 || res.Lines[1].Interest != 3552 {
		t.Fatalf("lines: %+v", res.Lines)
	}
	if res.Terms == nil || res.Terms.Balance != 117500+17648 {
		t.Fatalf("terms: %+v", res.Terms)
	}
}

func TestReadScheduleNoDateColumn(t *testing.T) {
	s := ScheduleSettings{Separator: ";", FirstLine: 1, Decimal: ",", Dates: "DD.MM.YYYY", Columns: []string{"ignore", "principal"}}
	res := ReadSchedule(Split("15.05.2026;100,00\n", ";"), s, "2026-01-01")
	if len(res.Lines) != 0 || res.Terms != nil || res.Width != 2 {
		t.Fatalf("result: %+v", res)
	}
}
