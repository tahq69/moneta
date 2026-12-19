package importer

import (
	"regexp"
	"slices"
	"strings"
)

// Fits tells whether a format fits a statement: the names of its columns are the same, or,
// for formats whose files differ in the language of those names, its rule finds payments.
func Fits(s Settings, headers []string, rows [][]string) bool {
	if s.Check() != nil {
		return false
	}
	if i := s.FirstLine - 2; len(headers) > 0 && i >= 0 && i < len(rows) && sameNames(rows[i], headers) {
		return true
	}
	if s.Payments == nil || !s.Complete() {
		return false
	}
	return slices.ContainsFunc(Read(rows, s).Lines, func(l Line) bool { return l.Status == StatusNew })
}

func sameNames(a, b []string) bool {
	a, b = withoutEmptyEnd(a), withoutEmptyEnd(b)
	return slices.EqualFunc(a, b, func(x, y string) bool { return strings.EqualFold(strings.TrimSpace(x), strings.TrimSpace(y)) })
}

func withoutEmptyEnd(cells []string) []string {
	for len(cells) > 0 && strings.TrimSpace(cells[len(cells)-1]) == "" {
		cells = cells[:len(cells)-1]
	}
	return cells
}

// Headers are the names of the columns in a statement read with the settings, for a new format.
func Headers(rows [][]string, s Settings) []string {
	if i := s.FirstLine - 2; i >= 0 && i < len(rows) {
		return withoutEmptyEnd(rows[i])
	}
	return []string{}
}

// Words in the names of columns, in this order: "Debit/Credit" is the direction, not money out.
var roleWords = []struct {
	role  string
	words *regexp.Regexp
}{
	{"direction", regexp.MustCompile(`(?i)debit\s*/\s*credit|debets\s*/\s*kredīts|дебет\s*/\s*кредит|^d\s*/\s*k$`)},
	{"date", regexp.MustCompile(`(?i)date|datums|дата`)},
	{"who", regexp.MustCompile(`(?i)payee|payer|beneficiary|counterparty|name|saņēmējs|maksātājs|получатель|плательщик`)},
	{"description", regexp.MustCompile(`(?i)details|description|purpose|informācija|mērķis|detaļas|назначение|описание|детали`)},
	{"out", regexp.MustCompile(`(?i)^(debit|debets|дебет|money out|out)$`)},
	{"in", regexp.MustCompile(`(?i)^(credit|kredīts|кредит|money in|in)$`)},
	{"fee", regexp.MustCompile(`(?i)fee|komisija|комиссия`)},
	{"amount", regexp.MustCompile(`(?i)amount|summa|sum|сумма`)},
	{"balance", regexp.MustCompile(`(?i)balance|atlikums|остаток|баланс`)},
	{"currency", regexp.MustCompile(`(?i)currency|valūta|валюта`)},
}

// Guess makes settings for a statement that no format fits, as a start for the user.
func Guess(text string) Settings {
	s := Settings{Separator: guessSeparator(text), Decimal: ".", Dates: DateFormats[0], OutValue: ""}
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
	for _, row := range rows {
		width = max(width, len(row))
	}
	s.Columns = slices.Repeat([]string{"ignore"}, width)
	s.FirstLine = max(first, 0) + 1
	if first > 0 {
		for c, name := range rows[first-1] {
			for _, rw := range roleWords {
				if rw.words.MatchString(name) && (rw.role == "description" || !s.has(rw.role)) {
					s.Columns[c] = rw.role
					break
				}
			}
		}
	}
	if dateColumn >= 0 && !s.has("date") {
		s.Columns[dateColumn] = "date"
	}
	if first >= 0 && slices.ContainsFunc(rows[first], func(cell string) bool { return commaCents.MatchString(cell) }) {
		s.Decimal = ","
	}
	return s
}

var commaCents = regexp.MustCompile(`\d,\d{2}$`)

// guessSeparator picks the separator that is in most of the first lines.
func guessSeparator(text string) string {
	best, bestCount := Separators[0], -1
	for _, sep := range Separators {
		count, lines := 0, 0
		for line := range strings.Lines(text) {
			if lines++; lines > 20 {
				break
			}
			count += strings.Count(line, sep)
		}
		if count > bestCount {
			best, bestCount = sep, count
		}
	}
	return best
}
