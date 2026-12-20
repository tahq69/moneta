package service

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"moneta/internal/debts"
	"moneta/internal/recurring"
	"moneta/internal/rules"
	"moneta/internal/store"
	"moneta/internal/store/db"

	"golang.org/x/text/unicode/norm"
)

// Series are the recurring payments of a household (spec §6.9, §7.6): bills, income and moves
// between own accounts that come again and again. A payment belongs to one of them through a rule
// about recurring payments or by hand. What is due in a month and what changed is worked out from
// the payments by internal/recurring; nothing of it is kept.
type Series struct {
	store *store.Store
	now   func() time.Time
}

func NewSeries(s *store.Store) *Series { return &Series{store: s, now: time.Now} }

func (s *Series) today() string { return s.now().Format(time.DateOnly) }

const maxSeriesName = 80

// SeriesFields is what people say about a recurring payment.
type SeriesFields struct {
	Name    string
	Kind    string
	Every   recurring.Every
	Next    string // the day of one that is due; all others are stepped from it
	Amount  int64  // cents without a sign
	Varies  bool
	Account int64 // 0: none
	Payday  bool
}

func (f SeriesFields) clean() (SeriesFields, error) {
	f.Name = norm.NFC.String(strings.TrimSpace(f.Name))
	switch {
	case f.Name == "":
		return f, ErrNameRequired
	case utf8.RuneCountInString(f.Name) > maxSeriesName,
		!slices.Contains([]string{recurring.KindOut, recurring.KindIn, recurring.KindMove}, f.Kind),
		!f.Every.Valid(), f.Payday && f.Kind != recurring.KindIn:
		return f, ErrInvalidInput
	case f.Amount <= 0:
		return f, ErrAmountRequired
	}
	if _, err := time.Parse(time.DateOnly, f.Next); err != nil {
		return f, ErrDateInvalid
	}
	return f, nil
}

func nullInt(n int64) sql.NullInt64 { return sql.NullInt64{Int64: n, Valid: n != 0} }

func nullText(s string) sql.NullString { return sql.NullString{String: s, Valid: s != ""} }

// insertSeries makes a recurring payment of cleaned fields.
func insertSeries(ctx context.Context, q *db.Queries, householdID int64, f SeriesFields) (int64, error) {
	if err := checkSeriesAccount(ctx, q, householdID, f); err != nil {
		return 0, err
	}
	id, err := q.CreateSeries(ctx, db.CreateSeriesParams{
		HouseholdID: householdID, Name: f.Name, Kind: f.Kind, Every: string(f.Every), NextOn: f.Next, Amount: f.Amount,
		Varies: f.Varies, AccountID: nullInt(f.Account), Payday: f.Payday,
	})
	if err != nil {
		return 0, fmt.Errorf("making a recurring payment: %w", err)
	}
	return id, onePayday(ctx, q, householdID, id, f.Payday)
}

// onePayday lets only one income of a household start its month.
func onePayday(ctx context.Context, q *db.Queries, householdID, id int64, payday bool) error {
	if !payday {
		return nil
	}
	return wrap(q.ClearPayday(ctx, db.ClearPaydayParams{HouseholdID: householdID, ID: id}), "choosing the payday")
}

func checkSeriesAccount(ctx context.Context, q *db.Queries, householdID int64, f SeriesFields) error {
	if f.Account == 0 {
		return nil
	}
	if _, err := q.GetAccount(ctx, db.GetAccountParams{ID: f.Account, HouseholdID: householdID}); err != nil {
		return notFound(err)
	}
	return nil
}

func ownSeries(ctx context.Context, q *db.Queries, householdID, id int64) (db.Series, error) {
	row, err := q.GetSeries(ctx, db.GetSeriesParams{ID: id, HouseholdID: householdID})
	if err != nil {
		return row, notFound(err)
	}
	return row, nil
}

// ---- Which payment belongs to which recurring payment ----

// link says which recurring payment a payment belongs to and who said so: "manual" (people) or
// "rule" (with the rule). The names of the JSON fields never change: undos keep them.
type link struct {
	Series int64  `json:"series,omitempty"`
	Source string `json:"source,omitempty"`
	Rule   int64  `json:"rule,omitempty"`
}

type linkChange struct {
	ID     int64 `json:"id"`
	Before link  `json:"before"`
	After  link  `json:"after"`
}

func linkOf(r db.ListTransactionsBetweenRow) link {
	if !r.SeriesID.Valid {
		return link{}
	}
	return link{Series: r.SeriesID.Int64, Source: r.SeriesSource.String, Rule: r.SeriesRuleID.Int64}
}

// ruleLink is the link a rule gives; no rule: none.
func ruleLink(r *engineRule) link {
	if r == nil {
		return link{}
	}
	return link{Series: r.row.SeriesID.Int64, Source: sourceRule, Rule: r.ID}
}

func applyLinks(ctx context.Context, q *db.Queries, householdID int64, changes []linkChange) error {
	for _, c := range changes {
		err := q.SetTransactionSeries(ctx, db.SetTransactionSeriesParams{
			SeriesID: nullInt(c.After.Series), SeriesSource: nullText(c.After.Source), SeriesRuleID: nullInt(c.After.Rule),
			ID: c.ID, HouseholdID: householdID,
		})
		if err != nil {
			return fmt.Errorf("saving the recurring payment of a payment: %w", err)
		}
	}
	return nil
}

// decideSeries returns the first rule about recurring payments that is on and fits a payment. Debts
// are in the month by themselves, and the other sides Moneta adds are no payments.
func decideSeries(list []engineRule, r db.ListTransactionsBetweenRow) *engineRule {
	if r.Mirror || r.DebtID.Valid {
		return nil
	}
	p := paymentOf(r)
	for i := range list {
		if rule := &list[i]; rule.On && rule.row.Action == actionSeries && rules.Fits(rule.Conditions, p) {
			return rule
		}
	}
	return nil
}

// seriesGroup is where a payment belongs in the preview of a rule about recurring payments; not
// ok: the rule has nothing to do with it.
func seriesGroup(d RuleDraft, old *db.Rule, earlier []engineRule, r db.ListTransactionsBetweenRow) (group string, rule int64, ok bool) {
	switch {
	case r.DebtID.Valid:
		return "", 0, false
	case !rules.Fits(d.Conditions, paymentOf(r)):
		if old != nil && r.SeriesRuleID.Int64 == old.ID {
			return GroupLost, 0, true
		}
		return "", 0, false
	case d.Series.ID != 0 && r.SeriesID.Int64 == d.Series.ID:
		return GroupSame, 0, true
	case r.SeriesSource.String == sourceManual:
		return GroupManual, 0, true
	}
	if winner := decideSeries(earlier, r); winner != nil {
		return GroupOther, winner.ID, true
	}
	return GroupChange, 0, true
}

// seriesLinks is what saving a rule about recurring payments changes, as the preview showed.
// `also` is a payment that joins whatever the rules say (0: none).
func seriesLinks(p plan, e Extras, self *engineRule, withoutSelf []engineRule, also int64) []linkChange {
	mine := self.row.SeriesID.Int64
	var out []linkChange
	seen := false
	for _, m := range p.matches {
		r := p.rows[m.Transaction.ID]
		was := linkOf(r)
		next := was
		switch g := groupOf(m, e); {
		case g == GroupLost:
			next = ruleLink(decideSeries(withoutSelf, r))
		case g == GroupChange && !slices.Contains(e.Except, r.ID):
			next = ruleLink(self)
		}
		if r.ID == also {
			seen = true
			if next.Series != mine {
				next = link{Series: mine, Source: sourceManual}
			}
		}
		if next != was {
			out = append(out, linkChange{ID: r.ID, Before: was, After: next})
		}
	}
	if r, ok := p.rows[also]; also != 0 && !seen && ok {
		if next := (link{Series: mine, Source: sourceManual}); next != linkOf(r) {
			out = append(out, linkChange{ID: r.ID, Before: linkOf(r), After: next})
		}
	}
	return out
}

// ---- What a series is made of ----

func datedOf(r db.ListTransactionsBetweenRow) recurring.Dated {
	return recurring.Dated{Date: r.BookedOn, Amount: abs(r.Amount)}
}

func kindOfRow(r db.ListTransactionsBetweenRow) string {
	switch {
	case isLeg(r):
		return recurring.KindMove
	case r.Amount > 0:
		return recurring.KindIn
	}
	return recurring.KindOut
}

// patternOfMatches is how often the payments a rule fits seem to come; nil: too few to tell.
func patternOfMatches(matches []Match, today string) *recurring.Pattern {
	var list []recurring.Dated
	for _, m := range matches {
		if m.Group != GroupLost {
			list = append(list, datedOf(m.Transaction.ListTransactionsBetweenRow))
		}
	}
	if p, ok := recurring.Detect(list, today); ok {
		return &p
	}
	return nil
}

// createSeriesFor makes the recurring payment a new rule is about: as people described it, or as
// the payments the rule fits show it (usually every month, when they do not show better).
func createSeriesFor(ctx context.Context, q *db.Queries, householdID int64, res SeriesResult, p plan, today string) (int64, error) {
	if res.Fields != nil {
		return insertSeries(ctx, q, householdID, *res.Fields)
	}
	var list []recurring.Dated
	var newest *db.ListTransactionsBetweenRow
	for _, m := range p.matches { // the newest first
		if m.Group == GroupLost {
			continue
		}
		r := p.rows[m.Transaction.ID]
		if newest == nil {
			newest = &r
		}
		list = append(list, datedOf(r))
	}
	if newest == nil {
		return 0, ErrAmountRequired
	}
	pattern, ok := recurring.Detect(list, today)
	if !ok {
		pattern = recurring.Pattern{Every: recurring.Month, Next: recurring.Step(newest.BookedOn, recurring.Month, 1), Amount: abs(newest.Amount)}
	}
	f, err := SeriesFields{
		Name: res.Name, Kind: kindOfRow(*newest), Every: pattern.Every, Next: pattern.Next, Amount: pattern.Amount,
		Varies: pattern.Varies, Account: newest.AccountID,
	}.clean()
	if err != nil {
		return 0, err
	}
	return insertSeries(ctx, q, householdID, f)
}

// seriesBook is the recurring payments of a household with their payments.
type seriesBook struct {
	rows     []db.Series
	skipped  map[int64][]string
	all      []db.ListTransactionsBetweenRow // the newest first, without what Moneta added
	own      map[int64][]recurring.Dated     // the oldest first
	category map[int64]int64                 // of the newest payment that has one
}

func loadSeriesBook(ctx context.Context, q *db.Queries, householdID int64) (*seriesBook, error) {
	b := &seriesBook{skipped: map[int64][]string{}, own: map[int64][]recurring.Dated{}, category: map[int64]int64{}}
	var err error
	if b.rows, err = q.ListSeries(ctx, householdID); err != nil {
		return nil, fmt.Errorf("listing recurring payments: %w", err)
	}
	skipped, err := q.ListSkipped(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing skipped days: %w", err)
	}
	for _, d := range skipped {
		b.skipped[d.SeriesID] = append(b.skipped[d.SeriesID], d.Day)
	}
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return nil, err
	}
	b.all = slices.DeleteFunc(all, func(r db.ListTransactionsBetweenRow) bool { return r.Mirror })
	for _, r := range slices.Backward(b.all) {
		if !r.SeriesID.Valid {
			continue
		}
		b.own[r.SeriesID.Int64] = append(b.own[r.SeriesID.Int64], datedOf(r))
		if r.CategoryID.Valid {
			b.category[r.SeriesID.Int64] = r.CategoryID.Int64
		}
	}
	return b, nil
}

func (b *seriesBook) get(id int64) (db.Series, bool) {
	i := slices.IndexFunc(b.rows, func(r db.Series) bool { return r.ID == id })
	if i < 0 {
		return db.Series{}, false
	}
	return b.rows[i], true
}

func (b *seriesBook) engine(r db.Series) recurring.Series {
	return recurring.Series{
		ID: r.ID, Name: r.Name, Kind: r.Kind, Every: recurring.Every(r.Every), Next: r.NextOn, Amount: r.Amount,
		Varies: r.Varies, Account: r.AccountID.Int64, Payday: r.Payday, Ended: r.EndedOn.String,
		Answered: r.AnsweredOn.String, Skipped: b.skipped[r.ID],
	}
}

// SeriesView is a recurring payment with what its payments say about it.
type SeriesView struct {
	db.Series
	Look     recurring.Look
	Category int64 // of its last payment
}

func (b *seriesBook) view(r db.Series, today string) SeriesView {
	return SeriesView{Series: r, Look: recurring.Of(b.engine(r), b.own[r.ID], today), Category: b.category[r.ID]}
}

// DueView is something that is paid, or comes in, on a day of a month: a recurring payment or a debt.
type DueView struct {
	Key      string
	Series   int64 // one of these two
	Debt     int64
	Name     string
	Kind     string
	Category int64
	Account  int64
	Date     string
	Amount   int64
	About    bool // the amount is another one each time
	State    string
	Paid     *recurring.Dated
	Payday   bool
}

// duesOf lists the times a recurring payment is due in a month.
func (b *seriesBook) duesOf(v SeriesView, month, today string) []DueView {
	var out []DueView
	for _, d := range recurring.DuesOf(b.engine(v.Series), b.own[v.ID], v.Look, month, today) {
		out = append(out, DueView{
			Key: fmt.Sprintf("%d/%s", v.ID, d.On), Series: v.ID, Name: v.Name, Kind: v.Kind, Category: v.Category,
			Account: v.AccountID.Int64, Date: d.Day, Amount: d.Amount, About: v.Varies, State: d.State, Paid: d.Paid, Payday: v.Payday,
		})
	}
	return out
}

// debtDues are the payments of debts in a month: their payment, or the instalment of that month.
func debtDues(ctx context.Context, q *db.Queries, householdID int64, all []db.ListTransactionsBetweenRow, month, today string) ([]DueView, error) {
	list, err := q.ListDebts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing debts: %w", err)
	}
	instalments, err := q.ListHouseholdInstalments(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing instalments: %w", err)
	}
	var out []DueView
	for _, d := range list {
		var paid *recurring.Dated
		for _, r := range slices.Backward(all) {
			if !r.DebtID.Valid || r.DebtID.Int64 != d.ID || !strings.HasPrefix(r.BookedOn, month) {
				continue
			}
			if paid == nil {
				paid = &recurring.Dated{Date: r.BookedOn}
			}
			paid.Amount -= r.Amount
		}
		if paid == nil && ((d.ClosedOn.Valid && d.ClosedOn.String[:7] < month) || d.AsOf[:7] > month) {
			continue
		}
		date, amount := dueIn(month, d.Day), d.Payment
		for _, i := range instalments {
			if i.DebtID == d.ID && strings.HasPrefix(i.DueOn, month) {
				date, amount = i.DueOn, instalmentOf(i).Total()
				break
			}
		}
		due := DueView{
			Key: fmt.Sprintf("debt/%d/%s", d.ID, date), Debt: d.ID, Name: d.Name, Kind: recurring.KindOut, Date: date,
			Amount: amount, State: recurring.StateDue, Paid: paid,
		}
		switch {
		case paid != nil:
			due.State, due.Date = recurring.StatePaid, paid.Date
		case recurring.Days(date, today) > recurring.Month.Slack():
			due.State = recurring.StateLate
		}
		out = append(out, due)
	}
	return out, nil
}

// Suggestion is payments that look recurring and belong to nothing yet.
type Suggestion struct {
	Key      string // the name in the statements, with what changes each time left out
	Name     string
	Kind     string
	Category int64
	Account  int64
	Payments []recurring.Dated // the oldest first
	Pattern  recurring.Pattern
}

// suggestionKey is a name in statements without the parts that have digits: "SHOP 1234 RIGA" is "SHOP RIGA".
func suggestionKey(who string) string {
	words := strings.Fields(who)
	words = slices.DeleteFunc(words, func(w string) bool { return strings.IndexFunc(w, unicode.IsDigit) >= 0 })
	return strings.Join(words, " ")
}

func (b *seriesBook) suggestions(dismissed []string, today string) []Suggestion {
	groups := map[string][]db.ListTransactionsBetweenRow{}
	for _, r := range slices.Backward(b.all) { // the oldest first
		if r.SeriesID.Valid || isLeg(r) || r.DebtID.Valid {
			continue
		}
		if key := suggestionKey(r.Counterparty); key != "" && !slices.Contains(dismissed, key) {
			groups[key] = append(groups[key], r)
		}
	}
	var out []Suggestion
	for key, list := range groups {
		dated := make([]recurring.Dated, len(list))
		for i, r := range list {
			dated[i] = datedOf(r)
		}
		last := list[len(list)-1]
		pattern, ok := recurring.Detect(dated, today)
		if !ok || float64(recurring.Days(last.BookedOn, today)) > 1.5*pattern.Every.Length() {
			continue
		}
		out = append(out, Suggestion{
			Key: key, Name: key, Kind: kindOfRow(last), Category: last.CategoryID.Int64, Account: last.AccountID,
			Payments: dated, Pattern: pattern,
		})
	}
	slices.SortFunc(out, func(a, b Suggestion) int { return strings.Compare(a.Key, b.Key) })
	return out
}

// ---- The way back ----

// seriesUndo is the recurring payments of a household as they were, with the days people said
// nothing comes and the suggestions they said no to.
type seriesUndo struct {
	Rows      []db.Series        `json:"rows"`
	Skipped   []db.SeriesSkipped `json:"skipped,omitempty"`
	Dismissed []string           `json:"dismissed,omitempty"`
}

func snapshotSeries(ctx context.Context, q *db.Queries, householdID int64) (*seriesUndo, error) {
	var u seriesUndo
	var err error
	if u.Rows, err = q.ListSeries(ctx, householdID); err != nil {
		return nil, fmt.Errorf("listing recurring payments: %w", err)
	}
	if u.Skipped, err = q.ListSkipped(ctx, householdID); err != nil {
		return nil, fmt.Errorf("listing skipped days: %w", err)
	}
	if u.Dismissed, err = q.ListDismissed(ctx, householdID); err != nil {
		return nil, fmt.Errorf("listing dismissed suggestions: %w", err)
	}
	return &u, nil
}

// putSeries makes the recurring payments of a household what they were. Those made since then go,
// and their payments are free.
func putSeries(ctx context.Context, q *db.Queries, householdID int64, u seriesUndo) error {
	now, err := q.ListSeries(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing recurring payments: %w", err)
	}
	for _, r := range now {
		if slices.ContainsFunc(u.Rows, func(w db.Series) bool { return w.ID == r.ID }) {
			continue
		}
		if err := dropSeries(ctx, q, householdID, r.ID); err != nil {
			return err
		}
	}
	for _, r := range u.Rows {
		if r.HouseholdID != householdID {
			return ErrInvalidInput
		}
		err := q.PutSeries(ctx, db.PutSeriesParams{
			ID: r.ID, HouseholdID: householdID, Name: r.Name, Kind: r.Kind, Every: r.Every, NextOn: r.NextOn, Amount: r.Amount,
			Varies: r.Varies, AccountID: r.AccountID, Payday: r.Payday, EndedOn: r.EndedOn, AnsweredOn: r.AnsweredOn, CreatedAt: r.CreatedAt,
		})
		if err != nil {
			return fmt.Errorf("putting a recurring payment back: %w", err)
		}
		if err := q.DeleteSkipped(ctx, r.ID); err != nil {
			return fmt.Errorf("clearing skipped days: %w", err)
		}
	}
	for _, d := range u.Skipped {
		if slices.ContainsFunc(u.Rows, func(w db.Series) bool { return w.ID == d.SeriesID }) {
			if err := q.AddSkipped(ctx, db.AddSkippedParams(d)); err != nil {
				return fmt.Errorf("putting a skipped day back: %w", err)
			}
		}
	}
	if err := q.DeleteDismissed(ctx, householdID); err != nil {
		return fmt.Errorf("clearing dismissed suggestions: %w", err)
	}
	for _, key := range u.Dismissed {
		if err := q.AddDismissed(ctx, db.AddDismissedParams{HouseholdID: householdID, Key: key}); err != nil {
			return fmt.Errorf("putting a dismissed suggestion back: %w", err)
		}
	}
	return nil
}

// dropSeries deletes a recurring payment; its payments are free.
func dropSeries(ctx context.Context, q *db.Queries, householdID, id int64) error {
	if err := q.ClearSeriesPayments(ctx, db.ClearSeriesPaymentsParams{SeriesID: nullInt(id), HouseholdID: householdID}); err != nil {
		return fmt.Errorf("freeing the payments of a recurring payment: %w", err)
	}
	if err := q.DeleteSkipped(ctx, id); err != nil {
		return fmt.Errorf("clearing skipped days: %w", err)
	}
	n, err := q.DeleteSeries(ctx, db.DeleteSeriesParams{ID: id, HouseholdID: householdID})
	if err != nil {
		return fmt.Errorf("deleting a recurring payment: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// ---- Reading ----

// SeriesOverview is what the page of recurring payments shows for a month.
type SeriesOverview struct {
	Today       string
	Month       string
	Months      []string
	Dues        []DueView
	Series      []SeriesView
	Suggestions []Suggestion
}

// Overview returns the month ("" is this one) with what is due in it, and all recurring payments.
func (s *Series) Overview(ctx context.Context, user db.User, month string) (SeriesOverview, error) {
	today := s.today()
	if month == "" {
		month = today[:7]
	}
	if _, err := time.Parse("2006-01", month); err != nil {
		return SeriesOverview{}, ErrDateInvalid
	}
	out := SeriesOverview{Today: today, Month: month}
	for i := range 8 {
		out.Months = append(out.Months, debts.AddMonths(today[:7], i-6))
	}
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		b, err := loadSeriesBook(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		for _, r := range b.rows {
			v := b.view(r, today)
			out.Series = append(out.Series, v)
			out.Dues = append(out.Dues, b.duesOf(v, month, today)...)
		}
		more, err := debtDues(ctx, q, user.HouseholdID, b.all, month, today)
		if err != nil {
			return err
		}
		out.Dues = append(out.Dues, more...)
		dismissed, err := q.ListDismissed(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing dismissed suggestions: %w", err)
		}
		out.Suggestions = b.suggestions(dismissed, today)
		return nil
	})
	return out, err
}

// SeriesDetails is one recurring payment with its payments and its rules.
type SeriesDetails struct {
	Today    string
	Series   SeriesView
	Payments []Transaction // the newest first
	Rules    []Rule
}

func (s *Series) Details(ctx context.Context, user db.User, id int64) (SeriesDetails, error) {
	out := SeriesDetails{Today: s.today()}
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		b, err := loadSeriesBook(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		row, ok := b.get(id)
		if !ok {
			return ErrNotFound
		}
		out.Series = b.view(row, out.Today)
		for _, r := range b.all {
			if r.SeriesID.Valid && r.SeriesID.Int64 == id {
				out.Payments = append(out.Payments, Transaction{ListTransactionsBetweenRow: r})
			}
		}
		all, err := rulesWithUse(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		out.Rules = slices.DeleteFunc(all, func(r Rule) bool { return r.Action != actionSeries || r.SeriesID.Int64 != id })
		return nil
	})
	return out, err
}

// Guess is what Moneta knows about a payment that people call recurring.
type Guess struct {
	Payments []recurring.Dated // others like it, and itself, the oldest first
	Pattern  *recurring.Pattern
}

// Guess looks for the payments that the words of a rule would find, with the payment itself.
func (s *Series) Guess(ctx context.Context, user db.User, payment int64, conditions []rules.Condition) (Guess, error) {
	conditions = rules.Clean(conditions)
	if rules.Check(conditions) != nil {
		return Guess{}, ErrRuleIncomplete
	}
	var out Guess
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		this, err := rowOf(ctx, q, user.HouseholdID, payment)
		if err != nil {
			return err
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		kind := kindOfRow(this)
		for _, r := range slices.Backward(all) {
			if r.ID == this.ID || (!r.Mirror && !r.DebtID.Valid && kindOfRow(r) == kind && rules.Fits(conditions, paymentOf(r))) {
				out.Payments = append(out.Payments, datedOf(r))
			}
		}
		if p, ok := recurring.Detect(out.Payments, s.today()); ok {
			out.Pattern = &p
		}
		return nil
	})
	return out, err
}

// ---- Changing ----

// text is the condition that finds payments by what stands in the statement.
func text(place string, words string) []rules.Condition {
	return []rules.Condition{{Kind: rules.KindText, Place: place, Fit: rules.FitContains, Words: []string{words}}}
}

// SeriesDraft is what people make a recurring payment of by hand: the words of a statement are
// optional, and make a rule that finds its payments.
type SeriesDraft struct {
	SeriesFields
	Words string
}

// Create makes a recurring payment, and the rule that finds its payments when there are words.
func (s *Series) Create(ctx context.Context, user db.User, n SeriesDraft) (Done, error) {
	f, err := n.clean()
	if err != nil {
		return Done{}, err
	}
	if words := norm.NFC.String(strings.TrimSpace(n.Words)); words != "" {
		return s.byRule(ctx, user, 0, RuleDraft{Conditions: text(rules.PlaceAny, words), Series: &SeriesResult{Name: f.Name, Fields: &f}}, 0)
	}
	return s.change(ctx, user, func(q *db.Queries, _ *seriesBook) (undoData, error) {
		_, err := insertSeries(ctx, q, user.HouseholdID, f)
		return undoData{}, err
	})
}

// byRule saves a rule about recurring payments in a transaction of its own.
func (s *Series) byRule(ctx context.Context, user db.User, id int64, d RuleDraft, also int64) (Done, error) {
	d, err := d.clean(true)
	if err != nil {
		return Done{}, err
	}
	var done Done
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		var err error
		done, err = saveRule(ctx, q, s.now, user.HouseholdID, id, d, Extras{}, also)
		return err
	})
	return done, err
}

// change runs a change of recurring payments in one transaction, with the way back: `edit` makes
// it and says what else to undo.
func (s *Series) change(ctx context.Context, user db.User, edit func(*db.Queries, *seriesBook) (undoData, error)) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		b, err := loadSeriesBook(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		snap, err := snapshotSeries(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		u, err := edit(q, b)
		if err != nil {
			return err
		}
		u.Series = snap
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, u)
		return err
	})
	return done, err
}

// Accept makes a suggestion a recurring payment, with a rule that finds its payments by the name
// in the statements. `name` is what people call it (empty: the name of the suggestion).
func (s *Series) Accept(ctx context.Context, user db.User, key, name string) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		b, err := loadSeriesBook(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		dismissed, err := q.ListDismissed(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing dismissed suggestions: %w", err)
		}
		list := b.suggestions(dismissed, s.today())
		i := slices.IndexFunc(list, func(x Suggestion) bool { return x.Key == key })
		if i < 0 {
			return ErrNotFound
		}
		g := list[i]
		if strings.TrimSpace(name) != "" {
			g.Name = name
		}
		f := SeriesFields{
			Name: g.Name, Kind: g.Kind, Every: g.Pattern.Every, Next: g.Pattern.Next, Amount: g.Pattern.Amount,
			Varies: g.Pattern.Varies, Account: g.Account,
		}
		d, err := RuleDraft{Conditions: text(rules.PlaceWho, g.Key), Series: &SeriesResult{Name: f.Name, Fields: &f}}.clean(true)
		if err != nil {
			return err
		}
		done, err = saveRule(ctx, q, s.now, user.HouseholdID, 0, d, Extras{}, 0)
		return err
	})
	return done, err
}

// Dismiss says that a suggestion is no recurring payment: it is never suggested again.
func (s *Series) Dismiss(ctx context.Context, user db.User, key string) (Done, error) {
	key = strings.TrimSpace(key)
	if key == "" || utf8.RuneCountInString(key) > 200 {
		return Done{}, ErrInvalidInput
	}
	return s.change(ctx, user, func(q *db.Queries, _ *seriesBook) (undoData, error) {
		return undoData{}, wrap(q.AddDismissed(ctx, db.AddDismissedParams{HouseholdID: user.HouseholdID, Key: key}), "dismissing a suggestion")
	})
}

// Answers to a note about a change (spec §7.6).
const (
	AnswerAccept = "accept" // expect the new amount
	AnswerOnce   = "once"   // only this time
	AnswerEnded  = "ended"  // it does not come any more
	AnswerGoesOn = "goesOn" // it does come
)

// Answer answers the note about a change of a recurring payment. The note comes again only with
// a later payment.
func (s *Series) Answer(ctx context.Context, user db.User, id int64, answer string) (Done, error) {
	if !slices.Contains([]string{AnswerAccept, AnswerOnce, AnswerEnded, AnswerGoesOn}, answer) {
		return Done{}, ErrInvalidInput
	}
	return s.change(ctx, user, func(q *db.Queries, b *seriesBook) (undoData, error) {
		row, ok := b.get(id)
		if !ok {
			return undoData{}, ErrNotFound
		}
		look := b.view(row, s.today()).Look
		if look.Last == nil {
			return undoData{}, ErrInvalidInput
		}
		amount, ended, answered := row.Amount, row.EndedOn, row.AnsweredOn
		switch answer {
		case AnswerAccept:
			if look.Change != nil && look.Change.Kind == recurring.ChangePrice {
				amount = look.Change.To
			}
		case AnswerEnded:
			ended = nullText(look.Last.Date)
		default:
			answered = nullText(look.Last.Date)
		}
		return undoData{}, wrap(setAnswer(ctx, q, user.HouseholdID, id, amount, ended, answered), "answering a note")
	})
}

func setAnswer(ctx context.Context, q *db.Queries, householdID, id, amount int64, ended, answered sql.NullString) error {
	_, err := q.SetSeriesAnswer(ctx, db.SetSeriesAnswerParams{Amount: amount, EndedOn: ended, AnsweredOn: answered, ID: id, HouseholdID: householdID})
	return err
}

// Save changes what people said about a recurring payment.
func (s *Series) Save(ctx context.Context, user db.User, id int64, f SeriesFields) (Done, error) {
	f, err := f.clean()
	if err != nil {
		return Done{}, err
	}
	return s.change(ctx, user, func(q *db.Queries, _ *seriesBook) (undoData, error) {
		if err := checkSeriesAccount(ctx, q, user.HouseholdID, f); err != nil {
			return undoData{}, err
		}
		n, err := q.UpdateSeries(ctx, db.UpdateSeriesParams{
			Name: f.Name, Kind: f.Kind, Every: string(f.Every), NextOn: f.Next, Amount: f.Amount, Varies: f.Varies,
			AccountID: nullInt(f.Account), Payday: f.Payday, ID: id, HouseholdID: user.HouseholdID,
		})
		if err != nil {
			return undoData{}, fmt.Errorf("saving a recurring payment: %w", err)
		}
		if n == 0 {
			return undoData{}, ErrNotFound
		}
		return undoData{}, onePayday(ctx, q, user.HouseholdID, id, f.Payday)
	})
}

// SetEnded says that a recurring payment does not come any more, or after all does.
func (s *Series) SetEnded(ctx context.Context, user db.User, id int64, ended bool) (Done, error) {
	return s.change(ctx, user, func(q *db.Queries, b *seriesBook) (undoData, error) {
		row, ok := b.get(id)
		if !ok {
			return undoData{}, ErrNotFound
		}
		day := s.today()
		return undoData{}, wrap(setAnswer(ctx, q, user.HouseholdID, id, row.Amount, sql.NullString{String: day, Valid: ended}, nullText(day)), "ending a recurring payment")
	})
}

// Skip says that the payment that should be here by now does not come this time.
func (s *Series) Skip(ctx context.Context, user db.User, id int64) (Done, error) {
	return s.change(ctx, user, func(q *db.Queries, b *seriesBook) (undoData, error) {
		row, ok := b.get(id)
		if !ok {
			return undoData{}, ErrNotFound
		}
		missing := b.view(row, s.today()).Look.Missing
		if missing == "" {
			return undoData{}, ErrInvalidInput
		}
		return undoData{}, wrap(q.AddSkipped(ctx, db.AddSkippedParams{SeriesID: id, Day: missing}), "skipping a day")
	})
}

// Delete deletes a recurring payment and its rules. Its payments stay, free again.
func (s *Series) Delete(ctx context.Context, user db.User, id int64) (Done, error) {
	return s.change(ctx, user, func(q *db.Queries, b *seriesBook) (undoData, error) {
		if _, ok := b.get(id); !ok {
			return undoData{}, ErrNotFound
		}
		list, err := listRules(ctx, q, user.HouseholdID)
		if err != nil {
			return undoData{}, err
		}
		u := undoData{WithRules: true, Rules: rowsOf(list)}
		for _, r := range b.all {
			if r.SeriesID.Valid && r.SeriesID.Int64 == id {
				u.Links = append(u.Links, linkChange{ID: r.ID, Before: linkOf(r)})
			}
		}
		var rest []engineRule
		for _, r := range list {
			if r.row.Action != actionSeries || r.row.SeriesID.Int64 != id {
				rest = append(rest, r)
				continue
			}
			if err := dropRule(ctx, q, user.HouseholdID, r.ID); err != nil {
				return undoData{}, err
			}
		}
		if err := reorder(ctx, q, user.HouseholdID, rowsOf(rest)); err != nil {
			return undoData{}, err
		}
		return u, dropSeries(ctx, q, user.HouseholdID, id)
	})
}

// MarkTo is the recurring payment a payment is put in: one that is there (ID), or a new one.
type MarkTo struct {
	ID     int64
	Fields *SeriesFields
}

// Mark says that a payment is a payment of a recurring payment. With conditions, the others that
// they find join too, now and later: that is a rule.
func (s *Series) Mark(ctx context.Context, user db.User, payment int64, to MarkTo, conditions []rules.Condition) (Done, error) {
	result := SeriesResult{ID: to.ID}
	switch {
	case to.Fields != nil:
		f, err := to.Fields.clean()
		if err != nil {
			return Done{}, err
		}
		result.Fields, result.Name = &f, f.Name
	case to.ID == 0:
		return Done{}, ErrInvalidInput
	}
	if len(conditions) > 0 {
		return s.byRule(ctx, user, 0, RuleDraft{Conditions: conditions, Series: &result}, payment)
	}
	return s.change(ctx, user, func(q *db.Queries, _ *seriesBook) (undoData, error) {
		r, err := rowOf(ctx, q, user.HouseholdID, payment)
		if err != nil {
			return undoData{}, err
		}
		if r.Mirror {
			return undoData{}, ErrAddedByMoneta
		}
		id := to.ID
		if id != 0 {
			if _, err := ownSeries(ctx, q, user.HouseholdID, id); err != nil {
				return undoData{}, err
			}
		} else if id, err = insertSeries(ctx, q, user.HouseholdID, *result.Fields); err != nil {
			return undoData{}, err
		}
		return undoData{Links: []linkChange{{ID: payment, Before: linkOf(r), After: link{Series: id, Source: sourceManual}}}}, nil
	})
}

// Unmark says that a payment is no payment of a recurring payment.
func (s *Series) Unmark(ctx context.Context, user db.User, payment int64) (Done, error) {
	return s.change(ctx, user, func(q *db.Queries, _ *seriesBook) (undoData, error) {
		r, err := rowOf(ctx, q, user.HouseholdID, payment)
		if err != nil {
			return undoData{}, err
		}
		if !r.SeriesID.Valid {
			return undoData{}, ErrNotFound
		}
		return undoData{Links: []linkChange{{ID: payment, Before: linkOf(r)}}}, nil
	})
}
