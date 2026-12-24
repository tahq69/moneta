// bankread.go reads an account of a bank (spec section 8.5): the preview, the first
// reading, the daily ones, and the payments that are asked about.
package service

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"moneta/internal/enablebanking"
	"moneta/internal/importer"
	"moneta/internal/store"
	"moneta/internal/store/db"
)

// BankReading is what a reading brings, or would bring.
type BankReading struct {
	Result importer.Result
	// The import it made; 0: a preview, or nothing new.
	Batch int64
}

// Preview shows what a reading would bring, without adding it.
func (s *Banks) Preview(ctx context.Context, user db.User, id int64) (BankReading, error) {
	return s.update(ctx, user.HouseholdID, id, nil, true)
}

// Update reads an account now. take are the ids of similar payments of the first reading
// that are other payments after all.
func (s *Banks) Update(ctx context.Context, user db.User, id int64, take []string) (BankReading, error) {
	return s.update(ctx, user.HouseholdID, id, take, false)
}

// update is the one reading there is: a preview stops before anything is written.
func (s *Banks) update(ctx context.Context, householdID, id int64, take []string, dry bool) (BankReading, error) {
	s.reading.Lock()
	defer s.reading.Unlock()
	a, err := s.account(ctx, householdID, id)
	if err != nil {
		return BankReading{}, err
	}
	if !a.AccountID.Valid {
		return BankReading{}, ErrNotFound
	}
	out, err := s.read(ctx, a, take, dry)
	if err == nil || dry {
		return out, bankError(err)
	}
	// Every failure is noted, also one that is not the bank's: without the time of the try the
	// reading would be repeated every hour and use up what the bank answers in a day. Not noted:
	// Moneta is closing, or the account was matched anew meanwhile.
	if ctx.Err() == nil && !errors.Is(err, ErrNotFound) {
		problem := bankProblem(err)
		if problem == "" {
			problem = BankFailed
		}
		if err := s.store.SetBankAccountFailed(ctx, db.SetBankAccountFailedParams{
			Problem: problem, TriedAt: s.stamp(), ID: id, HouseholdID: householdID,
		}); err != nil {
			return out, fmt.Errorf("noting the failed update: %w", err)
		}
	}
	return out, bankError(err)
}

func (s *Banks) stamp() sql.NullString {
	return sql.NullString{String: s.now().UTC().Format(classifiedFormat), Valid: true}
}

// read asks the bank, then adds what is new.
func (s *Banks) read(ctx context.Context, a db.BankAccount, take []string, dry bool) (BankReading, error) {
	connection, err := s.store.GetBankConnection(ctx, db.GetBankConnectionParams{ID: a.ConnectionID, HouseholdID: a.HouseholdID})
	if err != nil {
		return BankReading{}, fmt.Errorf("getting the connection: %w", err)
	}
	if _, ended := s.left(connection.ValidUntil); ended {
		return BankReading{}, ErrBankEnded
	}
	client, err := s.client(ctx, a.HouseholdID, connection.UserID)
	if err != nil {
		return BankReading{}, err
	}
	through := a.ReadThrough.String
	if through == "" {
		through, err = s.store.LastPaymentDay(ctx, db.LastPaymentDayParams{AccountID: a.AccountID.Int64, HouseholdID: a.HouseholdID})
		if err != nil {
			return BankReading{}, fmt.Errorf("finding the last payment: %w", err)
		}
	}
	from := s.now().AddDate(0, 0, -bankHistoryDays).Format(time.DateOnly)
	if day, err := time.Parse(time.DateOnly, through); err == nil {
		from = day.AddDate(0, 0, -bankOverlapDays).Format(time.DateOnly)
	}
	payments, err := client.Payments(ctx, a.Uid, from, !a.Started)
	var refused *enablebanking.Error
	if errors.As(err, &refused) && refused.Code == "WRONG_TRANSACTIONS_PERIOD" {
		payments, err = client.Payments(ctx, a.Uid, from, true)
	}
	if err != nil {
		return BankReading{}, err
	}
	balances, err := client.Balances(ctx, a.Uid)
	if err != nil {
		return BankReading{}, err
	}

	currency := a.Currency
	if currency == "XXX" {
		currency = "" // no single currency: the one of the payments counts
	}
	out := BankReading{Result: importer.FromLines(bankLines(payments), currency)}
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		return s.add(ctx, q, a, connection.Bank, &out, balances, take, dry)
	})
	return out, err
}

// add marks what is already there and writes the rest, unless the reading is a preview.
func (s *Banks) add(ctx context.Context, q *db.Queries, a db.BankAccount, bank string, out *BankReading, balances []enablebanking.Balance, take []string, dry bool) error {
	householdID, accountID := a.HouseholdID, a.AccountID.Int64
	// The account may have been matched anew while the bank was asked.
	now, err := q.GetBankAccount(ctx, db.GetBankAccountParams{ID: a.ID, HouseholdID: householdID})
	if errors.Is(err, sql.ErrNoRows) || (err == nil && now.AccountID != a.AccountID) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("getting the bank account: %w", err)
	}
	account, err := q.GetAccount(ctx, db.GetAccountParams{ID: accountID, HouseholdID: householdID})
	if err != nil {
		return fmt.Errorf("getting account: %w", err)
	}
	lines := out.Result.Lines
	held, err := markBankLines(ctx, q, a, lines, out.Result.From)
	if err != nil {
		return err
	}
	count, err := q.CountAccountTransactions(ctx, db.CountAccountTransactionsParams{AccountID: accountID, HouseholdID: householdID})
	if err != nil {
		return fmt.Errorf("counting payments: %w", err)
	}
	first := count == 0
	if !a.Started {
		for i, l := range lines {
			if l.Status == importer.StatusSimilar && slices.Contains(take, l.ID) {
				lines[i].Status = importer.StatusNew
			}
		}
	}
	setBalances(&out.Result, balances, first)
	if dry {
		return nil
	}

	// What looks like a payment in Moneta is kept to be asked about. One that is in Moneta
	// from a file is kept too, so that it is not asked about on a later day.
	for _, l := range lines {
		similar := l.Status == importer.StatusSimilar
		same := l.Status == importer.StatusKnown && l.Value == sameAsKnown
		if held[l.ID] || (!similar && !same) {
			continue
		}
		if err := holdLine(ctx, q, a, l, out.Result.Currency, same); err != nil {
			return err
		}
	}
	if slices.ContainsFunc(lines, func(l importer.Line) bool { return l.Status == importer.StatusNew }) {
		batch, err := addBatch(ctx, q, account, newBatch{
			format: bank, result: out.Result, first: first,
			bankAccount: sql.NullInt64{Int64: a.ID, Valid: true},
		}, s.now())
		if err != nil {
			return err
		}
		out.Batch = batch.ID
	}
	if err := q.SetBankAccountRead(ctx, db.SetBankAccountReadParams{
		ReadThrough: sql.NullString{String: s.now().Format(time.DateOnly), Valid: true},
		UpdatedAt:   s.stamp(), TriedAt: s.stamp(), ID: a.ID, HouseholdID: householdID,
	}); err != nil {
		return fmt.Errorf("noting the update: %w", err)
	}
	return nil
}

// sameAsKnown is the Value of a known line that is in Moneta under another id: from a file.
const sameAsKnown = "same"

// markBankLines marks the lines that are in the account: by the bank's id; else by day,
// money and text. The first reading compares with files; later ones ask only about a line
// that looks exactly like a payment (spec section 8.5). It returns the ids already held.
func markBankLines(ctx context.Context, q *db.Queries, a db.BankAccount, lines []importer.Line, from string) (map[string]bool, error) {
	rows, err := q.ListKnownPayments(ctx, db.ListKnownPaymentsParams{AccountID: a.AccountID.Int64, HouseholdID: a.HouseholdID, BookedOn: from})
	if err != nil {
		return nil, fmt.Errorf("listing payments: %w", err)
	}
	heldRows, err := q.ListBankAccountHeld(ctx, db.ListBankAccountHeldParams{BankAccountID: a.ID, HouseholdID: a.HouseholdID})
	if err != nil {
		return nil, fmt.Errorf("listing held payments: %w", err)
	}
	held := map[string]bool{}
	for _, h := range heldRows {
		held[h.ExternalID] = true
	}
	ids := map[string]bool{}
	for _, l := range lines {
		ids[l.ID] = true
	}
	var known []importer.Known
	there := map[string]bool{}
	for _, r := range rows {
		there[r.ExternalID.String] = true
		if !ids[r.ExternalID.String] {
			known = append(known, knownPayment(r))
		}
	}
	for i, l := range lines {
		if there[l.ID] && l.Status == importer.StatusNew {
			lines[i].Status = importer.StatusKnown
		}
	}
	importer.MarkKnown(lines, known)
	for i, l := range lines {
		byText := !there[l.ID] && (l.Status == importer.StatusKnown || l.Status == importer.StatusSimilar)
		switch {
		case held[l.ID]:
			lines[i].Status = importer.StatusKnown
		case !byText:
		case !a.Started && l.Status == importer.StatusKnown:
			lines[i].Value = sameAsKnown
		case a.Started && l.Status == importer.StatusKnown:
			lines[i].Status = importer.StatusSimilar // asked about, not added
		case a.Started:
			lines[i].Status = importer.StatusNew
		}
	}
	return held, nil
}

func holdLine(ctx context.Context, q *db.Queries, a db.BankAccount, l importer.Line, currency string, leftOut bool) error {
	if l.Currency != "" {
		currency = l.Currency
	}
	if err := q.HoldBankPayment(ctx, db.HoldBankPaymentParams{
		HouseholdID: a.HouseholdID, BankAccountID: a.ID, ExternalID: l.ID, BookedOn: l.Date, Amount: l.Amount,
		Currency: currency, Counterparty: l.Who, Description: l.Description, Reference: l.Reference, LeftOut: leftOut,
	}); err != nil {
		return fmt.Errorf("keeping a payment to ask about: %w", err)
	}
	return nil
}

// setBalances sets what the account holds after the reading, and, for an account without
// payments, what it held before it: the bank's balance less the payments.
func setBalances(r *importer.Result, balances []enablebanking.Balance, first bool) {
	// Booked balances first; the others count payments that are not booked yet.
	for i, kind := range []string{"CLBD", "ITBD", "XPCD", "ITAV", "CLAV"} {
		at := slices.IndexFunc(balances, func(b enablebanking.Balance) bool {
			return b.Type == kind && (r.Currency == "" || b.Amount.Currency == r.Currency)
		})
		if at < 0 {
			continue
		}
		cents, ok := signedCents(balances[at].Amount.Amount)
		if !ok {
			continue
		}
		if i < 2 {
			r.Closing = &cents
		}
		if first {
			opening := cents
			for _, l := range r.Lines {
				if l.Status == importer.StatusNew {
					opening -= l.Amount - l.Fee
				}
			}
			r.Opening = &opening
		}
		return
	}
}

func signedCents(text string) (int64, bool) {
	rest, negative := strings.CutPrefix(strings.TrimSpace(text), "-")
	cents, ok := importer.Amount(rest)
	if negative {
		cents = -cents
	}
	return cents, ok
}

// bankLines turns the payments of a bank into the lines of a statement: only booked ones
// with money (Revolut sends card checks as payments of nothing).
func bankLines(payments []enablebanking.Payment) []importer.Line {
	var lines []importer.Line
	seen := map[string]int{}
	for _, p := range payments {
		amount, ok := signedCents(p.Amount.Amount)
		if p.Status != "BOOK" || !ok || amount == 0 {
			continue
		}
		l := importer.Line{
			Status: importer.StatusNew, Amount: amount, Currency: p.Amount.Currency,
			Date: p.BookingDate, Reference: p.Number, ID: p.Reference,
			Description: strings.TrimSpace(strings.Join(p.Remittance, " ")),
		}
		if l.Date == "" {
			l.Date = max(p.TransactionDate, p.ValueDate)
		}
		if _, err := time.Parse(time.DateOnly, l.Date); err != nil {
			continue // nothing can be done with a payment without a day
		}
		other := p.Debtor
		if p.Direction == "DBIT" {
			l.Amount, other = -amount, p.Creditor
		}
		if other != nil {
			l.Who = strings.TrimSpace(other.Name)
		}
		if m := cardPayment.FindStringSubmatch(l.Description); l.Who == "" && m != nil {
			l.Who = m[1]
		}
		if l.ID == "" {
			// Without an id of the bank: the same payment gives the same one each time.
			text := l.Date + "|" + strconv.FormatInt(l.Amount, 10) + "|" + l.Who + "|" + l.Description
			seen[text]++
			sum := sha256.Sum256([]byte(text + "|" + strconv.Itoa(seen[text])))
			l.ID = "bank:" + hex.EncodeToString(sum[:16])
		}
		lines = append(lines, l)
	}
	slices.SortStableFunc(lines, func(a, b importer.Line) int { return strings.Compare(a.Date, b.Date) })
	return lines
}

// AddHeld adds a payment that looked like one in Moneta: it is another one.
func (s *Banks) AddHeld(ctx context.Context, user db.User, id int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		h, err := heldPayment(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		a, err := q.GetBankAccount(ctx, db.GetBankAccountParams{ID: h.BankAccountID, HouseholdID: user.HouseholdID})
		if err != nil {
			return fmt.Errorf("getting the bank account: %w", err)
		}
		account, err := q.GetAccount(ctx, db.GetAccountParams{ID: a.AccountID.Int64, HouseholdID: user.HouseholdID})
		if errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound // the account is gone
		}
		if err != nil {
			return fmt.Errorf("getting account: %w", err)
		}
		connection, err := q.GetBankConnection(ctx, db.GetBankConnectionParams{ID: a.ConnectionID, HouseholdID: user.HouseholdID})
		if err != nil {
			return fmt.Errorf("getting the connection: %w", err)
		}
		result := importer.FromLines([]importer.Line{{
			Status: importer.StatusNew, Date: h.BookedOn, Amount: h.Amount, Who: h.Counterparty,
			Description: h.Description, Reference: h.Reference, ID: h.ExternalID, Currency: h.Currency,
		}}, h.Currency)
		if _, err := addBatch(ctx, q, account, newBatch{
			format: connection.Bank, result: result, bankAccount: sql.NullInt64{Int64: a.ID, Valid: true},
		}, s.now()); err != nil {
			return err
		}
		return q.DeleteHeldBankPayment(ctx, db.DeleteHeldBankPaymentParams{ID: id, HouseholdID: user.HouseholdID})
	})
}

// LeaveOutHeld keeps a payment out: it is the one Moneta already has.
func (s *Banks) LeaveOutHeld(ctx context.Context, user db.User, id int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := heldPayment(ctx, q, user.HouseholdID, id); err != nil {
			return err
		}
		return q.LeaveOutHeldBankPayment(ctx, db.LeaveOutHeldBankPaymentParams{ID: id, HouseholdID: user.HouseholdID})
	})
}

// heldPayment is one that is still asked about.
func heldPayment(ctx context.Context, q *db.Queries, householdID, id int64) (db.BankHeld, error) {
	h, err := q.GetHeldBankPayment(ctx, db.GetHeldBankPaymentParams{ID: id, HouseholdID: householdID})
	if errors.Is(err, sql.ErrNoRows) || (err == nil && h.LeftOut) {
		return h, ErrNotFound
	}
	if err != nil {
		return h, fmt.Errorf("getting the payment: %w", err)
	}
	return h, nil
}

// ReadDue reads the accounts whose daily update is due, of every household of this computer.
func (s *Banks) ReadDue(ctx context.Context) {
	due, err := s.store.ListDueBankAccounts(ctx, sql.NullString{String: s.now().Add(-bankReadEvery).UTC().Format(classifiedFormat), Valid: true})
	if err != nil {
		slog.Error("listing the bank accounts to update", "err", err)
		return
	}
	for _, a := range due {
		if ctx.Err() != nil {
			return
		}
		if _, err := s.update(ctx, a.HouseholdID, a.ID, nil, false); err != nil {
			logBankError("updating from a bank", err)
		}
	}
}

// Run reads once a day while Moneta runs.
func (s *Banks) Run(ctx context.Context) {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		s.ReadDue(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// bankProblem is what is noted on an account when its reading fails; "": not the bank's fault.
func bankProblem(err error) string {
	var answer *enablebanking.Error
	var network *url.Error
	switch {
	case errors.Is(err, ErrBankEnded):
		return BankEnded
	case errors.Is(err, ErrNoBankKey):
		return BankKey
	case errors.As(err, &answer) && answer.Ended():
		return BankEnded
	case errors.As(err, &answer) && answer.Limit():
		return BankLimit
	case errors.As(err, &answer) && answer.Refused():
		return BankKey
	case errors.As(err, &answer), errors.As(err, &network):
		return BankFailed
	}
	return ""
}

// bankError turns a problem with Enable Banking into one people can act on.
func bankError(err error) error {
	var known *Error
	if err == nil || errors.As(err, &known) {
		return err
	}
	problem := bankProblem(err)
	if problem == "" {
		return err
	}
	logBankError("asking the bank", err)
	var answer *enablebanking.Error
	if errors.As(err, &answer) {
		switch answer.Code {
		case "REDIRECT_URI_NOT_ALLOWED":
			return ErrBankAddress
		case "WRONG_AUTHORIZATION_CODE", "EXPIRED_AUTHORIZATION_CODE":
			return ErrBankLogin
		}
	}
	switch problem {
	case BankEnded:
		return ErrBankEnded
	case BankLimit:
		return ErrBankLimit
	case BankKey:
		return ErrBankKey
	}
	return ErrBankFailed
}

// logBankError logs without the address of a request: it names an account.
func logBankError(doing string, err error) {
	var network *url.Error
	if errors.As(err, &network) {
		err = network.Err
	}
	slog.Warn(doing, "err", err)
}

// How long before the end of a bank's permission people are told.
const bankEndsSoon = 14 * 24 * time.Hour

// bankAttention lists what people have to do about their bank connections: a permission that
// ends or has ended, and updates that fail.
func bankAttention(ctx context.Context, s *store.Store, householdID int64, now time.Time) ([]Attention, error) {
	connections, err := s.ListBankConnections(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing bank connections: %w", err)
	}
	accounts, err := s.ListBankAccounts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing bank accounts: %w", err)
	}
	var out []Attention
	for _, c := range connections {
		ended, failed := false, false
		for _, a := range accounts {
			if a.ConnectionID == c.ID && a.AccountID.Valid {
				ended = ended || a.Problem == BankEnded
				failed = failed || (a.Problem == BankFailed || a.Problem == BankKey)
			}
		}
		until, err := time.Parse(time.RFC3339, c.ValidUntil)
		switch {
		case ended || err != nil || until.Before(now.Add(bankEndsSoon)):
			out = append(out, Attention{Kind: AttentionBankEnds, Name: c.Bank, Date: c.ValidUntil[:min(len(c.ValidUntil), len(time.DateOnly))]})
		case failed:
			out = append(out, Attention{Kind: AttentionBankFails, Name: c.Bank})
		}
	}
	return out, nil
}
