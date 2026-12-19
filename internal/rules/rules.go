// Package rules decides which rule fits a payment (spec §7.1). Pure functions: no database. The
// service keeps the rules, runs them and remembers what they did.
package rules

import (
	"errors"
	"slices"
	"strings"
	"unicode"

	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
)

// Kinds of conditions.
const (
	KindText      = "text"
	KindDirection = "direction"
	KindAccount   = "account"
	KindAmount    = "amount"
)

// Places where a text is looked for. "any" is the name and the description together.
const (
	PlaceAny         = "any"
	PlaceWho         = "who"
	PlaceDescription = "description"
	PlaceReference   = "reference"
)

// How a text fits.
const (
	FitContains = "contains"
	FitIs       = "is"
	FitStarts   = "starts"
)

// How an amount fits. "about" is up to 10% more or less.
const (
	AmountIs      = "is"
	AmountAbout   = "about"
	AmountBetween = "between"
)

const (
	DirectionIn  = "in"
	DirectionOut = "out"
)

var (
	Places     = []string{PlaceAny, PlaceWho, PlaceDescription, PlaceReference}
	TextFits   = []string{FitContains, FitIs, FitStarts}
	AmountFits = []string{AmountIs, AmountAbout, AmountBetween}
	Directions = []string{DirectionIn, DirectionOut}
)

const (
	maxConditions = 20
	maxWords      = 50
	maxWordLength = 100
)

// Condition is one thing a payment must have. Which fields count depends on Kind. It is kept as
// JSON in the database, so the names of the fields never change.
type Condition struct {
	Kind      string   `json:"kind"`
	Place     string   `json:"place,omitempty"`
	Fit       string   `json:"fit,omitempty"`
	Words     []string `json:"words,omitempty"` // one of them is enough
	Direction string   `json:"direction,omitempty"`
	Account   int64    `json:"account,omitempty"`
	Amount    int64    `json:"amount,omitempty"` // cents without a sign
	To        int64    `json:"to,omitempty"`     // only for "between"
}

// Payment is what conditions look at.
type Payment struct {
	Account     int64
	Amount      int64 // negative: money out
	Who         string
	Description string
	Reference   string
}

// Rule is a rule as the engine needs it. The service knows what it gives.
type Rule struct {
	ID         int64
	On         bool
	Conditions []Condition
}

// ErrInvalid says that conditions cannot be used: something is missing or unknown.
var ErrInvalid = errors.New("invalid conditions")

// Clean tidies conditions as people send them: spaces around words, empty words, and fields that
// the kind does not use. Check them after.
func Clean(conditions []Condition) []Condition {
	out := make([]Condition, len(conditions))
	for i, c := range conditions {
		switch c.Kind {
		case KindText:
			var words []string
			for _, w := range c.Words {
				if w = strings.Join(strings.Fields(norm.NFC.String(w)), " "); w != "" {
					words = append(words, w)
				}
			}
			out[i] = Condition{Kind: c.Kind, Place: c.Place, Fit: c.Fit, Words: words}
		case KindDirection:
			out[i] = Condition{Kind: c.Kind, Direction: c.Direction}
		case KindAccount:
			out[i] = Condition{Kind: c.Kind, Account: c.Account}
		case KindAmount:
			n := Condition{Kind: c.Kind, Fit: c.Fit, Amount: abs(c.Amount)}
			if c.Fit == AmountBetween {
				n.To = abs(c.To)
			}
			out[i] = n
		default:
			out[i] = c
		}
	}
	return out
}

// Check tells whether conditions can be used: at least one, and each one complete.
func Check(conditions []Condition) error {
	if len(conditions) == 0 || len(conditions) > maxConditions {
		return ErrInvalid
	}
	for _, c := range conditions {
		ok := false
		switch c.Kind {
		case KindText:
			ok = slices.Contains(Places, c.Place) && slices.Contains(TextFits, c.Fit) &&
				len(c.Words) <= maxWords && slices.ContainsFunc(c.Words, func(w string) bool { return fold(w) != "" }) &&
				!slices.ContainsFunc(c.Words, func(w string) bool { return len([]rune(w)) > maxWordLength })
		case KindDirection:
			ok = slices.Contains(Directions, c.Direction)
		case KindAccount:
			ok = c.Account > 0
		case KindAmount:
			ok = slices.Contains(AmountFits, c.Fit) && c.Amount > 0 && (c.Fit != AmountBetween || c.To >= c.Amount)
		}
		if !ok {
			return ErrInvalid
		}
	}
	return nil
}

// Fits tells whether a payment has everything the conditions ask for. No conditions fit nothing.
func Fits(conditions []Condition, p Payment) bool {
	if len(conditions) == 0 {
		return false
	}
	for _, c := range conditions {
		if !fits(c, p) {
			return false
		}
	}
	return true
}

func fits(c Condition, p Payment) bool {
	switch c.Kind {
	case KindDirection:
		return (c.Direction == DirectionIn) == (p.Amount > 0)
	case KindAccount:
		return p.Account == c.Account
	case KindAmount:
		amount := abs(p.Amount)
		switch c.Fit {
		case AmountBetween:
			return amount >= c.Amount && amount <= c.To
		case AmountAbout:
			return abs(amount-c.Amount)*10 <= c.Amount
		default:
			return amount == c.Amount
		}
	case KindText:
		var text string
		switch c.Place {
		case PlaceWho:
			text = p.Who
		case PlaceDescription:
			text = p.Description
		case PlaceReference:
			text = p.Reference
		default:
			text = p.Who + " " + p.Description
		}
		text = fold(text)
		return slices.ContainsFunc(c.Words, func(word string) bool {
			word = foldWord(word)
			switch {
			case strings.TrimSpace(word) == "":
				return false
			case c.Fit == FitIs:
				return text == word
			case c.Fit == FitStarts:
				return strings.HasPrefix(text, word)
			default:
				return strings.Contains(text, word)
			}
		})
	}
	return false
}

// Decide returns the first rule that is on and fits the payment, or nil.
func Decide(rules []Rule, p Payment) *Rule {
	for i := range rules {
		if rules[i].On && Fits(rules[i].Conditions, p) {
			return &rules[i]
		}
	}
	return nil
}

var unmark = transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC)

// Fold makes texts comparable: lower case, without the marks over letters ("Krājrīks" is
// "krajriks"), and one space between words.
func Fold(text string) string { return fold(text) }

func fold(text string) string { return strings.TrimSpace(foldWord(text)) }

// foldWord folds what a rule looks for. A space at its end stays: the ready-made "bite " is a
// word of its own, and not the beginning of another one.
func foldWord(text string) string {
	out, _, err := transform.String(unmark, strings.ToLower(text))
	if err != nil {
		out = strings.ToLower(text)
	}
	var b strings.Builder
	space := false
	for _, r := range out {
		if unicode.IsSpace(r) {
			space = true
			continue
		}
		if space {
			b.WriteByte(' ')
			space = false
		}
		b.WriteRune(r)
	}
	if space {
		b.WriteByte(' ')
	}
	return b.String()
}

func abs(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}
