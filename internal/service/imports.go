package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"moneta/internal/importer"
	"moneta/internal/packs"
	"moneta/internal/store"
	"moneta/internal/store/db"
	"moneta/internal/transfers"

	"golang.org/x/text/unicode/norm"
)

// MaxStatementBytes is the largest statement that is read. Years of payments fit easily.
const MaxStatementBytes = 5 << 20

// shownRows is how many rows of a statement the page gets as cells, for the table of columns.
const shownRows = 40

// Imports reads statements and imports them (spec §8).
type Imports struct {
	store *store.Store
	now   func() time.Time
}

func NewImports(s *store.Store) *Imports { return &Imports{store: s, now: time.Now} }

// Format is a statement format with what the page needs to know about it.
type Format struct {
	db.ImportFormat
	Headers  []string
	Settings importer.Settings
	// A ready-made one: Moneta has a newer version than the one the household changed.
	Newer bool
}

func (f Format) Ready() bool { return f.SeedKey.Valid }

func toFormat(row db.ImportFormat) (Format, error) {
	f := Format{ImportFormat: row}
	if err := json.Unmarshal([]byte(row.Headers), &f.Headers); err != nil {
		return Format{}, fmt.Errorf("reading the headers of format %d: %w", row.ID, err)
	}
	if err := json.Unmarshal([]byte(row.Settings), &f.Settings); err != nil {
		return Format{}, fmt.Errorf("reading the settings of format %d: %w", row.ID, err)
	}
	if row.SeedKey.Valid {
		if pack, ok := packs.FormatByKey(row.SeedKey.String); ok {
			f.Newer = row.Changed && pack.Version > row.SeedVersion
		}
	}
	return f, nil
}

// Formats lists the household's formats, after adding the ready-made ones it does not have
// yet and updating those it did not change.
func (s *Imports) Formats(ctx context.Context, user db.User) ([]Format, error) {
	var out []Format
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		var err error
		out, err = syncFormats(ctx, q, user.HouseholdID)
		return err
	})
	return out, err
}

func syncFormats(ctx context.Context, q *db.Queries, householdID int64) ([]Format, error) {
	rows, err := q.ListImportFormats(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing formats: %w", err)
	}
	changed := false
	for _, pack := range packs.Formats() {
		i := slices.IndexFunc(rows, func(r db.ImportFormat) bool { return r.SeedKey.String == pack.Key })
		headers, settings, err := encodeFormat(pack.Headers, pack.Settings)
		if err != nil {
			return nil, err
		}
		switch {
		case i < 0:
			_, err = q.CreateImportFormat(ctx, db.CreateImportFormatParams{
				HouseholdID: householdID, Name: pack.Name, Bank: pack.Bank,
				SeedKey: sql.NullString{String: pack.Key, Valid: true}, SeedVersion: pack.Version,
				Headers: headers, Settings: settings,
			})
		case !rows[i].Changed && rows[i].SeedVersion < pack.Version:
			_, err = q.SetImportFormatSeed(ctx, db.SetImportFormatSeedParams{
				Headers: headers, Settings: settings, SeedVersion: pack.Version, ID: rows[i].ID, HouseholdID: householdID,
			})
		default:
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("adding the ready-made format %s: %w", pack.Key, err)
		}
		changed = true
	}
	if changed {
		if rows, err = q.ListImportFormats(ctx, householdID); err != nil {
			return nil, fmt.Errorf("listing formats: %w", err)
		}
	}
	out := make([]Format, 0, len(rows))
	for _, row := range rows {
		f, err := toFormat(row)
		if err != nil {
			return nil, err
		}
		out = append(out, f)
	}
	return out, nil
}

func encodeFormat(headers []string, settings importer.Settings) (h, s string, err error) {
	if headers == nil {
		headers = []string{}
	}
	hb, err := json.Marshal(headers)
	if err != nil {
		return "", "", fmt.Errorf("writing headers: %w", err)
	}
	sb, err := json.Marshal(settings)
	if err != nil {
		return "", "", fmt.Errorf("writing settings: %w", err)
	}
	return string(hb), string(sb), nil
}

// FormatInput is a format as the page saves it after the columns were checked.
type FormatInput struct {
	Name     string
	Headers  []string
	Settings importer.Settings
}

func (in FormatInput) clean() (FormatInput, error) {
	in.Name = norm.NFC.String(strings.TrimSpace(in.Name))
	if in.Name == "" {
		return in, ErrNameRequired
	}
	if in.Settings.Check() != nil || !in.Settings.Complete() {
		return in, ErrFormatIncomplete
	}
	return in, nil
}

// SaveFormat makes a new format (id 0) or changes the columns of one. A ready-made one that is
// changed keeps its key: Moneta then only offers its newer versions.
func (s *Imports) SaveFormat(ctx context.Context, user db.User, id int64, in FormatInput) (Format, error) {
	in, err := in.clean()
	if err != nil {
		return Format{}, err
	}
	headers, settings, err := encodeFormat(in.Headers, in.Settings)
	if err != nil {
		return Format{}, err
	}
	var row db.ImportFormat
	if id == 0 {
		row, err = s.store.CreateImportFormat(ctx, db.CreateImportFormatParams{
			HouseholdID: user.HouseholdID, Name: in.Name, Headers: headers, Settings: settings,
		})
	} else {
		row, err = s.store.SetImportFormatColumns(ctx, db.SetImportFormatColumnsParams{
			Name: in.Name, Headers: headers, Settings: settings, ID: id, HouseholdID: user.HouseholdID,
		})
	}
	if errors.Is(err, sql.ErrNoRows) {
		return Format{}, ErrNotFound
	}
	if err != nil {
		return Format{}, fmt.Errorf("saving format: %w", err)
	}
	return toFormat(row)
}

func (s *Imports) RenameFormat(ctx context.Context, user db.User, id int64, name string) (Format, error) {
	name = norm.NFC.String(strings.TrimSpace(name))
	if name == "" {
		return Format{}, ErrNameRequired
	}
	row, err := s.store.RenameImportFormat(ctx, db.RenameImportFormatParams{Name: name, ID: id, HouseholdID: user.HouseholdID})
	if errors.Is(err, sql.ErrNoRows) {
		return Format{}, ErrNotFound
	}
	if err != nil {
		return Format{}, fmt.Errorf("renaming format: %w", err)
	}
	return toFormat(row)
}

// ResetFormat puts a ready-made format back as the newest version of Moneta has it. The name
// the household gave it stays.
func (s *Imports) ResetFormat(ctx context.Context, user db.User, id int64) (Format, error) {
	row, err := s.store.GetImportFormat(ctx, db.GetImportFormatParams{ID: id, HouseholdID: user.HouseholdID})
	if errors.Is(err, sql.ErrNoRows) {
		return Format{}, ErrNotFound
	}
	if err != nil {
		return Format{}, fmt.Errorf("getting format: %w", err)
	}
	pack, ok := packs.FormatByKey(row.SeedKey.String)
	if !row.SeedKey.Valid || !ok {
		return Format{}, ErrNotFound
	}
	headers, settings, err := encodeFormat(pack.Headers, pack.Settings)
	if err != nil {
		return Format{}, err
	}
	row, err = s.store.SetImportFormatSeed(ctx, db.SetImportFormatSeedParams{
		Headers: headers, Settings: settings, SeedVersion: pack.Version, ID: id, HouseholdID: user.HouseholdID,
	})
	if err != nil {
		return Format{}, fmt.Errorf("resetting format: %w", err)
	}
	return toFormat(row)
}

// DeleteFormat deletes a format the household made. Ready-made ones cannot be deleted: they
// would come back with the next list.
func (s *Imports) DeleteFormat(ctx context.Context, user db.User, id int64) error {
	n, err := s.store.DeleteOwnImportFormat(ctx, db.DeleteOwnImportFormatParams{ID: id, HouseholdID: user.HouseholdID})
	if err != nil {
		return fmt.Errorf("deleting format: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// Source is a statement: the bytes of a file, or pasted text.
type Source struct {
	FileName string
	Content  []byte
}

// How says how to read a statement: with a format, with settings that are not saved yet, or,
// with neither, with the format that fits. Account is the account to compare it with.
type How struct {
	Format   int64
	Settings *importer.Settings
	Account  int64
}

// Reading is what a statement means. Nothing is saved.
type Reading struct {
	Format   *Format
	Fits     []Format
	Settings importer.Settings
	Rows     [][]string
	Result   importer.Result
	// The account it seems to belong to (0: no idea), and why: "key" or "last".
	Account int64
	Why     string
	// The account it is compared with has no payments yet: it takes the opening balance.
	First bool
	// Payments come from a bank: a file is only for looking.
	Connected bool
}

// Read reads a statement as the page asks. The import runs the same code.
func (s *Imports) Read(ctx context.Context, user db.User, src Source, how How) (Reading, error) {
	var r Reading
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		var err error
		r, err = read(ctx, q, user.HouseholdID, src, how)
		return err
	})
	return r, err
}

func read(ctx context.Context, q *db.Queries, householdID int64, src Source, how How) (Reading, error) {
	text, err := importer.Decode(src.Content)
	if err != nil || strings.TrimSpace(text) == "" {
		return Reading{}, ErrNotAStatement
	}
	formats, err := syncFormats(ctx, q, householdID)
	if err != nil {
		return Reading{}, err
	}
	var r Reading
	rowsBy := map[string][][]string{}
	split := func(sep string) [][]string {
		if rows, ok := rowsBy[sep]; ok {
			return rows
		}
		rowsBy[sep] = importer.Split(text, sep)
		return rowsBy[sep]
	}
	for _, f := range formats {
		if importer.Fits(f.Settings, f.Headers, split(f.Settings.Separator)) {
			r.Fits = append(r.Fits, f)
		}
	}
	switch {
	case how.Settings != nil:
		if how.Settings.Check() != nil {
			return Reading{}, ErrInvalidInput
		}
		r.Settings = *how.Settings
	case how.Format != 0:
		i := slices.IndexFunc(formats, func(f Format) bool { return f.ID == how.Format })
		if i < 0 {
			return Reading{}, ErrNotFound
		}
		r.Format = &formats[i]
	case len(r.Fits) == 1:
		r.Format = &r.Fits[0]
	default:
		r.Settings = importer.Guess(text)
	}
	if r.Format != nil {
		r.Settings = r.Format.Settings
	}
	rows := split(r.Settings.Separator)
	r.Result = importer.Read(rows, r.Settings)
	if r.Result.Width == 0 {
		return Reading{}, ErrNotAStatement
	}
	r.Settings = r.Settings.Widened(r.Result.Width)
	r.Rows = rows[:min(len(rows), shownRows)]

	r.Account, r.Why, err = suggestAccount(ctx, q, householdID, r)
	if err != nil {
		return Reading{}, err
	}
	account := how.Account
	if account == 0 {
		account = r.Account
	}
	if account == 0 {
		return r, nil
	}
	if _, err := q.GetAccount(ctx, db.GetAccountParams{ID: account, HouseholdID: householdID}); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Reading{}, ErrNotFound
		}
		return Reading{}, fmt.Errorf("getting account: %w", err)
	}
	known, err := q.ListExternalIDs(ctx, db.ListExternalIDsParams{AccountID: account, HouseholdID: householdID})
	if err != nil {
		return Reading{}, fmt.Errorf("listing payments: %w", err)
	}
	have := make(map[string]bool, len(known))
	for _, id := range known {
		have[id.String] = true
	}
	for i, l := range r.Result.Lines {
		if l.Status == importer.StatusNew && have[l.ID] {
			r.Result.Lines[i].Status = importer.StatusKnown
		}
	}
	if err := markFromBank(ctx, q, householdID, account, &r); err != nil {
		return Reading{}, err
	}
	n, err := q.CountAccountTransactions(ctx, db.CountAccountTransactionsParams{AccountID: account, HouseholdID: householdID})
	if err != nil {
		return Reading{}, fmt.Errorf("counting payments: %w", err)
	}
	r.First = n == 0
	return r, nil
}

// suggestAccount finds the account of a statement: by the account number it names, else the
// account of the last file read with its format (spec §4.3).
func suggestAccount(ctx context.Context, q *db.Queries, householdID int64, r Reading) (int64, string, error) {
	if key := statementKey(r.Result.Key); key != "" {
		id, err := q.GetStatementKeyAccount(ctx, db.GetStatementKeyAccountParams{HouseholdID: householdID, Key: key})
		if err == nil {
			return id, "key", nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return 0, "", fmt.Errorf("finding account by key: %w", err)
		}
	}
	if r.Format != nil && r.Format.LastAccountID.Valid {
		return r.Format.LastAccountID.Int64, "last", nil
	}
	return 0, "", nil
}

// statementKey is an account number as it is matched: upper case, without spaces.
func statementKey(text string) string {
	return strings.ToUpper(strings.Map(func(r rune) rune {
		if unicode.IsSpace(r) {
			return -1
		}
		return r
	}, text))
}

// Import imports the new payments of a statement into an account, read with a saved format.
func (s *Imports) Import(ctx context.Context, user db.User, src Source, formatID, accountID int64) (db.ImportBatch, error) {
	var batch db.ImportBatch
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		r, err := read(ctx, q, user.HouseholdID, src, How{Format: formatID, Account: accountID})
		if err != nil {
			return err
		}
		if r.Format == nil {
			return ErrInvalidInput
		}
		if !r.Settings.Complete() {
			return ErrFormatIncomplete
		}
		batch, err = s.write(ctx, q, user.HouseholdID, src, r, accountID)
		return err
	})
	return batch, err
}

func (s *Imports) write(ctx context.Context, q *db.Queries, householdID int64, src Source, r Reading, accountID int64) (db.ImportBatch, error) {
	account, err := q.GetAccount(ctx, db.GetAccountParams{ID: accountID, HouseholdID: householdID})
	if errors.Is(err, sql.ErrNoRows) {
		return db.ImportBatch{}, ErrNotFound
	}
	if err != nil {
		return db.ImportBatch{}, fmt.Errorf("getting account: %w", err)
	}
	if account.Type == "cash" {
		// Cash is written down by hand (spec section 5.5); a statement would bring it twice.
		return db.ImportBatch{}, ErrStatementIntoCash
	}
	if r.Connected {
		// One source for each account (spec §8.5).
		return db.ImportBatch{}, ErrAccountConnected
	}
	counts := map[string]int64{}
	for _, l := range r.Result.Lines {
		counts[l.Status]++
	}
	if counts[importer.StatusNew] == 0 {
		return db.ImportBatch{}, ErrNothingToImport
	}
	batch, err := addBatch(ctx, q, account, newBatch{
		file: src.FileName, format: r.Format.Name, headers: r.Format.Headers, result: r.Result, first: r.First,
	}, s.now())
	if err != nil {
		return db.ImportBatch{}, err
	}
	if key := statementKey(r.Result.Key); key != "" {
		if err := q.LearnStatementKey(ctx, db.LearnStatementKeyParams{
			HouseholdID: householdID, AccountID: accountID, Key: key, Shown: r.Result.Key,
		}); err != nil {
			return db.ImportBatch{}, fmt.Errorf("learning the statement key: %w", err)
		}
	}
	if err := q.SetImportFormatUsed(ctx, db.SetImportFormatUsedParams{
		LastAccountID: sql.NullInt64{Int64: accountID, Valid: true},
		LastUsed:      sql.NullString{String: s.now().UTC().Format(time.DateOnly), Valid: true},
		ID:            r.Format.ID, HouseholdID: householdID,
	}); err != nil {
		return db.ImportBatch{}, fmt.Errorf("remembering the format: %w", err)
	}
	return batch, nil
}

// newBatch is what one import adds to an account, from a file or from a bank.
type newBatch struct {
	file, format string
	// The names of the cells of the lines, for the detail of a payment.
	headers []string
	result  importer.Result
	// The account had no payments: the opening balance of the result is set.
	first       bool
	bankAccount sql.NullInt64
}

// addBatch adds the new lines of a result to an account, sorts them and finds transfers
// (spec §8.4). It is the one way payments of a statement or a bank come in.
func addBatch(ctx context.Context, q *db.Queries, account db.Account, b newBatch, now time.Time) (db.ImportBatch, error) {
	householdID, r := account.HouseholdID, b.result
	counts := map[string]int64{}
	for _, l := range r.Lines {
		counts[l.Status]++
	}
	var openingBefore sql.NullInt64
	if b.first && r.Opening != nil {
		openingBefore = sql.NullInt64{Int64: account.OpeningBalance, Valid: true}
		if err := q.SetAccountOpeningBalance(ctx, db.SetAccountOpeningBalanceParams{
			OpeningBalance: *r.Opening, ID: account.ID, HouseholdID: householdID,
		}); err != nil {
			return db.ImportBatch{}, fmt.Errorf("setting the opening balance: %w", err)
		}
		account.OpeningBalance = *r.Opening
	}
	batch, err := q.CreateImportBatch(ctx, db.CreateImportBatchParams{
		HouseholdID: householdID, AccountID: account.ID, FileName: b.file, FormatName: b.format,
		DateFrom: r.From, DateTo: r.To,
		Added: counts[importer.StatusNew], Known: counts[importer.StatusKnown],
		Skipped:       counts[importer.StatusSkipped] + counts[importer.StatusProblem],
		OpeningBefore: openingBefore, BankAccountID: b.bankAccount,
	})
	if err != nil {
		return db.ImportBatch{}, fmt.Errorf("creating batch: %w", err)
	}
	currency := r.Currency
	if currency == "" {
		currency = "EUR"
	}
	for _, l := range r.Lines {
		if l.Status != importer.StatusNew {
			continue
		}
		raw, err := json.Marshal(rawLine(b.headers, l.Cells))
		if err != nil {
			return db.ImportBatch{}, fmt.Errorf("writing the line: %w", err)
		}
		if err := q.CreateTransaction(ctx, db.CreateTransactionParams{
			HouseholdID: householdID, AccountID: account.ID, BatchID: sql.NullInt64{Int64: batch.ID, Valid: true},
			BookedOn: l.Date, OccurredAt: sql.NullString{String: l.When, Valid: l.When != ""},
			Amount: l.Amount, Fee: l.Fee, Currency: currency,
			Counterparty: l.Who, Description: l.Description, Reference: l.Reference,
			ExternalID: sql.NullString{String: l.ID, Valid: true}, Raw: sql.NullString{String: string(raw), Valid: true},
		}); err != nil {
			return db.ImportBatch{}, fmt.Errorf("adding a payment: %w", err)
		}
	}
	// The rules sort the new payments (spec §8.4, step 4), then Moneta finds transfers (step 5).
	isNew := func(r db.ListTransactionsBetweenRow) bool { return r.BatchID.Int64 == batch.ID }
	at := now.UTC().Format(classifiedFormat)
	if err := classifyNew(ctx, q, householdID, at, isNew); err != nil {
		return db.ImportBatch{}, err
	}
	if err := autoMatch(ctx, q, householdID, at, isNew); err != nil {
		return db.ImportBatch{}, err
	}
	if r.Closing == nil {
		return batch, nil
	}
	total, err := q.AccountTotalUntil(ctx, db.AccountTotalUntilParams{AccountID: account.ID, HouseholdID: householdID, BookedOn: r.To})
	if err != nil {
		return db.ImportBatch{}, fmt.Errorf("adding up the account: %w", err)
	}
	batch, err = q.SetImportBatchBalances(ctx, db.SetImportBatchBalancesParams{
		StatementBalance: sql.NullInt64{Int64: *r.Closing, Valid: true},
		MonetaBalance:    sql.NullInt64{Int64: account.OpeningBalance + total, Valid: true},
		ID:               batch.ID,
	})
	if err != nil {
		return db.ImportBatch{}, fmt.Errorf("saving the balances: %w", err)
	}
	return batch, nil
}

// Batches lists the imports, the newest first.
func (s *Imports) Batches(ctx context.Context, user db.User) ([]db.ImportBatch, error) {
	rows, err := s.store.ListImportBatches(ctx, user.HouseholdID)
	if err != nil {
		return nil, fmt.Errorf("listing imports: %w", err)
	}
	return rows, nil
}

// Undo deletes an import with its payments, and puts back the opening balance it set.
func (s *Imports) Undo(ctx context.Context, user db.User, id int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		batch, err := q.GetImportBatch(ctx, db.GetImportBatchParams{ID: id, HouseholdID: user.HouseholdID})
		if errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("getting import: %w", err)
		}
		// The payments on the other side of its transfers: one that Moneta joined is a payment like
		// any other again, one joined by hand waits for its side.
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		var leaving []rowChange
		for _, r := range all {
			if r.BatchID.Int64 == id && isLeg(r) {
				leaving = append(leaving, rowChange{ID: r.ID, Before: stateOf(r), After: state{}})
			}
		}
		left := slices.DeleteFunc(complete(leaving, all, nil, s.now().UTC().Format(classifiedFormat)), func(c rowChange) bool {
			return slices.ContainsFunc(leaving, func(l rowChange) bool { return l.ID == c.ID })
		})
		if err := q.DeleteBatchTransactions(ctx, db.DeleteBatchTransactionsParams{
			BatchID: sql.NullInt64{Int64: id, Valid: true}, HouseholdID: user.HouseholdID,
		}); err != nil {
			return fmt.Errorf("deleting the payments of an import: %w", err)
		}
		if err := apply(ctx, q, user.HouseholdID, left); err != nil {
			return err
		}
		if batch.OpeningBefore.Valid {
			if err := q.SetAccountOpeningBalance(ctx, db.SetAccountOpeningBalanceParams{
				OpeningBalance: batch.OpeningBefore.Int64, ID: batch.AccountID, HouseholdID: user.HouseholdID,
			}); err != nil {
				return fmt.Errorf("putting back the opening balance: %w", err)
			}
		}
		if err := q.DeleteImportBatch(ctx, db.DeleteImportBatchParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("deleting import: %w", err)
		}
		if !batch.BankAccountID.Valid {
			if err := forgetFileMatches(ctx, q, batch); err != nil {
				return err
			}
		} else {
			// Otherwise the payments would be back tomorrow (spec §8.5).
			if err := q.PauseBankAccount(ctx, db.PauseBankAccountParams{
				Day: batch.DateFrom, ID: batch.BankAccountID.Int64, HouseholdID: user.HouseholdID,
			}); err != nil {
				return fmt.Errorf("pausing the bank connection: %w", err)
			}
		}
		// Transfers lose their sides of this import: the other sides wait again, and an account
		// that has no statement any more gets back what Moneta had added there.
		return settle(ctx, q, user.HouseholdID)
	})
}

// forgetFileMatches makes the bank bring again what an undone file had of a connected account.
func forgetFileMatches(ctx context.Context, q *db.Queries, batch db.ImportBatch) error {
	account := sql.NullInt64{Int64: batch.AccountID, Valid: true}
	// A file and the bank may book the same payment a few days apart.
	from, err := time.Parse(time.DateOnly, batch.DateFrom)
	if err != nil {
		return fmt.Errorf("reading the first day of an import: %w", err)
	}
	day := from.AddDate(0, 0, -bankOverlapDays).Format(time.DateOnly)
	if err := q.DeleteHeldBankPaymentsFrom(ctx, db.DeleteHeldBankPaymentsFromParams{
		HouseholdID: batch.HouseholdID, Day: day, AccountID: account,
	}); err != nil {
		return fmt.Errorf("forgetting held payments: %w", err)
	}
	if err := q.RewindBankAccount(ctx, db.RewindBankAccountParams{
		Day: batch.DateFrom, AccountID: account, HouseholdID: batch.HouseholdID,
	}); err != nil {
		return fmt.Errorf("rewinding the bank connection: %w", err)
	}
	return nil
}

// autoMatch finds transfers among the new payments (spec §7.2): cash taken out goes to its
// wallet when it is clear whose it is, transfers that waited get their second side, and clear
// pairs are joined. What is not clear is asked about on the page of transactions.
func autoMatch(ctx context.Context, q *db.Queries, householdID int64, at string, isNew func(db.ListTransactionsBetweenRow) bool) error {
	if err := sendWithdrawals(ctx, q, householdID, at, isNew); err != nil {
		return err
	}
	// Mirrors in the account that has a statement now go first: its own payments replace them.
	if err := settle(ctx, q, householdID); err != nil {
		return err
	}
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return err
	}
	index := byID(all)
	touches := func(p [2]int64) bool { return isNew(index[p[0]]) || isNew(index[p[1]]) }
	match := func(st state, other db.ListTransactionsBetweenRow) state {
		if !st.Transfer.Valid || st.Transfer.Int64 != other.AccountID {
			st = state{Source: sql.NullString{String: sourceMatch, Valid: true}, At: sql.NullString{String: at, Valid: true}}
		}
		st.Transfer, st.Other = sql.NullInt64{Int64: other.AccountID, Valid: true}, other.ID
		return st
	}
	var changes []rowChange
	used := map[int64]bool{}
	pair := func(p [2]int64) {
		a, b := index[p[0]], index[p[1]]
		changes = append(changes,
			rowChange{ID: a.ID, Before: stateOf(a), After: match(stateOf(a), b)},
			rowChange{ID: b.ID, Before: stateOf(b), After: match(stateOf(b), a)})
		used[a.ID], used[b.ID] = true, true
	}
	imported, err := q.ListImportedAccounts(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing imported accounts: %w", err)
	}
	var list []transfers.Row
	for _, r := range all {
		list = append(list, matchRow(r))
	}
	for _, p := range transfers.Complete(list) {
		// A transfer to an account without statements has its other side from Moneta already.
		if touches(p) && slices.Contains(imported, index[p[1]].AccountID) {
			pair(p)
		}
	}
	accounts, err := matchAccounts(ctx, q, householdID)
	if err != nil {
		return err
	}
	pairs, _ := transfers.Match(slices.DeleteFunc(list, func(r transfers.Row) bool { return used[r.ID] }), accounts, nil)
	for _, p := range pairs {
		if touches(p) {
			pair(p)
		}
	}
	if len(changes) == 0 {
		return nil
	}
	return apply(ctx, q, householdID, changes)
}

// sendWithdrawals makes cash that a rule put into "Cash withdrawals" a transfer to its wallet,
// when it is clear whose wallet it is (spec §7.2). A category chosen by hand is never changed.
func sendWithdrawals(ctx context.Context, q *db.Queries, householdID int64, at string, isNew func(db.ListTransactionsBetweenRow) bool) error {
	categories, err := q.ListCategories(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing categories: %w", err)
	}
	i := slices.IndexFunc(categories, func(c db.Category) bool { return c.SeedKey.String == seedWithdrawals })
	if i < 0 {
		return nil
	}
	wallets, err := walletsOf(ctx, q, householdID)
	if err != nil || len(wallets) == 0 {
		return err
	}
	accounts, err := q.ListAccounts(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing accounts: %w", err)
	}
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return err
	}
	var changes []rowChange
	for _, r := range all {
		if !isNew(r) || r.CategoryID.Int64 != categories[i].ID || r.Source.String != sourceRule || r.NotTransfer || r.Amount >= 0 {
			continue
		}
		a := slices.IndexFunc(accounts, func(a db.Account) bool { return a.ID == r.AccountID })
		if a < 0 {
			continue
		}
		if wallet, ok := transfers.WalletOf(accounts[a].OwnerID.Int64, r.BookedOn, wallets); ok {
			changes = append(changes, rowChange{ID: r.ID, Before: stateOf(r), After: state{
				Transfer: sql.NullInt64{Int64: wallet, Valid: true},
				Source:   sql.NullString{String: sourceMatch, Valid: true}, At: sql.NullString{String: at, Valid: true},
			}})
		}
	}
	if len(changes) == 0 {
		return nil
	}
	return apply(ctx, q, householdID, changes)
}

// ForgetKey forgets an account number Moneta learned for an account.
func (s *Imports) ForgetKey(ctx context.Context, user db.User, accountID, keyID int64) error {
	n, err := s.store.ForgetStatementKey(ctx, db.ForgetStatementKeyParams{ID: keyID, AccountID: accountID, HouseholdID: user.HouseholdID})
	if err != nil {
		return fmt.Errorf("forgetting a statement key: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// rawLine is a line of a statement as the names of its columns and what they hold, for the
// detail of a payment. Empty cells are left out; a column without a name is called by its number.
func rawLine(headers, cells []string) [][2]string {
	line := make([][2]string, 0, len(cells))
	for i, cell := range cells {
		if strings.TrimSpace(cell) == "" {
			continue
		}
		name := ""
		if i < len(headers) {
			name = strings.TrimSpace(headers[i])
		}
		if name == "" {
			name = strconv.Itoa(i + 1)
		}
		line = append(line, [2]string{name, cell})
	}
	return line
}

// markFromBank tells whether the account is read from a bank, and marks the lines of a file
// that the bank already brought: their ids differ, so day and money are compared.
func markFromBank(ctx context.Context, q *db.Queries, householdID, account int64, r *Reading) error {
	_, err := q.GetBankAccountOf(ctx, db.GetBankAccountOfParams{AccountID: sql.NullInt64{Int64: account, Valid: true}, HouseholdID: householdID})
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("getting the bank account: %w", err)
	}
	r.Connected = err == nil
	rows, err := q.ListKnownPayments(ctx, db.ListKnownPaymentsParams{AccountID: account, HouseholdID: householdID, BookedOn: r.Result.From})
	if err != nil {
		return fmt.Errorf("listing payments: %w", err)
	}
	var known []importer.Known
	for _, row := range rows {
		if row.FromBank != 0 {
			known = append(known, knownPayment(row))
		}
	}
	importer.MarkKnown(r.Result.Lines, known)
	for i, l := range r.Result.Lines {
		if l.Status == importer.StatusSimilar {
			r.Result.Lines[i].Status = importer.StatusKnown
		}
	}
	return nil
}

func knownPayment(r db.ListKnownPaymentsRow) importer.Known {
	return importer.Known{Date: r.BookedOn, Amount: r.Amount, Fee: r.Fee, Who: r.Counterparty, Description: r.Description}
}
