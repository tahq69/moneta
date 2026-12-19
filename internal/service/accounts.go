package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"moneta/internal/store"
	"moneta/internal/store/db"

	"golang.org/x/text/unicode/norm"
)

// AccountTypes are the kinds of accounts (spec §4.1); the UI names them.
var AccountTypes = []string{"checking", "card", "savings", "investment", "cash", "loan"}

// TaxKinds say what paying into an investment account may give back (spec §7.11).
var TaxKinds = []string{"pension", "life"}

// Accounts manages the household's accounts.
type Accounts struct {
	store *store.Store
}

func NewAccounts(s *store.Store) *Accounts { return &Accounts{store: s} }

// Account is an account with what follows from its payments.
type Account struct {
	db.Account
	// Cents: opening balance + sum(amount - fee).
	Balance     int64
	HasPayments bool
	// No statement was ever imported into it.
	NoStatements bool
	// The account numbers Moneta learned from its statements, and the names it is known by in the
	// statements of other accounts, learned from transfers (spec §4.3).
	Keys  []db.AccountStatementKey
	Names []db.AccountName
	// Cash only: the last count, and what Moneta did not know of then (negative: money was missing).
	Counted *Counted
}

// Counted is the last count of a wallet.
type Counted struct {
	Date       string
	Difference int64
}

// withDetails adds to accounts what follows from their payments and imports.
func withDetails(ctx context.Context, q *db.Queries, householdID int64, rows ...db.Account) ([]Account, error) {
	totals, err := q.ListAccountTotals(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("adding up accounts: %w", err)
	}
	imported, err := q.ListImportedAccounts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing imported accounts: %w", err)
	}
	keys, err := q.ListStatementKeys(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing statement keys: %w", err)
	}
	names, err := q.ListAccountNames(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing names of accounts: %w", err)
	}
	counts, err := q.ListCashCounts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing counts: %w", err)
	}
	accounts := make([]Account, len(rows))
	for i, row := range rows {
		a := Account{Account: row, Balance: row.OpeningBalance, NoStatements: !slices.Contains(imported, row.ID)}
		if t := slices.IndexFunc(totals, func(t db.ListAccountTotalsRow) bool { return t.AccountID == row.ID }); t >= 0 {
			a.Balance += totals[t].Total
			a.HasPayments = totals[t].Payments > 0
		}
		for _, k := range keys {
			if k.AccountID == row.ID {
				a.Keys = append(a.Keys, k)
			}
		}
		for _, n := range names {
			if n.AccountID == row.ID {
				a.Names = append(a.Names, n)
			}
		}
		for _, c := range counts { // in the order of their days: the last one stays
			if c.AccountID != row.ID {
				continue
			}
			a.Counted = &Counted{Date: c.Day}
			if c.TransactionID.Valid {
				t, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: c.TransactionID.Int64, HouseholdID: householdID})
				if err != nil && !errors.Is(err, sql.ErrNoRows) {
					return nil, fmt.Errorf("getting the row of a count: %w", err)
				}
				a.Counted.Difference = t.Amount
			}
		}
		accounts[i] = a
	}
	return accounts, nil
}

func (s *Accounts) one(ctx context.Context, householdID int64, row db.Account) (Account, error) {
	accounts, err := withDetails(ctx, s.store.Queries, householdID, row)
	if err != nil {
		return Account{}, err
	}
	return accounts[0], nil
}

// AccountInput is what the account form and the first-run wizard send.
type AccountInput struct {
	// The person who owns it; nil when the household shares it.
	Owner          *int64
	Bank           string // empty for cash
	Type           string
	Label          string
	OpeningBalance int64
	// "pension" or "life" for an investment account that gives tax back; "" otherwise.
	Tax string
	// The day of the opening balance ("2026-03-05"); cash only, and needed there.
	Since string
}

// clean validates the input and brings it into the form that is stored.
func (in AccountInput) clean() (AccountInput, error) {
	if !slices.Contains(AccountTypes, in.Type) {
		return in, ErrInvalidInput
	}
	in.Label = norm.NFC.String(strings.TrimSpace(in.Label))
	in.Bank = norm.NFC.String(strings.TrimSpace(in.Bank))
	if in.Type == "cash" {
		in.Bank = ""
	} else if in.Bank == "" {
		return in, ErrBankRequired
	}
	if in.Tax != "" && (in.Type != "investment" || !slices.Contains(TaxKinds, in.Tax)) {
		return in, ErrInvalidInput
	}
	if (in.Since != "") != (in.Type == "cash") {
		if in.Since == "" {
			return in, ErrDateInvalid
		}
		return in, ErrInvalidInput
	}
	if in.Since != "" {
		if _, err := time.Parse(time.DateOnly, in.Since); err != nil {
			return in, ErrDateInvalid
		}
	}
	return in, nil
}

// sameName tells whether the account would be called the same as a (spec §4.2): the name
// is made of owner, bank, type and label, and letter case does not make it different.
func (in AccountInput) sameName(a db.Account) bool {
	owner := sql.NullInt64{}
	if in.Owner != nil {
		owner = sql.NullInt64{Int64: *in.Owner, Valid: true}
	}
	return a.OwnerID == owner && a.Type == in.Type &&
		strings.EqualFold(a.Bank, in.Bank) && strings.EqualFold(a.Label, in.Label)
}

// List returns all accounts of the user's household, archived ones too.
func (s *Accounts) List(ctx context.Context, user db.User) ([]Account, error) {
	rows, err := s.store.ListAccounts(ctx, user.HouseholdID)
	if err != nil {
		return nil, fmt.Errorf("listing accounts: %w", err)
	}
	return withDetails(ctx, s.store.Queries, user.HouseholdID, rows...)
}

// Save creates an account (id 0) or changes one.
func (s *Accounts) Save(ctx context.Context, user db.User, id int64, in AccountInput) (Account, error) {
	in, err := in.clean()
	if err != nil {
		return Account{}, err
	}
	var saved db.Account
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		if saved, err = saveAccount(ctx, q, user.HouseholdID, id, in); err != nil {
			return err
		}
		// A new opening balance changes what counts of the cash found; a new type, the mirrors.
		return settle(ctx, q, user.HouseholdID)
	})
	if err != nil {
		return Account{}, err
	}
	return s.one(ctx, user.HouseholdID, saved)
}

// saveAccount writes a cleaned input. It checks that the owner is in the household and that
// no other account has the same name, so a label is needed to tell them apart.
func saveAccount(ctx context.Context, q *db.Queries, householdID, id int64, in AccountInput) (db.Account, error) {
	owner := sql.NullInt64{}
	if in.Owner != nil {
		if _, err := q.GetUser(ctx, db.GetUserParams{ID: *in.Owner, HouseholdID: householdID}); errors.Is(err, sql.ErrNoRows) {
			return db.Account{}, ErrNotFound
		} else if err != nil {
			return db.Account{}, fmt.Errorf("reading the owner: %w", err)
		}
		owner = sql.NullInt64{Int64: *in.Owner, Valid: true}
	}
	all, err := q.ListAccounts(ctx, householdID)
	if err != nil {
		return db.Account{}, fmt.Errorf("listing accounts: %w", err)
	}
	if id != 0 && !slices.ContainsFunc(all, func(a db.Account) bool { return a.ID == id }) {
		return db.Account{}, ErrNotFound
	}
	if slices.ContainsFunc(all, func(a db.Account) bool { return a.ID != id && in.sameName(a) }) {
		return db.Account{}, ErrAccountNameTaken
	}

	since := sql.NullString{String: in.Since, Valid: in.Since != ""}
	tax := sql.NullString{String: in.Tax, Valid: in.Tax != ""}
	var saved db.Account
	if id == 0 {
		saved, err = q.CreateAccount(ctx, db.CreateAccountParams{
			HouseholdID: householdID, OwnerID: owner, Bank: in.Bank, Type: in.Type, Label: in.Label,
			OpeningBalance: in.OpeningBalance, Since: since, Tax: tax,
		})
	} else {
		saved, err = q.UpdateAccount(ctx, db.UpdateAccountParams{
			OwnerID: owner, Bank: in.Bank, Type: in.Type, Label: in.Label,
			OpeningBalance: in.OpeningBalance, Since: since, Tax: tax,
			ID: id, HouseholdID: householdID,
		})
	}
	if err != nil {
		return db.Account{}, fmt.Errorf("saving the account: %w", err)
	}
	return saved, nil
}

// SetArchived hides an account from pickers and totals, or brings it back. Its history stays.
func (s *Accounts) SetArchived(ctx context.Context, user db.User, id int64, archived bool) (Account, error) {
	saved, err := s.store.SetAccountArchived(ctx, db.SetAccountArchivedParams{
		Archived: archived, ID: id, HouseholdID: user.HouseholdID,
	})
	if errors.Is(err, sql.ErrNoRows) {
		return Account{}, ErrNotFound
	}
	if err != nil {
		return Account{}, fmt.Errorf("archiving the account: %w", err)
	}
	return s.one(ctx, user.HouseholdID, saved)
}

// Delete removes an account without payments. One with payments is archived instead.
func (s *Accounts) Delete(ctx context.Context, user db.User, id int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		payments, err := q.CountAccountTransactions(ctx, db.CountAccountTransactionsParams{AccountID: id, HouseholdID: user.HouseholdID})
		if err != nil {
			return fmt.Errorf("counting payments: %w", err)
		}
		if payments > 0 {
			return ErrAccountHasPayments
		}
		n, err := q.DeleteAccount(ctx, db.DeleteAccountParams{ID: id, HouseholdID: user.HouseholdID})
		if err != nil {
			return fmt.Errorf("deleting the account: %w", err)
		}
		if n == 0 {
			return ErrNotFound
		}
		return nil
	})
}
