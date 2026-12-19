package service

import (
	"context"
	"fmt"
	"strings"

	"moneta/internal/debts"
	"moneta/internal/store/db"
)

// debtBook is what rules about debts need to know of the debts of a household: which one a
// payment pays, and how much of it is interest.
type debtBook struct {
	debts []bookDebt
}

type bookDebt struct {
	db.Debt
	folded   string // the contract number, easy to search
	schedule []debts.Instalment
}

// minReference is how long a contract number must be before Moneta looks for it in payments.
const minReference = 3

func loadBook(ctx context.Context, q *db.Queries, householdID int64) (*debtBook, error) {
	list, err := q.ListDebts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing debts: %w", err)
	}
	rows, err := q.ListHouseholdInstalments(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing instalments: %w", err)
	}
	book := &debtBook{}
	for _, d := range list {
		b := bookDebt{Debt: d, folded: fold(strings.TrimSpace(d.Reference))}
		for _, r := range rows {
			if r.DebtID == d.ID {
				b.schedule = append(b.schedule, instalmentOf(r))
			}
		}
		book.debts = append(book.debts, b)
	}
	return book, nil
}

func instalmentOf(r db.DebtInstalment) debts.Instalment {
	return debts.Instalment{Date: r.DueOn, Principal: r.Principal, Interest: r.Interest, Fee: r.Fee}
}

// debtOf is the debt a rule about debts gives a payment: its own, or the one whose contract number
// stands in the payment (the longest number wins). Nil: none.
func (b *debtBook) debtOf(rule db.Rule, p db.ListTransactionsBetweenRow) *bookDebt {
	if b == nil {
		return nil
	}
	if !rule.DebtByReference {
		for i := range b.debts {
			if b.debts[i].ID == rule.DebtID.Int64 {
				return &b.debts[i]
			}
		}
		return nil
	}
	text := fold(p.Counterparty + " " + p.Description + " " + p.Reference)
	var found *bookDebt
	for i := range b.debts {
		d := &b.debts[i]
		if len([]rune(d.folded)) >= minReference && strings.Contains(text, d.folded) &&
			(found == nil || len(d.folded) > len(found.folded)) {
			found = d
		}
	}
	return found
}

// interest is how much of a payment is interest, by what is in it: nothing, all of it, or for
// both the interest (and fees) of the instalment of that month, else what the rate gives on the
// balance. Never more than the payment.
func (d *bookDebt) interest(p db.ListTransactionsBetweenRow, part string) int64 {
	paid := -p.Amount
	if paid <= 0 {
		return 0
	}
	switch part {
	case "principal":
		return 0
	case "interest":
		return paid
	}
	month := p.BookedOn[:7]
	for _, row := range d.schedule {
		if strings.HasPrefix(row.Date, month) {
			return min(paid, row.Interest+row.Fee)
		}
	}
	return min(paid, debts.MonthlyInterest(d.Balance, d.Rate))
}
