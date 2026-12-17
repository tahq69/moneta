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
	// Cents: opening balance + sum(amount - fee). There are no payments before M2.
	Balance     int64
	HasPayments bool
}

func withBalance(a db.Account) Account { return Account{Account: a, Balance: a.OpeningBalance} }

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
	accounts := make([]Account, len(rows))
	for i, row := range rows {
		accounts[i] = withBalance(row)
	}
	return accounts, nil
}

// Save creates an account (id 0) or changes one.
func (s *Accounts) Save(ctx context.Context, user db.User, id int64, in AccountInput) (Account, error) {
	in, err := in.clean()
	if err != nil {
		return Account{}, err
	}
	var saved db.Account
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		saved, err = saveAccount(ctx, q, user.HouseholdID, id, in)
		return err
	})
	return withBalance(saved), err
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
	return withBalance(saved), nil
}

// Delete removes an account. From M2 on, only one without payments: those are archived.
func (s *Accounts) Delete(ctx context.Context, user db.User, id int64) error {
	n, err := s.store.DeleteAccount(ctx, db.DeleteAccountParams{ID: id, HouseholdID: user.HouseholdID})
	if err != nil {
		return fmt.Errorf("deleting the account: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
