package service

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"moneta/internal/store"
	"moneta/internal/store/db"

	"golang.org/x/text/runes"
	"golang.org/x/text/transform"
	"golang.org/x/text/unicode/norm"
)

// Transactions are the payments of a household (spec §5): the list with its filters, the month
// summary, categories chosen by hand, notes, and payments in cash.
type Transactions struct {
	store *store.Store
	now   func() time.Time
}

func NewTransactions(s *store.Store) *Transactions { return &Transactions{store: s, now: time.Now} }

// PageSize is how many payments come at once.
const PageSize = 100

const (
	maxNote = 500
	maxWho  = 100
	// When a category was chosen: UTC with milliseconds, so choices in one second keep their order
	// and the text still sorts.
	classifiedFormat = "2006-01-02T15:04:05.000Z"
)

// Kinds of payments the list can be filtered by. Transfers (M5) and payments of debts (M6) are
// not there yet, so those find nothing.
var TransactionKinds = []string{"out", "in", "transfer", "debt"}

// Filters say which payments the list shows.
type Filters struct {
	Month    string // "2026-03", "all", or empty: the newest month that has payments
	Account  int64
	Category int64 // with the ones inside it
	None     bool  // only payments without a category
	Rule     int64 // only payments this rule sorted
	Kind     string
	Search   string
	Offset   int
}

// Transaction is a payment as the pages show it.
type Transaction struct {
	db.ListTransactionsBetweenRow
	Raw [][2]string // the line of the statement: names of columns and what they hold
}

// Part is a part of what was spent in a month. Category 0: without a category.
type Part struct {
	Category int64
	Amount   int64 // positive
	Inside   []Part
}

// Summary is what came in and went out in a month (spec §5.2). Other filters do not change it.
type Summary struct {
	Income   int64
	Spent    int64 // positive
	Unsorted int64 // payments without a category, in or out
	Parts    []Part
}

// Page is one page of the list.
type Page struct {
	Transactions []Transaction
	Count        int64 // all that fit the filters
	Sum          int64 // of all that fit the filters
	Month        string
	Months       []string // all months with payments, the oldest first
	Summary      Summary
}

// List returns the payments that fit the filters, the newest first, PageSize at a time.
func (s *Transactions) List(ctx context.Context, user db.User, f Filters) (Page, error) {
	var page Page
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		months, err := q.ListTransactionMonths(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing months: %w", err)
		}
		page.Months = months
		page.Month = f.Month
		if page.Month == "" {
			page.Month = "all"
			if len(months) > 0 {
				page.Month = months[len(months)-1]
			}
		}
		from, to := "0000-01-01", "9999-12-31"
		if page.Month != "all" {
			from, to = page.Month+"-01", page.Month+"-31"
		}
		rows, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
			HouseholdID: user.HouseholdID, FromDay: from, ToDay: to, MaxRows: -1,
		})
		if err != nil {
			return fmt.Errorf("listing payments: %w", err)
		}
		categories, err := q.ListCategories(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing categories: %w", err)
		}
		page.Summary = Summarize(rows, categories)
		fits := filter(rows, categories, f)
		page.Count = int64(len(fits))
		for _, r := range fits {
			page.Sum += r.Amount - r.Fee
		}
		end := min(f.Offset+PageSize, len(fits))
		for _, r := range fits[min(f.Offset, end):end] {
			page.Transactions = append(page.Transactions, Transaction{ListTransactionsBetweenRow: r, Raw: readRaw(r.Raw.String)})
		}
		return nil
	})
	return page, err
}

// Get returns one payment, with the line of its statement.
func (s *Transactions) Get(ctx context.Context, user db.User, id int64) (Transaction, error) {
	var out Transaction
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		t, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: id, HouseholdID: user.HouseholdID})
		if err != nil {
			return notFound(err)
		}
		day, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
			HouseholdID: user.HouseholdID, FromDay: t.BookedOn, ToDay: t.BookedOn, MaxRows: -1,
		})
		if err != nil {
			return fmt.Errorf("listing payments: %w", err)
		}
		for _, r := range day {
			if r.ID == id {
				out = Transaction{ListTransactionsBetweenRow: r, Raw: readRaw(r.Raw.String)}
				return nil
			}
		}
		return ErrNotFound
	})
	return out, err
}

func filter(rows []db.ListTransactionsBetweenRow, categories []db.Category, f Filters) []db.ListTransactionsBetweenRow {
	parentOf := map[int64]int64{}
	for _, c := range categories {
		parentOf[c.ID] = c.ParentID.Int64
	}
	words := fold(strings.TrimSpace(f.Search))
	return slices.DeleteFunc(slices.Clone(rows), func(r db.ListTransactionsBetweenRow) bool {
		category := r.CategoryID.Int64
		switch {
		case f.Account != 0 && r.AccountID != f.Account,
			f.None && r.CategoryID.Valid,
			f.Rule != 0 && r.ClassifiedByRuleID.Int64 != f.Rule,
			f.Category != 0 && category != f.Category && parentOf[category] != f.Category,
			f.Kind == "out" && r.Amount >= 0,
			f.Kind == "in" && r.Amount <= 0,
			f.Kind == "transfer" || f.Kind == "debt":
			return true
		}
		if words == "" {
			return false
		}
		return !slices.ContainsFunc([]string{r.Counterparty, r.Description, r.Reference, r.Note}, func(text string) bool {
			return strings.Contains(fold(text), words)
		})
	})
}

var unmark = transform.Chain(norm.NFD, runes.Remove(runes.In(unicode.Mn)), norm.NFC)

// fold makes a text easy to search: lower case, without the marks over letters ("Pārtika" is
// found by "partika").
func fold(text string) string {
	out, _, err := transform.String(unmark, strings.ToLower(text))
	if err != nil {
		return strings.ToLower(text)
	}
	return out
}

// readRaw reads the line of a statement. Imports before M3 kept only the cells.
func readRaw(raw string) [][2]string {
	if raw == "" {
		return nil
	}
	var pairs [][2]string
	if json.Unmarshal([]byte(raw), &pairs) == nil {
		return pairs
	}
	var cells []string
	if json.Unmarshal([]byte(raw), &cells) == nil {
		return rawLine(nil, cells)
	}
	return nil
}

// Summarize adds up a month: what came in, what was spent by category (the largest first, with
// the categories inside), and how many payments have no category. A payment counts as its
// category's kind, or by its sign when it has none. Money back in a spending category makes it
// smaller.
func Summarize(rows []db.ListTransactionsBetweenRow, categories []db.Category) Summary {
	byID := map[int64]db.Category{}
	for _, c := range categories {
		byID[c.ID] = c
	}
	var sum Summary
	var spending []db.ListTransactionsBetweenRow
	for _, r := range rows {
		if !r.CategoryID.Valid {
			sum.Unsorted++
		}
		kind := "spending"
		if c, ok := byID[r.CategoryID.Int64]; ok {
			kind = c.Kind
		} else if r.Amount > 0 {
			kind = "income"
		}
		if kind == "income" {
			sum.Income += r.Amount - r.Fee
		} else {
			sum.Spent -= r.Amount - r.Fee
			spending = append(spending, r)
		}
	}
	top := func(r db.ListTransactionsBetweenRow) int64 {
		if c, ok := byID[r.CategoryID.Int64]; ok && c.ParentID.Valid {
			return c.ParentID.Int64
		}
		return r.CategoryID.Int64
	}
	sum.Parts = parts(spending, top)
	for i, p := range sum.Parts {
		var inside []db.ListTransactionsBetweenRow
		for _, r := range spending {
			if top(r) == p.Category && r.CategoryID.Int64 != p.Category {
				inside = append(inside, r)
			}
		}
		sum.Parts[i].Inside = parts(inside, func(r db.ListTransactionsBetweenRow) int64 { return r.CategoryID.Int64 })
	}
	return sum
}

func parts(rows []db.ListTransactionsBetweenRow, idOf func(db.ListTransactionsBetweenRow) int64) []Part {
	amounts := map[int64]int64{}
	for _, r := range rows {
		amounts[idOf(r)] -= r.Amount - r.Fee
	}
	var out []Part
	for id, amount := range amounts {
		if amount > 0 {
			out = append(out, Part{Category: id, Amount: amount})
		}
	}
	slices.SortFunc(out, func(a, b Part) int {
		return cmp.Or(cmp.Compare(b.Amount, a.Amount), cmp.Compare(a.Category, b.Category))
	})
	return out
}

// Update sets the category and the note of a payment. A category that changes is chosen by hand,
// so it is locked: rules never change it. Without a category it has none again, and rules may
// sort it.
func (s *Transactions) Update(ctx context.Context, user db.User, id, category int64, note string) error {
	note = norm.NFC.String(strings.TrimSpace(note))
	if utf8.RuneCountInString(note) > maxNote {
		return ErrInvalidInput
	}
	return s.store.Tx(ctx, func(q *db.Queries) error {
		t, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: id, HouseholdID: user.HouseholdID})
		if err != nil {
			return notFound(err)
		}
		if t.CategoryID.Int64 != category {
			c, err := s.classify(ctx, q, user.HouseholdID, category)
			if err != nil {
				return err
			}
			err = q.SetTransactionCategory(ctx, db.SetTransactionCategoryParams{
				CategoryID: c.CategoryID, Source: c.Source, Locked: c.Locked, ClassifiedAt: c.ClassifiedAt,
				ID: id, HouseholdID: user.HouseholdID,
			})
			if err != nil {
				return fmt.Errorf("setting the category: %w", err)
			}
		}
		if err := q.SetTransactionNote(ctx, db.SetTransactionNoteParams{Note: note, ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("setting the note: %w", err)
		}
		return nil
	})
}

// choice is a category chosen by hand, or none. Rule is the rule that chose it before, when it
// stays.
type choice struct {
	CategoryID   sql.NullInt64
	Source       sql.NullString
	Locked       bool
	ClassifiedAt sql.NullString
	Rule         sql.NullInt64
}

func (s *Transactions) classify(ctx context.Context, q *db.Queries, householdID, category int64) (choice, error) {
	if category == 0 {
		return choice{}, nil
	}
	if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: category, HouseholdID: householdID}); err != nil {
		return choice{}, notFound(err)
	}
	return choice{
		CategoryID:   sql.NullInt64{Int64: category, Valid: true},
		Source:       sql.NullString{String: "manual", Valid: true},
		Locked:       true,
		ClassifiedAt: sql.NullString{String: s.now().UTC().Format(classifiedFormat), Valid: true},
	}, nil
}

// CashInput is a payment in cash as people write it down (spec §5.5).
type CashInput struct {
	Account  int64
	Date     string // "2026-03-05"
	Amount   int64  // cents; negative is money out
	Category int64  // 0: none
	Who      string
}

// SaveCash writes down a payment in cash, or changes one (id != 0). Only cash accounts have them:
// in an account with statements the next import would bring it again.
func (s *Transactions) SaveCash(ctx context.Context, user db.User, id int64, in CashInput) (int64, error) {
	in.Who = norm.NFC.String(strings.TrimSpace(in.Who))
	if utf8.RuneCountInString(in.Who) > maxWho {
		return 0, ErrInvalidInput
	}
	if in.Amount == 0 {
		return 0, ErrAmountRequired
	}
	day, err := time.Parse(time.DateOnly, in.Date)
	if err != nil {
		return 0, ErrDateInvalid
	}
	if day.Format(time.DateOnly) > s.now().Format(time.DateOnly) {
		return 0, ErrDateInFuture
	}
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		account, err := q.GetAccount(ctx, db.GetAccountParams{ID: in.Account, HouseholdID: user.HouseholdID})
		if err != nil {
			return notFound(err)
		}
		if account.Type != "cash" {
			return ErrNotCash
		}
		if in.Date < account.Since.String {
			return ErrDateBeforeStart
		}
		var old db.Transaction
		if id != 0 {
			old, err = q.GetTransaction(ctx, db.GetTransactionParams{ID: id, HouseholdID: user.HouseholdID})
			if err != nil {
				return notFound(err)
			}
			if old.BatchID.Valid {
				return ErrNotFound // rows from a bank are never changed like this
			}
		}
		c := choice{CategoryID: old.CategoryID, Source: old.Source, Locked: old.Locked, ClassifiedAt: old.ClassifiedAt, Rule: old.ClassifiedByRuleID}
		if id == 0 || old.CategoryID.Int64 != in.Category {
			if c, err = s.classify(ctx, q, user.HouseholdID, in.Category); err != nil {
				return err
			}
		}
		if id == 0 {
			id, err = q.CreateOwnTransaction(ctx, db.CreateOwnTransactionParams{
				HouseholdID: user.HouseholdID, AccountID: in.Account, BookedOn: in.Date, Amount: in.Amount,
				Counterparty: in.Who, CategoryID: c.CategoryID, Source: c.Source, Locked: c.Locked, ClassifiedAt: c.ClassifiedAt,
			})
			if err != nil {
				return fmt.Errorf("saving the payment: %w", err)
			}
			// Without a category the rules are asked, as on import (spec §5.5).
			created := id
			return classifyNew(ctx, q, user.HouseholdID, s.now().UTC().Format(classifiedFormat),
				func(r db.ListTransactionsBetweenRow) bool { return r.ID == created })
		}
		_, err = q.UpdateOwnTransaction(ctx, db.UpdateOwnTransactionParams{
			AccountID: in.Account, BookedOn: in.Date, Amount: in.Amount, Counterparty: in.Who,
			CategoryID: c.CategoryID, Source: c.Source, Locked: c.Locked, ClassifiedAt: c.ClassifiedAt,
			ClassifiedByRuleID: c.Rule, ID: id, HouseholdID: user.HouseholdID,
		})
		if err != nil {
			return fmt.Errorf("saving the payment: %w", err)
		}
		return nil
	})
	return id, err
}

// DeleteCash deletes a payment in cash. Rows from a bank can never be deleted.
func (s *Transactions) DeleteCash(ctx context.Context, user db.User, id int64) error {
	n, err := s.store.DeleteOwnTransaction(ctx, db.DeleteOwnTransactionParams{ID: id, HouseholdID: user.HouseholdID})
	if err != nil {
		return fmt.Errorf("deleting the payment: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
