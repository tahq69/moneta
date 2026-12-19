// Package importer reads bank statements (spec §8). It is pure: text in, lines out; the
// service decides what is new and writes it.
package importer

import (
	"errors"
	"slices"
)

// Roles say what a column of a statement holds. The UI has a name for each.
var Roles = []string{
	"ignore", "date", "who", "description", "amount", "out", "in", "direction",
	"fee", "balance", "currency", "reference", "time", "paymentId", "accountKey",
}

// Only these roles may be in several columns; the descriptions are joined.
var manyRoles = []string{"ignore", "description"}

var (
	Separators  = []string{";", ",", "\t"}
	Decimals    = []string{",", "."}
	DateFormats = []string{"DD.MM.YYYY", "YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"}
)

// LineRule is "the column with this number (from 0) holds this text".
type LineRule struct {
	Column int    `json:"column"`
	Value  string `json:"value"`
}

// Settings say how to read the cells of a statement and what each column holds.
type Settings struct {
	// Separator and Decimal have their enums in Schema: a tag cannot hold a comma.
	Separator string `json:"separator"`
	// The line of the first payment, from 1. The line above it has the names of the columns.
	FirstLine int      `json:"firstLine" minimum:"1"`
	Decimal   string   `json:"decimal"`
	Dates     string   `json:"dates" enum:"DD.MM.YYYY,YYYY-MM-DD,DD/MM/YYYY,MM/DD/YYYY"`
	Columns   []string `json:"columns" nullable:"false" maxItems:"200" enum:"ignore,date,who,description,amount,out,in,direction,fee,balance,currency,reference,time,paymentId,accountKey"`
	// With a "direction" column: the text that means money out.
	OutValue string `json:"outValue"`
	// Which lines are payments, and which hold the first and the last balance.
	Payments *LineRule `json:"payments,omitempty"`
	Opening  *LineRule `json:"opening,omitempty"`
	Closing  *LineRule `json:"closing,omitempty"`
}

// ErrSettings means settings that no statement can be read with.
var ErrSettings = errors.New("invalid statement settings")

// Check tells whether the settings can be used at all. They may still lack columns
// (Complete); a statement is then read without payments, as while a format is made.
func (s Settings) Check() error {
	if !slices.Contains(Separators, s.Separator) || !slices.Contains(Decimals, s.Decimal) ||
		!slices.Contains(DateFormats, s.Dates) || s.FirstLine < 1 {
		return ErrSettings
	}
	for i, role := range s.Columns {
		if !slices.Contains(Roles, role) {
			return ErrSettings
		}
		if !slices.Contains(manyRoles, role) && slices.Index(s.Columns, role) != i {
			return ErrSettings
		}
	}
	for _, rule := range []*LineRule{s.Payments, s.Opening, s.Closing} {
		if rule != nil && rule.Column < 0 {
			return ErrSettings
		}
	}
	return nil
}

// Complete tells whether payments can be read: a date, an amount, and the text of money
// out when a column gives the direction.
func (s Settings) Complete() bool {
	return s.has("date") && (s.has("amount") || s.has("out") || s.has("in")) &&
		(!s.has("direction") || s.OutValue != "")
}

func (s Settings) has(role string) bool { return slices.Contains(s.Columns, role) }

// column is the index of the column with the role, or -1.
func (s Settings) column(role string) int { return slices.Index(s.Columns, role) }

// Widened gives every column of a file a role, so the UI can show them all.
func (s Settings) Widened(width int) Settings {
	columns := slices.Clone(s.Columns)
	for len(columns) < width {
		columns = append(columns, "ignore")
	}
	s.Columns = columns
	return s
}
