package importer

import (
	"slices"
	"strings"
	"testing"
)

// pdfSchedule is a schedule as it is copied from a PDF: spaces between the columns and in the thousands.
const pdfSchedule = "Date Balance Principal Interest Fee Insurance Payment\n" +
	"15.11.2025 12 640.00 182.50 47.50 0.00 0.00 230.00\n" +
	"15.12.2025 12 457.50 183.20 46.80 0.00 0.00 230.00\n" +
	"15.01.2026 12 274.30 183.90 46.10 0.00 0.00 230.00\n"

func TestSplitSpaces(t *testing.T) {
	tests := []struct {
		name, text string
		want       [][]string
	}{
		{
			"example", "15.11.2025 12 640.00 182.50 47.50 0.00 0.00 230.00\n15.12.2025 12 457.50 183.20 46.80 0.00 0.00 230.00",
			[][]string{{"15.11.2025", "12 640.00", "182.50", "47.50", "0.00", "0.00", "230.00"}, {"15.12.2025", "12 457.50", "183.20", "46.80", "0.00", "0.00", "230.00"}},
		},
		{
			"non-breaking thousands", "15.11.2025 12 640.00 182.50\n15.12.2025 1 250 000.00 5.00",
			[][]string{{"15.11.2025", "12 640.00", "182.50"}, {"15.12.2025", "1 250 000.00", "5.00"}},
		},
		{"comma decimals", "15.11.2025 12 640,00 182,50", [][]string{{"15.11.2025", "12 640,00", "182,50"}}},
		{"millions", "1 250 000.00 7.00", [][]string{{"1 250 000.00", "7.00"}}},
		{"negative", "15.11.2025 -12 640.00 −182.50 +5.00", [][]string{{"15.11.2025", "-12 640.00", "−182.50", "+5.00"}}},
		{"header words", "Due date 15.11.2025", [][]string{{"Due", "date", "15.11.2025"}}},
		{"empty lines and quotes", "\n\n\"15.11.2025\" 5.00\r\n   \n", [][]string{{"\"15.11.2025\"", "5.00"}}},
		{
			"two spaces, single space thousands", "15.11.2025  12 640.00  182.50  230.00\n15.12.2025  12 457.50  183.20  230.00",
			[][]string{{"15.11.2025", "12 640.00", "182.50", "230.00"}, {"15.12.2025", "12 457.50", "183.20", "230.00"}},
		},
		{
			"tabs", "15.11.2025\t12 640.00\t182.50\n15.12.2025\t12 457.50\t183.20",
			[][]string{{"15.11.2025", "12 640.00", "182.50"}, {"15.12.2025", "12 457.50", "183.20"}},
		},
		// Known limitation: a whole part of exactly three digits after a number looks like thousands.
		{"limitation", "15.11.2025 30 230.00", [][]string{{"15.11.2025", "30 230.00"}}},
		{"amount glued to text", "15.11.2025 182.50x 5.00", [][]string{{"15.11.2025", "182.50x", "5.00"}}},
		{"three decimals", "15.11.2025 182.505 5.00", [][]string{{"15.11.2025", "182.505", "5.00"}}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Split(tt.text, SeparatorSpaces)
			if !slices.EqualFunc(got, tt.want, slices.Equal) {
				t.Fatalf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestStatementsHaveNoSpaces(t *testing.T) {
	if slices.Contains(Separators, SeparatorSpaces) {
		t.Fatal("statements must not offer spaces")
	}
	if !slices.Contains(ScheduleSeparators, SeparatorSpaces) || !slices.Contains(ScheduleSeparators, ";") {
		t.Fatalf("schedule separators: %q", ScheduleSeparators)
	}
}

// commaVariant writes the amounts with decimal commas and leaves the dates alone.
func commaVariant(text string) string {
	var b strings.Builder
	for _, w := range strings.SplitAfter(text, " ") {
		if wholeAmount.MatchString(strings.TrimSpace(w)) {
			w = strings.Replace(w, ".", ",", 1)
		}
		b.WriteString(w)
	}
	return b.String()
}

func TestGuessScheduleSpaces(t *testing.T) {
	want := []string{"date", "left", "principal", "interest", "fee", "ignore", "total"}
	tests := []struct{ name, text, decimal string }{
		{"dot", pdfSchedule, "."},
		{"comma", commaVariant(pdfSchedule), ","},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := GuessSchedule(tt.text)
			if s.Separator != " " || s.Decimal != tt.decimal || s.FirstLine != 2 || s.Dates != "DD.MM.YYYY" || !slices.Equal(s.Columns, want) {
				t.Fatalf("settings: %+v", s)
			}
		})
	}
}

func TestGuessScheduleSpacesHeaderOfMoreWords(t *testing.T) {
	text := "Due date Balance after Principal Interest Total payment\n" +
		"15.11.2025 12 640.00 182.50 47.50 230.00\n15.12.2025 12 457.50 183.20 46.80 230.00\n15.01.2026 12 274.30 183.90 46.10 230.00\n"
	s := GuessSchedule(text)
	// The names do not line up with the cells, so the numbers decide.
	want := []string{"date", "left", "principal", "interest", "total"}
	if s.Separator != " " || s.FirstLine != 2 || !slices.Equal(s.Columns, want) {
		t.Fatalf("settings: %+v", s)
	}
}

func TestGuessScheduleSpacesWithoutHeader(t *testing.T) {
	s := GuessSchedule(strings.SplitN(pdfSchedule, "\n", 2)[1])
	want := []string{"date", "left", "principal", "interest", "ignore", "ignore", "total"}
	if s.Separator != " " || s.FirstLine != 1 || !slices.Equal(s.Columns, want) {
		t.Fatalf("settings: %+v", s)
	}
}

func TestGuessScheduleKeepsOtherSeparators(t *testing.T) {
	tests := []struct{ name, text, separator string }{
		{"semicolon", scheduleExample, ";"},
		{"tab", "Date\tBalance\tPrincipal\tInterest\n2026-05-15\t7225.00\t175.00\t37.00\n2026-06-15\t7049.00\t176.00\t36.00\n", "\t"},
		{"thousands commas", "15.05.2026,\"7,225.00\",175.00,37.00\n15.06.2026,\"7,049.00\",176.00,36.00\n", ","},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if s := GuessSchedule(tt.text); s.Separator != tt.separator {
				t.Fatalf("separator %q, want %q", s.Separator, tt.separator)
			}
		})
	}
}

func TestReadScheduleSpaces(t *testing.T) {
	s := GuessSchedule(pdfSchedule)
	res := ReadSchedule(Split(pdfSchedule, s.Separator), s, "2025-11-20")
	if len(res.Lines) != 3 || res.Width != 7 {
		t.Fatalf("lines: %+v width %d", res.Lines, res.Width)
	}
	l := res.Lines[0]
	if l.Status != StatusNew || l.Line != 2 || l.Date != "2025-11-15" || l.Principal != 18250 || l.Interest != 4750 || l.Fee != 0 {
		t.Fatalf("first line: %+v", l)
	}
	// The balance of the file is the one before the instalment: the line keeps what is left after it.
	if l.Left == nil || *l.Left != 1245750 {
		t.Fatalf("left: %v", l.Left)
	}
	if res.Lines[2].Principal != 18390 || res.Lines[2].Interest != 4610 {
		t.Fatalf("third line: %+v", res.Lines[2])
	}
	if res.Terms == nil || res.Terms.Balance != 1264000 || res.Terms.Payment != 23000 || res.Terms.Day != 15 || res.Terms.Last != "2026-01-15" {
		t.Fatalf("terms: %+v", res.Terms)
	}
}
