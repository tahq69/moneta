package importer

import (
	"strings"
	"unicode"
)

// Payments that do not come from a file (a bank connection, spec §8.5) go through the same
// Result. Their ids differ from the ids of files, so what is already there is found by
// day, amount and text.

// StatusSimilar is a payment with the day and amount of one in the account but another text.
// It is left out unless people say it is another payment.
const StatusSimilar = "similar"

// Amount reads an amount written with a point: "12.30".
func Amount(text string) (int64, bool) { return readAmount(text, ".") }

// FromLines makes a result of payments. Lines in another currency are skipped; with no
// currency given, the one most payments have counts.
func FromLines(lines []Line, currency string) Result {
	res := Result{Lines: lines}
	if currency == "" {
		res.skipOtherCurrencies()
	} else {
		res.Currency = currency
		for i, l := range res.Lines {
			if l.Status == StatusNew && l.Currency != "" && l.Currency != currency {
				res.Lines[i].Status, res.Lines[i].Problem, res.Lines[i].Value = StatusSkipped, "import.other_currency", l.Currency
			}
		}
	}
	for _, l := range res.Lines {
		res.From, res.To = minDate(res.From, l.Date), max(res.To, l.Date)
	}
	return res
}

// Known is a payment that is already in the account.
type Known struct {
	Date             string
	Amount, Fee      int64
	Who, Description string
}

// MarkKnown marks the new lines that are already in the account: the same day and money and
// the same text makes a line known, another text makes it similar. A payment answers for one
// line only, so two coffees of one day stay two payments.
func MarkKnown(lines []Line, known []Known) {
	used := make([]bool, len(known))
	mark := func(status string, same func(Line, Known) bool) {
		for i, l := range lines {
			if l.Status != StatusNew {
				continue
			}
			for j, k := range known {
				if !used[j] && l.Date == k.Date && l.Amount-l.Fee == k.Amount-k.Fee && same(l, k) {
					lines[i].Status, used[j] = status, true
					break
				}
			}
		}
	}
	// The same texts first, so that a similar line does not take the payment of an exact one.
	mark(StatusKnown, sameText)
	mark(StatusSimilar, func(Line, Known) bool { return true })
}

// sameText reports that a name or description of one is found in the other's. Banks write
// them with different punctuation, and not always in the same field.
func sameText(l Line, k Known) bool {
	for _, a := range []string{plain(l.Who), plain(l.Description)} {
		for _, b := range []string{plain(k.Who), plain(k.Description)} {
			if len(a) >= 3 && len(b) >= 3 && (strings.Contains(a, b) || strings.Contains(b, a)) {
				return true
			}
		}
	}
	// Payments without any text are the same when day and money are.
	return plain(l.Who+l.Description) == "" && plain(k.Who+k.Description) == ""
}

// plain keeps the letters and digits, in lower case.
func plain(text string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, text)
}
