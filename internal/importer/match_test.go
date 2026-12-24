package importer

import (
	"slices"
	"testing"
)

func TestMarkKnown(t *testing.T) {
	line := func(date string, amount int64, who, description string) Line {
		return Line{Status: StatusNew, Date: date, Amount: amount, Who: who, Description: description}
	}
	for name, tc := range map[string]struct {
		lines []Line
		known []Known
		want  []string
	}{
		"same text in another field": {
			[]Line{line("2026-03-05", -250, "", "Coffee Corner")},
			[]Known{{Date: "2026-03-05", Amount: -250, Who: "COFFEE-CORNER"}},
			[]string{StatusKnown},
		},
		"one payment answers for one line": {
			[]Line{line("2026-03-05", -250, "Coffee", ""), line("2026-03-05", -250, "Coffee", "")},
			[]Known{{Date: "2026-03-05", Amount: -250, Who: "Coffee"}},
			[]string{StatusKnown, StatusNew},
		},
		"other text is only similar": {
			[]Line{line("2026-03-05", -250, "Bakery", "")},
			[]Known{{Date: "2026-03-05", Amount: -250, Who: "Coffee"}},
			[]string{StatusSimilar},
		},
		"the exact line gets the payment first": {
			[]Line{line("2026-03-05", -250, "Bakery", ""), line("2026-03-05", -250, "Coffee", "")},
			[]Known{{Date: "2026-03-05", Amount: -250, Who: "Coffee"}},
			[]string{StatusNew, StatusKnown},
		},
		"another day or amount is new": {
			[]Line{line("2026-03-06", -250, "Coffee", ""), line("2026-03-05", -251, "Coffee", "")},
			[]Known{{Date: "2026-03-05", Amount: -250, Who: "Coffee"}},
			[]string{StatusNew, StatusNew},
		},
		"fee counts in the money": {
			[]Line{line("2026-03-05", -260, "Exchange", "")},
			[]Known{{Date: "2026-03-05", Amount: -250, Fee: 10, Who: "Exchange"}},
			[]string{StatusKnown},
		},
	} {
		MarkKnown(tc.lines, tc.known)
		var got []string
		for _, l := range tc.lines {
			got = append(got, l.Status)
		}
		if !slices.Equal(got, tc.want) {
			t.Errorf("%s: %v, want %v", name, got, tc.want)
		}
	}
}

func TestFromLines(t *testing.T) {
	lines := func() []Line {
		return []Line{
			{Status: StatusNew, Date: "2026-03-05", Currency: "EUR"},
			{Status: StatusNew, Date: "2026-03-01", Currency: "USD"},
			{Status: StatusNew, Date: "2026-03-09", Currency: "EUR"},
		}
	}
	res := FromLines(lines(), "")
	if res.Currency != "EUR" || res.Lines[1].Status != StatusSkipped || res.From != "2026-03-01" || res.To != "2026-03-09" {
		t.Errorf("most common: %+v", res)
	}
	res = FromLines(lines(), "USD")
	if res.Lines[0].Status != StatusSkipped || res.Lines[1].Status != StatusNew {
		t.Errorf("given: %+v", res.Lines)
	}
}
