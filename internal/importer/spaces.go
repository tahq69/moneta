package importer

import (
	"regexp"
	"slices"
	"strings"
)

// SeparatorSpaces is the separator of schedules copied from a PDF: spaces split the columns and the
// thousands alike. Only schedules offer it (ScheduleSeparators); statements never do.
const SeparatorSpaces = " "

// ScheduleSeparators are the separators a schedule can be split by: those of statements and spaces.
var ScheduleSeparators = append(slices.Clone(Separators), SeparatorSpaces)

const amountCore = `[-−+]?\d{1,3}(?:[ \x{00A0}\x{202F}]\d{3})*[.,]\d{2}`

var (
	// An amount at the start of the rest of a line, ending at white space or at the end of the line.
	amountAt    = regexp.MustCompile(`^(` + amountCore + `)(?:\s|$)`)
	wholeAmount = regexp.MustCompile(`^` + amountCore + `$`)
	gaps        = regexp.MustCompile(`\t|\s{2,}`)
	wideGap     = regexp.MustCompile(`\s{2,}`)
)

// splitSpaces cuts text into rows for the separator SeparatorSpaces: by tabs and gaps of two spaces or
// more when the text is laid out that way, otherwise by reading the amounts and the words one by one.
func splitSpaces(text string) [][]string {
	lines := slices.Collect(strings.Lines(text))
	byGaps := strings.Contains(text, "\t")
	if !byGaps {
		dated, wide := 0, 0
		for _, line := range lines {
			if hasDate(line) {
				dated++
				if wideGap.MatchString(strings.TrimSpace(line)) {
					wide++
				}
			}
		}
		byGaps = dated > 0 && wide*100 >= dated*80
	}
	var rows [][]string
	for _, line := range lines {
		line = strings.TrimRight(line, "\r\n")
		var cells []string
		if byGaps {
			cells = gaps.Split(strings.TrimSpace(line), -1)
		} else {
			cells = tokens(line)
		}
		if row := trimmed(cells); row != nil {
			rows = append(rows, row)
		}
	}
	return rows
}

// tokens reads a line from left to right: an amount (its thousands may be separated by spaces) or a run of
// characters that are not white space. A whole part of exactly three digits directly after another number
// cannot be told from thousands: "30 230.00" is one amount.
func tokens(line string) []string {
	var out []string
	rest := strings.TrimSpace(line)
	for rest != "" {
		n := 0
		if m := amountAt.FindStringSubmatch(rest); m != nil {
			n = len(m[1])
		} else {
			n = strings.IndexAny(rest, " \t\r\n\f\v")
			if n < 0 {
				n = len(rest)
			}
		}
		out = append(out, rest[:n])
		rest = strings.TrimLeft(rest[n:], " \t\r\n\f\v")
	}
	return out
}

func hasDate(line string) bool {
	for _, word := range strings.Fields(line) {
		for _, format := range DateFormats {
			if _, _, ok := readWhen(word, format); ok {
				return true
			}
		}
	}
	return false
}

// looksSpaced tells whether a schedule is written with spaces between the columns and no other separator:
// no tab, no semicolon, commas only as decimal commas, and amounts on at least two dated lines.
func looksSpaced(text string) bool {
	if strings.ContainsAny(text, "\t;") {
		return false
	}
	for i := 0; i < len(text); i++ {
		if text[i] != ',' {
			continue
		}
		digit := func(j int) bool { return j >= 0 && j < len(text) && text[j] >= '0' && text[j] <= '9' }
		if !digit(i-1) || !digit(i+1) || !digit(i+2) || digit(i+3) {
			return false
		}
	}
	count := 0
	for line := range strings.Lines(text) {
		cells := tokens(line)
		if slices.ContainsFunc(cells, anyDate) &&
			countFunc(cells, wholeAmount.MatchString) >= 3 {
			count++
		}
	}
	return count >= 2
}

func anyDate(cell string) bool {
	return slices.ContainsFunc(DateFormats, func(format string) bool { _, _, ok := readWhen(cell, format); return ok })
}

func countFunc(cells []string, f func(string) bool) int {
	n := 0
	for _, c := range cells {
		if f(c) {
			n++
		}
	}
	return n
}
