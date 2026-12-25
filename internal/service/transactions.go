package service

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"moneta/internal/store"
	"moneta/internal/store/db"
	"moneta/internal/transfers"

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

// Kinds of payments the list can be filtered by.
var TransactionKinds = []string{"out", "in", "transfer", "debt"}

// Filters say which payments the list shows.
type Filters struct {
	Month    string  // "2026-03", a year "2026", "all", or empty: the newest month that has payments
	Accounts []int64 // none: all of them
	Category int64   // with the ones inside it
	None     bool    // only payments without a category
	Rule     int64   // only payments this rule sorted
	Debt     int64   // only payments of this debt
	Series   int64   // only payments of this recurring payment
	Tag      int64   // only payments with this tag
	Kind     string
	Search   string
	// The smallest and the largest size in cents, whether money came in or went out. 0: no end.
	AmountFrom int64
	AmountTo   int64
	Offset     int
}

// Transaction is a payment as the pages show it.
type Transaction struct {
	db.ListTransactionsBetweenRow
	Raw  [][2]string // the line of the statement: names of columns and what they hold
	Tags []TagLink   // set by the lists and by Get
}

// Part is a part of what was spent in a month. Category 0: without a category, unless it is the
// part of the payments of debts.
type Part struct {
	Category int64
	Debts    bool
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

// Check is a payment that may be a transfer, with the payments that may be its other side.
type Check struct {
	Payment Transaction
	Sides   []Transaction
}

// Page is one page of the list.
type Page struct {
	Transactions []Transaction
	Count        int64 // all that fit the filters
	Sum          int64 // of all that fit the filters
	Month        string
	Months       []string // all months with payments, the oldest first
	Summary      Summary
	// Of the month: payments that may be transfers, and cash taken out when it is not clear
	// whose wallet it went to.
	Checks      []Check
	Withdrawals []Transaction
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
		switch {
		case len(page.Month) == len("2026"):
			from, to = page.Month+"-01-01", page.Month+"-12-31"
		case page.Month != "all":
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
		book, err := loadTags(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		fits := filter(rows, categories, f, book)
		page.Count = int64(len(fits))
		for _, r := range fits {
			page.Sum += r.Amount - r.Fee
			if f.joins(r) {
				page.Sum -= r.Amount // between own accounts only the fee is gone
			}
		}
		end := min(f.Offset+PageSize, len(fits))
		for _, r := range fits[min(f.Offset, end):end] {
			page.Transactions = append(page.Transactions, Transaction{ListTransactionsBetweenRow: r, Raw: readRaw(r.Raw.String)})
		}
		book.attach(page.Transactions)
		if page.Checks, err = checksOf(ctx, q, user.HouseholdID, rows, from, to); err != nil {
			return err
		}
		page.Withdrawals, err = withdrawalsOf(ctx, q, user.HouseholdID, rows, categories)
		return err
	})
	return page, err
}

// checksOf returns the payments of some days that may be transfers, and are not clear (spec
// §7.2). Clear pairs that are not joined yet (a payment in cash, say) are asked about too.
func checksOf(ctx context.Context, q *db.Queries, householdID int64, inside []db.ListTransactionsBetweenRow, from, to string) ([]Check, error) {
	around, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
		HouseholdID: householdID, FromDay: shiftDay(from, -transfers.Window), ToDay: shiftDay(to, transfers.Window), MaxRows: -1,
	})
	if err != nil {
		return nil, fmt.Errorf("listing payments: %w", err)
	}
	accounts, err := matchAccounts(ctx, q, householdID)
	if err != nil {
		return nil, err
	}
	rows := make([]transfers.Row, len(around))
	for i, r := range around {
		rows[i] = matchRow(r)
	}
	pairs, checks := transfers.Match(rows, accounts, nil)
	for _, p := range pairs {
		checks = append(checks, transfers.Check{Payment: p[0], Sides: []int64{p[1]}})
	}
	all := byID(around)
	shown := byID(inside)
	var out []Check
	for _, c := range checks {
		if _, ok := shown[c.Payment]; !ok {
			continue
		}
		check := Check{Payment: Transaction{ListTransactionsBetweenRow: all[c.Payment]}}
		for _, id := range c.Sides {
			check.Sides = append(check.Sides, Transaction{ListTransactionsBetweenRow: all[id]})
		}
		out = append(out, check)
	}
	slices.SortFunc(out, func(a, b Check) int {
		return cmp.Or(strings.Compare(b.Payment.BookedOn, a.Payment.BookedOn), cmp.Compare(b.Payment.ID, a.Payment.ID))
	})
	return out, nil
}

// matchAccounts returns the own accounts as the matcher sees them, with the names they were
// learned by.
func matchAccounts(ctx context.Context, q *db.Queries, householdID int64) ([]transfers.Account, error) {
	list, err := q.ListAccounts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing accounts: %w", err)
	}
	names, err := q.ListAccountNames(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing names of accounts: %w", err)
	}
	out := make([]transfers.Account, len(list))
	for i, a := range list {
		out[i] = transfers.Account{ID: a.ID, Bank: a.Bank}
		for _, n := range names {
			if n.AccountID == a.ID {
				out[i].Names = append(out[i].Names, n.Shown)
			}
		}
	}
	return out, nil
}

// withdrawalsOf returns cash taken out (spec §7.2) that went to no wallet yet, and that people
// did not say is no transfer: only from the day the first wallet starts.
func withdrawalsOf(ctx context.Context, q *db.Queries, householdID int64, rows []db.ListTransactionsBetweenRow, categories []db.Category) ([]Transaction, error) {
	i := slices.IndexFunc(categories, func(c db.Category) bool { return c.SeedKey.String == seedWithdrawals })
	if i < 0 {
		return nil, nil
	}
	wallets, err := walletsOf(ctx, q, householdID)
	if err != nil || len(wallets) == 0 {
		return nil, err
	}
	first := slices.MinFunc(wallets, func(a, b transfers.Wallet) int { return strings.Compare(a.Since, b.Since) }).Since
	var out []Transaction
	for _, r := range rows {
		if r.CategoryID.Int64 == categories[i].ID && !isLeg(r) && !r.NotTransfer && r.Amount < 0 && r.BookedOn >= first {
			out = append(out, Transaction{ListTransactionsBetweenRow: r})
		}
	}
	return out, nil
}

// walletsOf returns the cash accounts that are not archived.
func walletsOf(ctx context.Context, q *db.Queries, householdID int64) ([]transfers.Wallet, error) {
	list, err := q.ListAccounts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing accounts: %w", err)
	}
	var out []transfers.Wallet
	for _, a := range list {
		if a.Type == "cash" && !a.Archived {
			out = append(out, transfers.Wallet{ID: a.ID, Owner: a.OwnerID.Int64, Since: a.Since.String})
		}
	}
	return out, nil
}

// shiftDay moves a day ("2026-03-05", or "2026-03-31" of a short month) by some days.
func shiftDay(day string, by int) string {
	switch day {
	case "0000-01-01", "9999-12-31":
		return day
	}
	t, err := time.Parse(time.DateOnly, day[:8]+"01")
	if err != nil {
		return day
	}
	var d int
	if _, err := fmt.Sscanf(day[8:], "%d", &d); err != nil {
		return day
	}
	return t.AddDate(0, 0, d-1+by).Format(time.DateOnly)
}

// Get returns one payment, with the line of its statement.
func (s *Transactions) Get(ctx context.Context, user db.User, id int64) (Transaction, error) {
	var out Transaction
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		r, err := rowOf(ctx, q, user.HouseholdID, id)
		out = Transaction{ListTransactionsBetweenRow: r, Raw: readRaw(r.Raw.String)}
		if err != nil {
			return err
		}
		book, err := loadTags(ctx, q, user.HouseholdID)
		out.Tags = book.of(r.ID)
		return err
	})
	return out, err
}

// rowOf returns one payment as the lists have it.
func rowOf(ctx context.Context, q *db.Queries, householdID, id int64) (db.ListTransactionsBetweenRow, error) {
	t, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: id, HouseholdID: householdID})
	if err != nil {
		return db.ListTransactionsBetweenRow{}, notFound(err)
	}
	day, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
		HouseholdID: householdID, FromDay: t.BookedOn, ToDay: t.BookedOn, MaxRows: -1,
	})
	if err != nil {
		return db.ListTransactionsBetweenRow{}, fmt.Errorf("listing payments: %w", err)
	}
	for _, r := range day {
		if r.ID == id {
			return r, nil
		}
	}
	return db.ListTransactionsBetweenRow{}, ErrNotFound
}

// shows says whether the list has the payments of an account.
func (f Filters) shows(account int64) bool {
	return len(f.Accounts) == 0 || slices.Contains(f.Accounts, account)
}

// joins says whether a payment is a transfer of which the list has both accounts: in a list of
// all accounts every one is, also to an account that is not in Moneta. With one account the list
// shows what happened there.
func (f Filters) joins(r db.ListTransactionsBetweenRow) bool {
	return len(f.Accounts) != 1 && r.TransferID.Valid && f.shows(targetOf(r))
}

// filter keeps the payments that fit. A transfer that the list joins is one line, the side the
// money left, and a side that Moneta added is not repeated.
func filter(rows []db.ListTransactionsBetweenRow, categories []db.Category, f Filters, book tagBook) []db.ListTransactionsBetweenRow {
	parentOf := map[int64]int64{}
	for _, c := range categories {
		parentOf[c.ID] = c.ParentID.Int64
	}
	words := fold(strings.TrimSpace(f.Search))
	return slices.DeleteFunc(slices.Clone(rows), func(r db.ListTransactionsBetweenRow) bool {
		category := r.CategoryID.Int64
		switch {
		case !f.shows(r.AccountID),
			f.joins(r) && (r.Mirror || (r.Amount > 0 && r.OtherID != 0)),
			f.None && (r.CategoryID.Valid || r.TransferID.Valid || r.DebtID.Valid),
			f.Rule != 0 && r.ClassifiedByRuleID.Int64 != f.Rule,
			f.Debt != 0 && r.DebtID.Int64 != f.Debt,
			f.Series != 0 && r.SeriesID.Int64 != f.Series,
			f.Tag != 0 && !book[r.ID][f.Tag].on(),
			f.AmountFrom != 0 && max(r.Amount, -r.Amount) < f.AmountFrom,
			f.AmountTo != 0 && max(r.Amount, -r.Amount) > f.AmountTo,
			f.Category != 0 && (r.TransferID.Valid || r.DebtID.Valid || category != f.Category && parentOf[category] != f.Category),
			f.Kind == "out" && (r.Amount >= 0 || r.TransferID.Valid),
			f.Kind == "in" && (r.Amount <= 0 || r.TransferID.Valid),
			f.Kind == "transfer" && !r.TransferID.Valid,
			f.Kind == "debt" && !r.DebtID.Valid:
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
// smaller. Money between own accounts is neither: only the fee of a transfer is spent, in "Bank
// fees". Payments of debts are spent too, all in one part, interest and what was paid back (spec
// §5.2).
func Summarize(rows []db.ListTransactionsBetweenRow, categories []db.Category) Summary {
	byCategory := map[int64]db.Category{}
	var fees int64
	for _, c := range categories {
		byCategory[c.ID] = c
		if c.SeedKey.String == seedFees {
			fees = c.ID
		}
	}
	var sum Summary
	var spending []db.ListTransactionsBetweenRow
	var debts int64
	for _, r := range rows {
		if r.Mirror {
			continue
		}
		if r.DebtID.Valid && !r.TransferID.Valid {
			debts -= r.Amount - r.Fee
			sum.Spent -= r.Amount - r.Fee
			continue
		}
		if r.TransferID.Valid {
			if r.Fee > 0 {
				sum.Spent += r.Fee
				spending = append(spending, db.ListTransactionsBetweenRow{
					Fee: r.Fee, CategoryID: sql.NullInt64{Int64: fees, Valid: fees != 0},
				})
			}
			continue
		}
		if !r.CategoryID.Valid {
			sum.Unsorted++
		}
		kind := "spending"
		if c, ok := byCategory[r.CategoryID.Int64]; ok {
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
		if c, ok := byCategory[r.CategoryID.Int64]; ok && c.ParentID.Valid {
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
	if debts > 0 {
		sum.Parts = append(sum.Parts, Part{Debts: true, Amount: debts})
		slices.SortStableFunc(sum.Parts, func(a, b Part) int { return cmp.Compare(b.Amount, a.Amount) })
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
// so it is locked: rules never change it. A transfer that gets a category is a transfer no more.
// Without a category it has none again, and rules may sort it.
func (s *Transactions) Update(ctx context.Context, user db.User, id, category int64, note string) error {
	note = norm.NFC.String(strings.TrimSpace(note))
	if utf8.RuneCountInString(note) > maxNote {
		return ErrInvalidInput
	}
	return s.store.Tx(ctx, func(q *db.Queries) error {
		r, err := rowOf(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		if r.Mirror {
			return ErrAddedByMoneta
		}
		if r.CategoryID.Int64 != category || (isLeg(r) && category != 0) {
			if err := s.choose(ctx, q, user.HouseholdID, r, category); err != nil {
				return err
			}
		}
		if err := q.SetTransactionNote(ctx, db.SetTransactionNoteParams{Note: note, ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("setting the note: %w", err)
		}
		return nil
	})
}

// choose gives a payment a category chosen by hand (0: none), without an undo of its own.
func (s *Transactions) choose(ctx context.Context, q *db.Queries, householdID int64, r db.ListTransactionsBetweenRow, category int64) error {
	now := stateOf(r)
	next := state{NotTransfer: now.NotTransfer}
	if category != 0 {
		if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: category, HouseholdID: householdID}); err != nil {
			return notFound(err)
		}
		next = manual(s.now().UTC().Format(classifiedFormat))
		next.Category, next.NotTransfer = sql.NullInt64{Int64: category, Valid: true}, now.NotTransfer
	}
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return err
	}
	imported, err := q.ListImportedAccounts(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing imported accounts: %w", err)
	}
	at := s.now().UTC().Format(classifiedFormat)
	return apply(ctx, q, householdID, complete([]rowChange{{ID: r.ID, Before: now, After: next}}, all, imported, at))
}

// Categorized is what choosing a category for several payments did.
type Categorized struct {
	Payments int   // have the category now
	Left     int   // transfers and payments of debts, which stay what they are
	Undo     int64 // 0: nothing changed, so there is nothing to undo
}

// Categorize chooses one category for several payments by hand, as Update does for one: all of them or
// none, with one undo. Transfers and payments of debts are left as they are.
func (s *Transactions) Categorize(ctx context.Context, user db.User, payments []int64, category int64) (Categorized, error) {
	var done Categorized
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: category, HouseholdID: user.HouseholdID}); err != nil {
			return notFound(err)
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		known := byID(all)
		at := s.now().UTC().Format(classifiedFormat)
		var changes []rowChange
		for _, id := range slices.Compact(slices.Sorted(slices.Values(payments))) {
			r, ok := known[id]
			switch {
			case !ok:
				return ErrNotFound
			case r.Mirror:
				return ErrAddedByMoneta
			}
			was := stateOf(r)
			if was.Transfer.Valid || was.Debt != 0 {
				done.Left++
				continue
			}
			done.Payments++
			next := manual(at)
			next.Category, next.NotTransfer = sql.NullInt64{Int64: category, Valid: true}, was.NotTransfer
			if !next.same(was) {
				changes = append(changes, rowChange{ID: id, Before: was, After: next})
			}
		}
		// Saving an empty change would only take away the undo of the change before it.
		if len(changes) == 0 {
			return nil
		}
		_, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Rows: changes})
		return err
	})
	return done, err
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
// in an account with statements the next import would bring it again. The rows of cash counts
// follow in the same transaction.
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
		if id == 0 {
			id, err = s.createCash(ctx, q, user.HouseholdID, in)
			return err
		}
		return s.changeCash(ctx, q, user.HouseholdID, id, in)
	})
	return id, err
}

func (s *Transactions) createCash(ctx context.Context, q *db.Queries, householdID int64, in CashInput) (int64, error) {
	c := state{}
	if in.Category != 0 {
		if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: in.Category, HouseholdID: householdID}); err != nil {
			return 0, notFound(err)
		}
		c = manual(s.now().UTC().Format(classifiedFormat))
		c.Category = sql.NullInt64{Int64: in.Category, Valid: true}
	}
	id, err := q.CreateOwnTransaction(ctx, db.CreateOwnTransactionParams{
		HouseholdID: householdID, AccountID: in.Account, BookedOn: in.Date, Amount: in.Amount,
		Counterparty: in.Who, CategoryID: c.Category, Source: c.Source, Locked: c.Locked, ClassifiedAt: c.At,
	})
	if err != nil {
		return 0, fmt.Errorf("saving the payment: %w", err)
	}
	// Without a category the rules are asked, as on import (spec §5.5).
	if err := classifyNew(ctx, q, householdID, s.now().UTC().Format(classifiedFormat),
		func(r db.ListTransactionsBetweenRow) bool { return r.ID == id }); err != nil {
		return 0, err
	}
	return id, settle(ctx, q, householdID)
}

func (s *Transactions) changeCash(ctx context.Context, q *db.Queries, householdID, id int64, in CashInput) error {
	old, err := rowOf(ctx, q, householdID, id)
	if err != nil {
		return err
	}
	switch {
	case old.BatchID.Valid:
		return ErrNotFound // rows from a bank are never changed like this
	case old.Mirror:
		return ErrAddedByMoneta
	case old.Counted.Valid:
		return ErrCountRow
	}
	if _, err := q.UpdateOwnTransaction(ctx, db.UpdateOwnTransactionParams{
		AccountID: in.Account, BookedOn: in.Date, Amount: in.Amount, Counterparty: in.Who, ID: id, HouseholdID: householdID,
	}); err != nil {
		return fmt.Errorf("saving the payment: %w", err)
	}
	moved := old.AccountID != in.Account || old.Amount != in.Amount
	if old.CategoryID.Int64 != in.Category || (isLeg(old) && (in.Category != 0 || moved)) {
		// A transfer whose wallet or amount changed is a transfer no more.
		r, err := rowOf(ctx, q, householdID, id)
		if err != nil {
			return err
		}
		return s.choose(ctx, q, householdID, r, in.Category)
	}
	return settle(ctx, q, householdID)
}

// DeleteCash deletes a payment in cash, or the row of a count with its count. Rows from a bank
// can never be deleted.
func (s *Transactions) DeleteCash(ctx context.Context, user db.User, id int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		count, err := q.GetCountOfTransaction(ctx, db.GetCountOfTransactionParams{
			TransactionID: sql.NullInt64{Int64: id, Valid: true}, HouseholdID: user.HouseholdID,
		})
		switch {
		case err == nil:
			if _, err := q.DeleteCashCount(ctx, db.DeleteCashCountParams{ID: count, HouseholdID: user.HouseholdID}); err != nil {
				return fmt.Errorf("deleting a count: %w", err)
			}
		case !errors.Is(err, sql.ErrNoRows):
			return fmt.Errorf("finding a count: %w", err)
		}
		n, err := q.DeleteOwnTransaction(ctx, db.DeleteOwnTransactionParams{ID: id, HouseholdID: user.HouseholdID})
		if err != nil {
			return fmt.Errorf("deleting the payment: %w", err)
		}
		if n == 0 {
			return ErrNotFound
		}
		return settle(ctx, q, user.HouseholdID)
	})
}
