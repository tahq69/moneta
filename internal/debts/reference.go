package debts

import (
	"strings"
	"unicode"
)

// ReferenceIn finds the number of a contract in the texts of a payment, for a rule that goes by
// the contract number when no debt has it (spec §6.7, unknown loans). The reference column comes
// first when the bank has one; else the word after a colon ("Aizdevuma pamatsumma: 12-345678"),
// else the first word with at least three digits. Empty: there is none.
func ReferenceIn(reference string, texts ...string) string {
	if r := clean(reference); numbered(r) {
		return r
	}
	for _, text := range texts {
		if _, after, found := strings.Cut(text, ":"); found {
			if words := strings.Fields(after); len(words) > 0 {
				if w := clean(words[0]); numbered(w) {
					return w
				}
			}
		}
	}
	for _, text := range texts {
		for word := range strings.FieldsSeq(text) {
			if w := clean(word); numbered(w) {
				return w
			}
		}
	}
	return ""
}

// clean takes away the marks around a word: "(NC-5518)," is "NC-5518".
func clean(word string) string {
	return strings.TrimFunc(word, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

// numbered words look like the number of a contract: at least three digits and four characters.
func numbered(word string) bool {
	digits := 0
	for _, r := range word {
		if unicode.IsDigit(r) {
			digits++
		}
	}
	return digits >= 3 && len([]rune(word)) >= 4
}
