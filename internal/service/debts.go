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
	"unicode/utf8"

	"moneta/internal/debts"
	"moneta/internal/importer"
	"moneta/internal/rules"
	"moneta/internal/store"
	"moneta/internal/store/db"

	"golang.org/x/text/unicode/norm"
)

// Debts are the debts of a household, their schedules and the payoff plan (spec §6.7, §7.5).
// What is left, the plan and the progress are worked out by internal/debts.
type Debts struct {
	store *store.Store
	now   func() time.Time
}

func NewDebts(s *store.Store) *Debts { return &Debts{store: s, now: time.Now} }

// DebtKinds are the kinds of debts.
var DebtKinds = []string{"loan", "mortgage", "card", "leasing", "personal", "other"}

const (
	maxDebtName = 80
	maxRate     = 100_00 // 100% a year
	// cellsShown is how many lines of a schedule the page gets to show its columns.
	cellsShown = 30
)

// DebtFields is a debt as people fill it in.
type DebtFields struct {
	Name, Kind, Lender, Reference string
	Original                      int64 // 0: nobody said
	Balance                       int64
	AsOf                          string
	Rate, Payment, Day            int64
}

// Due is an instalment that is to be paid.
type Due struct {
	Date   string
	Amount int64
}

// DebtView is a debt as the pages show it.
type DebtView struct {
	db.Debt
	Left           int64
	InterestYear   int64
	InterestTotal  int64
	Next           *Due
	Missing        string // the day of a payment that was due and is not here
	Free           string // the month the plan pays it off; empty: never
	LastInstalment string // the month of the last instalment of the lender
}

// UnknownLoan is a contract number in payments that no debt has.
type UnknownLoan struct {
	Reference, Lender string
	Payments          int64
	Last              string
}

// DebtsOverview is the page of all debts.
type DebtsOverview struct {
	Today    string
	Debts    []DebtView
	Plan     debts.Plan
	Payoff   debts.Payoff
	Past     []debts.Month
	Progress *debts.Progress
	Unknown  []UnknownLoan
}

// Instalment is a row of a schedule with its id.
type Instalment struct {
	ID int64
	debts.Row
}

// DebtPayment is a payment of a debt and the instalment it was for, or that it was extra.
type DebtPayment struct {
	Transaction Transaction
	Due         string
	Extra       bool
}

// DebtDetails is the page of one debt.
type DebtDetails struct {
	Debt     DebtView
	Schedule []Instalment
	Payments []DebtPayment
	Past     []debts.Month
	Course   debts.Course
}

// ---- Reading ----

// ledger is everything the pages of debts are worked out from.
type ledger struct {
	today, now, start string // "2026-03-05", "2026-03" and the month after it
	from              string // the first day with a payment
	debts             []db.Debt
	schedules         map[int64][]db.DebtInstalment
	payments          map[int64][]debts.Payment
	rows              map[int64]db.ListTransactionsBetweenRow
	all               []db.ListTransactionsBetweenRow
	plan              debts.Plan
	saved             *db.DebtPlan
}

func (s *Debts) today() string { return s.now().Format(time.DateOnly) }

func loadLedger(ctx context.Context, q *db.Queries, householdID int64, today string) (*ledger, error) {
	l := &ledger{
		today: today, now: today[:7], start: debts.AddMonths(today[:7], 1),
		schedules: map[int64][]db.DebtInstalment{}, payments: map[int64][]debts.Payment{},
		rows: map[int64]db.ListTransactionsBetweenRow{}, plan: debts.Plan{Strategy: debts.ByRate},
	}
	var err error
	if l.debts, err = q.ListDebts(ctx, householdID); err != nil {
		return nil, fmt.Errorf("listing debts: %w", err)
	}
	instalments, err := q.ListHouseholdInstalments(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing instalments: %w", err)
	}
	for _, r := range instalments {
		l.schedules[r.DebtID] = append(l.schedules[r.DebtID], r)
	}
	if l.all, err = rows(ctx, q, householdID, -1); err != nil {
		return nil, err
	}
	for _, r := range l.all {
		if r.Mirror {
			continue
		}
		l.from = r.BookedOn // the newest first, so the last one is the oldest
		if r.DebtID.Valid && !r.TransferID.Valid {
			l.rows[r.ID] = r
			l.payments[r.DebtID.Int64] = append(l.payments[r.DebtID.Int64], debts.Payment{
				ID: r.ID, Day: r.BookedOn, Amount: r.Amount, Interest: r.DebtInterest,
			})
		}
	}
	saved, err := q.LatestDebtPlan(ctx, householdID)
	switch {
	case errors.Is(err, sql.ErrNoRows):
	case err != nil:
		return nil, fmt.Errorf("getting the plan: %w", err)
	default:
		l.saved = &saved
		l.plan = debts.Plan{Strategy: saved.Strategy, Extra: saved.Extra, Debt: saved.DebtID.Int64}
	}
	return l, nil
}

func (l *ledger) schedule(id int64) []debts.Instalment {
	var out []debts.Instalment
	for _, r := range l.schedules[id] {
		out = append(out, instalmentOf(r))
	}
	return out
}

func (l *ledger) left(d db.Debt) int64 {
	if d.ClosedOn.Valid {
		return 0
	}
	return debts.Left(d.Balance, d.AsOf, l.payments[d.ID], l.today)
}

// open are the debts that the plan pays, from the month after today.
func (l *ledger) open() []debts.Open {
	var out []debts.Open
	for _, d := range l.debts {
		left := l.left(d)
		if left <= 0 {
			continue
		}
		o := debts.Open{ID: d.ID, Left: left, Rate: d.Rate, Payment: d.Payment}
		for _, row := range l.schedule(d.ID) {
			if row.Date >= l.start {
				o.Schedule = append(o.Schedule, row)
			}
		}
		out = append(out, o)
	}
	return out
}

func (l *ledger) payoff(plan debts.Plan, lumps map[string]int64) debts.Payoff {
	return debts.PayoffOf(l.open(), l.start, plan, lumps)
}

func (l *ledger) known(d db.Debt) debts.Known {
	return debts.Known{ID: d.ID, Balance: d.Balance, AsOf: d.AsOf, Payments: l.payments[d.ID]}
}

// match says which instalments were paid, and what each payment was for.
func (l *ledger) match(d db.Debt) ([]debts.Row, []debts.Assigned) {
	if schedule := l.schedule(d.ID); len(schedule) > 0 {
		return debts.Match(schedule, l.payments[d.ID], cmp.Or(l.from, l.today), l.today)
	}
	return nil, debts.MatchUsual(l.payments[d.ID], d.Payment, int(d.Day))
}

func (l *ledger) view(d db.Debt, plan debts.Course) DebtView {
	v := DebtView{Debt: d, Left: l.left(d)}
	for _, p := range l.payments[d.ID] {
		v.InterestTotal += p.Interest
		if strings.HasPrefix(p.Day, l.today[:4]) {
			v.InterestYear += p.Interest
		}
	}
	rows, _ := l.match(d)
	if len(rows) > 0 {
		v.LastInstalment = rows[len(rows)-1].Date[:7]
	}
	if v.Left == 0 {
		return v
	}
	for _, m := range plan.Months {
		if m.Left[d.ID] == 0 {
			v.Free = m.Month
			break
		}
	}
	if len(rows) > 0 {
		for _, r := range rows {
			if r.State == debts.Missing && v.Missing == "" && r.Date > d.AsOf {
				v.Missing = r.Date
			}
			if r.State == debts.Next && v.Next == nil {
				v.Next = &Due{Date: r.Date, Amount: r.Total()}
			}
		}
		return v
	}
	due := dueIn(l.now, d.Day)
	paid := slices.ContainsFunc(l.payments[d.ID], func(p debts.Payment) bool { return p.Amount < 0 && strings.HasPrefix(p.Day, l.now) })
	date := due
	if paid || due < l.today {
		date = dueIn(l.start, d.Day)
	}
	v.Next = &Due{Date: date, Amount: min(d.Payment, v.Left+debts.MonthlyInterest(v.Left, d.Rate))}
	if !paid && due > d.AsOf && debts.DaysBetween(due, l.today) > debts.Soon {
		v.Missing = due
	}
	return v
}

// dueIn is the day a debt is due in a month: its day, or the last day of a shorter month.
func dueIn(month string, day int64) string {
	t, err := time.Parse("2006-01", month)
	if err != nil {
		return month + "-01"
	}
	last := t.AddDate(0, 1, -1).Day()
	return fmt.Sprintf("%s-%02d", month, min(int(day), last))
}

// Overview returns the debts, the plan and what it does, the progress and the unknown loans.
func (s *Debts) Overview(ctx context.Context, user db.User) (DebtsOverview, error) {
	var out DebtsOverview
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		l, err := loadLedger(ctx, q, user.HouseholdID, s.today())
		if err != nil {
			return err
		}
		out = DebtsOverview{Today: l.today, Plan: l.plan, Payoff: l.payoff(l.plan, nil)}
		var open []debts.Known
		since := l.now
		for _, d := range l.debts {
			out.Debts = append(out.Debts, l.view(d, out.Payoff.Plan))
			if !d.ClosedOn.Valid {
				open = append(open, l.known(d))
				since = min(since, d.AsOf[:7])
			}
		}
		if l.saved != nil {
			since = l.saved.SavedOn[:7]
		}
		out.Past = debts.Past(open, since, l.now)
		if out.Progress, err = l.progress(out.Payoff.Plan); err != nil {
			return err
		}
		out.Unknown, err = unknownLoans(ctx, q, user.HouseholdID, l.all)
		return err
	})
	return out, err
}

// snapshotMonth is a month of a saved plan.
type snapshotMonth struct {
	Month string          `json:"month"`
	Left  map[int64]int64 `json:"left"`
}

// progress compares the months since the plan was saved with it. Nil while no month has ended
// since then.
func (l *ledger) progress(current debts.Course) (*debts.Progress, error) {
	if l.saved == nil {
		return nil, nil
	}
	first := debts.AddMonths(l.saved.SavedOn[:7], 1)
	if first > l.now {
		return nil, nil
	}
	snap := debts.Snapshot{Saved: l.saved.SavedOn}
	if err := json.Unmarshal([]byte(l.saved.StartLeft), &snap.Start); err != nil {
		return nil, fmt.Errorf("reading a plan: %w", err)
	}
	var months []snapshotMonth
	if err := json.Unmarshal([]byte(l.saved.Months), &months); err != nil {
		return nil, fmt.Errorf("reading a plan: %w", err)
	}
	for _, m := range months {
		snap.Months = append(snap.Months, debts.Month{Month: m.Month, Left: m.Left})
	}
	var known []debts.Known
	for _, d := range l.debts {
		if _, ok := snap.Start[d.ID]; ok {
			known = append(known, l.known(d))
		}
	}
	p := debts.ProgressOf(snap, debts.Past(known, first, l.now), current)
	return &p, nil
}

// unknownLoans are the contract numbers in payments that a rule going by the contract number fits,
// and that no debt has.
func unknownLoans(ctx context.Context, q *db.Queries, householdID int64, all []db.ListTransactionsBetweenRow) ([]UnknownLoan, error) {
	list, err := listRules(ctx, q, householdID)
	if err != nil {
		return nil, err
	}
	var byReference []engineRule
	for _, r := range list {
		if r.On && r.row.Action == actionDebt && r.row.DebtByReference {
			byReference = append(byReference, r)
		}
	}
	loans := map[string]*UnknownLoan{}
	var order []string
	for _, r := range all {
		if r.Amount >= 0 || r.Mirror || r.CategoryID.Valid || r.TransferID.Valid || r.DebtID.Valid {
			continue
		}
		p := paymentOf(r)
		fits := slices.ContainsFunc(byReference, func(rule engineRule) bool {
			return rules.Fits(rule.Conditions, p) && rule.book.debtOf(rule.row, r) == nil
		})
		if !fits {
			continue
		}
		reference := debts.ReferenceIn(r.Reference, r.Description, r.Counterparty)
		if reference == "" {
			continue
		}
		loan, ok := loans[reference]
		if !ok {
			// The payments come the newest first.
			loan = &UnknownLoan{Reference: reference, Lender: r.Counterparty, Last: r.BookedOn}
			loans[reference] = loan
			order = append(order, reference)
		}
		loan.Payments++
	}
	out := make([]UnknownLoan, 0, len(order))
	for _, reference := range order {
		out = append(out, *loans[reference])
	}
	return out, nil
}

// Details returns the page of one debt.
func (s *Debts) Details(ctx context.Context, user db.User, id int64) (DebtDetails, error) {
	var out DebtDetails
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		l, err := loadLedger(ctx, q, user.HouseholdID, s.today())
		if err != nil {
			return err
		}
		i := slices.IndexFunc(l.debts, func(d db.Debt) bool { return d.ID == id })
		if i < 0 {
			return ErrNotFound
		}
		d := l.debts[i]
		plan := l.payoff(l.plan, nil).Plan
		out.Debt = l.view(d, plan)
		rows, assigned := l.match(d)
		for j, r := range rows {
			out.Schedule = append(out.Schedule, Instalment{ID: l.schedules[id][j].ID, Row: r})
		}
		for _, a := range assigned {
			out.Payments = append(out.Payments, DebtPayment{
				Transaction: Transaction{ListTransactionsBetweenRow: l.rows[a.Payment]}, Due: a.Due, Extra: a.Extra,
			})
		}
		slices.SortStableFunc(out.Payments, func(a, b DebtPayment) int {
			return cmp.Or(strings.Compare(b.Transaction.BookedOn, a.Transaction.BookedOn), cmp.Compare(b.Transaction.ID, a.Transaction.ID))
		})
		if own := l.payments[id]; len(own) > 0 {
			first := l.now
			for _, p := range own {
				first = min(first, p.Day[:7])
			}
			out.Past = debts.Past([]debts.Known{l.known(d)}, debts.AddMonths(first, -1), l.now)
		}
		out.Course = courseOf(d, out.Debt.Left, plan)
		out.Course.Free = out.Debt.Free
		return nil
	})
	return out, err
}

// courseOf is what is left of one debt in the months of a plan, until it is paid off.
func courseOf(d db.Debt, left int64, plan debts.Course) debts.Course {
	var c debts.Course
	for _, m := range plan.Months {
		if left == 0 {
			break
		}
		interest := debts.MonthlyInterest(left, d.Rate)
		next := m.Left[d.ID]
		c.Months = append(c.Months, debts.Month{
			Month: m.Month, Left: map[int64]int64{d.ID: next}, Paid: max(0, left+interest-next), Interest: interest,
		})
		c.Interest += interest
		left = next
	}
	c.InterestBy = map[int64]int64{d.ID: c.Interest}
	return c
}

// ---- The plan ----

func checkPlan(ctx context.Context, q *db.Queries, householdID int64, plan debts.Plan) error {
	if !slices.Contains(debts.Strategies, plan.Strategy) || plan.Extra < 0 {
		return ErrInvalidInput
	}
	if plan.Debt != 0 {
		if _, err := q.GetDebt(ctx, db.GetDebtParams{ID: plan.Debt, HouseholdID: householdID}); err != nil {
			return notFound(err)
		}
	}
	return nil
}

// Preview shows what a plan would do, with one-off payments (month → cents). Nothing is saved.
func (s *Debts) Preview(ctx context.Context, user db.User, plan debts.Plan, lumps map[string]int64) (debts.Payoff, error) {
	var out debts.Payoff
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		if err := checkPlan(ctx, q, user.HouseholdID, plan); err != nil {
			return err
		}
		for _, cents := range lumps {
			if cents < 0 {
				return ErrInvalidInput
			}
		}
		l, err := loadLedger(ctx, q, user.HouseholdID, s.today())
		if err != nil {
			return err
		}
		out = l.payoff(plan, lumps)
		return nil
	})
	return out, err
}

// SavePlan saves the plan of the household. Only a plan that changes is saved, with what it
// wants to be left at the end of each month: the progress is measured against it.
func (s *Debts) SavePlan(ctx context.Context, user db.User, plan debts.Plan) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		if err := checkPlan(ctx, q, user.HouseholdID, plan); err != nil {
			return err
		}
		if plan.Strategy != debts.ByOne {
			plan.Debt = 0
		}
		l, err := loadLedger(ctx, q, user.HouseholdID, s.today())
		if err != nil {
			return err
		}
		if l.saved != nil && l.plan == plan {
			return nil
		}
		start := map[int64]int64{}
		for _, o := range l.open() {
			start[o.ID] = o.Left
		}
		var months []snapshotMonth
		for _, m := range l.payoff(plan, nil).Plan.Months {
			months = append(months, snapshotMonth{Month: m.Month, Left: m.Left})
		}
		startJSON, err := json.Marshal(start)
		if err != nil {
			return fmt.Errorf("writing a plan: %w", err)
		}
		monthsJSON, err := json.Marshal(months)
		if err != nil {
			return fmt.Errorf("writing a plan: %w", err)
		}
		if _, err := q.CreateDebtPlan(ctx, db.CreateDebtPlanParams{
			HouseholdID: user.HouseholdID, Strategy: plan.Strategy, Extra: plan.Extra,
			DebtID: sql.NullInt64{Int64: plan.Debt, Valid: plan.Debt != 0}, SavedOn: l.today,
			StartLeft: string(startJSON), Months: string(monthsJSON),
		}); err != nil {
			return fmt.Errorf("saving the plan: %w", err)
		}
		return nil
	})
}

// ---- Changing debts ----

func (f DebtFields) clean() (DebtFields, error) {
	f.Name = norm.NFC.String(strings.TrimSpace(f.Name))
	f.Lender = norm.NFC.String(strings.TrimSpace(f.Lender))
	f.Reference = norm.NFC.String(strings.TrimSpace(f.Reference))
	if f.Name == "" {
		return f, ErrNameRequired
	}
	if _, err := time.Parse(time.DateOnly, f.AsOf); err != nil {
		return f, ErrDateInvalid
	}
	switch {
	case utf8.RuneCountInString(f.Name) > maxDebtName, utf8.RuneCountInString(f.Lender) > maxDebtName,
		utf8.RuneCountInString(f.Reference) > maxDebtName, !slices.Contains(DebtKinds, f.Kind),
		f.Original < 0, f.Balance < 0, f.Rate < 0, f.Rate > maxRate, f.Payment < 0, f.Day < 1, f.Day > 31:
		return f, ErrInvalidInput
	}
	return f, nil
}

// Save makes a debt (id 0) or changes one. When it has a contract number, the rules that go by
// the number find its payments among those that are nothing yet.
func (s *Debts) Save(ctx context.Context, user db.User, id int64, f DebtFields) (int64, error) {
	f, err := f.clean()
	if err != nil {
		return 0, err
	}
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		original := sql.NullInt64{Int64: f.Original, Valid: f.Original > 0}
		if id == 0 {
			d, err := q.CreateDebt(ctx, db.CreateDebtParams{
				HouseholdID: user.HouseholdID, Name: f.Name, Kind: f.Kind, Lender: f.Lender, Reference: f.Reference,
				Original: original, Balance: f.Balance, AsOf: f.AsOf, Rate: f.Rate, Payment: f.Payment, Day: f.Day,
			})
			if err != nil {
				return fmt.Errorf("saving a debt: %w", err)
			}
			id = d.ID
		} else {
			n, err := q.UpdateDebt(ctx, db.UpdateDebtParams{
				Name: f.Name, Kind: f.Kind, Lender: f.Lender, Reference: f.Reference, Original: original,
				Balance: f.Balance, AsOf: f.AsOf, Rate: f.Rate, Payment: f.Payment, Day: f.Day,
				ID: id, HouseholdID: user.HouseholdID,
			})
			if err != nil {
				return fmt.Errorf("saving a debt: %w", err)
			}
			if n == 0 {
				return ErrNotFound
			}
		}
		folded := fold(f.Reference)
		if len([]rune(folded)) < minReference {
			return nil
		}
		return classifyNew(ctx, q, user.HouseholdID, s.now().UTC().Format(classifiedFormat), func(r db.ListTransactionsBetweenRow) bool {
			return strings.Contains(fold(r.Counterparty+" "+r.Description+" "+r.Reference), folded)
		})
	})
	return id, err
}

// debtUndoOf is the debt and its schedule as they are now.
func debtUndoOf(ctx context.Context, q *db.Queries, householdID, id int64) (*debtUndo, error) {
	d, err := q.GetDebt(ctx, db.GetDebtParams{ID: id, HouseholdID: householdID})
	if err != nil {
		return nil, notFound(err)
	}
	rows, err := q.ListInstalments(ctx, db.ListInstalmentsParams{HouseholdID: householdID, DebtID: id})
	if err != nil {
		return nil, fmt.Errorf("listing instalments: %w", err)
	}
	return &debtUndo{Row: d, Instalments: rows}, nil
}

// SetClosed closes a debt (it is paid off) or opens it again, with an undo.
func (s *Debts) SetClosed(ctx context.Context, user db.User, id int64, closed bool) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		before, err := debtUndoOf(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		if _, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Debt: before}); err != nil {
			return err
		}
		day := sql.NullString{String: s.today(), Valid: closed}
		_, err = q.SetDebtClosed(ctx, db.SetDebtClosedParams{ClosedOn: day, ID: id, HouseholdID: user.HouseholdID})
		return wrap(err, "closing a debt")
	})
	return done, err
}

// Delete deletes a debt, with an undo. Its payments are nothing again, and its rules go.
func (s *Debts) Delete(ctx context.Context, user db.User, id int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		before, err := debtUndoOf(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		list, err := q.ListRules(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing rules: %w", err)
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		var changes []rowChange
		for _, r := range all {
			if r.DebtID.Int64 == id && !r.Mirror {
				now := stateOf(r)
				changes = append(changes, rowChange{ID: r.ID, Before: now, After: state{NotTransfer: now.NotTransfer}})
			}
		}
		u := undoData{WithRules: true, Rules: list, Rows: changes, Debt: before}
		if done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, u); err != nil {
			return err
		}
		var kept []db.Rule
		for _, r := range list {
			if r.Action == actionDebt && r.DebtID.Int64 == id {
				if err := dropRule(ctx, q, user.HouseholdID, r.ID); err != nil {
					return err
				}
				continue
			}
			kept = append(kept, r)
		}
		if err := reorder(ctx, q, user.HouseholdID, kept); err != nil {
			return err
		}
		_, err = q.SetDebtDeleted(ctx, db.SetDebtDeletedParams{Deleted: true, ID: id, HouseholdID: user.HouseholdID})
		return wrap(err, "deleting a debt")
	})
	return done, err
}

// ---- The schedule ----

// InstalmentFields is an instalment as people type it.
type InstalmentFields struct {
	Date                     string
	Principal, Interest, Fee int64
}

func (f InstalmentFields) check() error {
	if _, err := time.Parse(time.DateOnly, f.Date); err != nil {
		return ErrDateInvalid
	}
	if f.Principal < 0 || f.Interest < 0 || f.Fee < 0 || f.Principal+f.Interest+f.Fee == 0 {
		return ErrInvalidInput
	}
	return nil
}

// SaveInstalment adds an instalment to the schedule of a debt (id 0), or changes one.
func (s *Debts) SaveInstalment(ctx context.Context, user db.User, debtID, id int64, f InstalmentFields) (int64, error) {
	if err := f.check(); err != nil {
		return 0, err
	}
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := q.GetDebt(ctx, db.GetDebtParams{ID: debtID, HouseholdID: user.HouseholdID}); err != nil {
			return notFound(err)
		}
		if id == 0 {
			r, err := q.CreateInstalment(ctx, db.CreateInstalmentParams{
				HouseholdID: user.HouseholdID, DebtID: debtID, DueOn: f.Date, Principal: f.Principal, Interest: f.Interest, Fee: f.Fee,
			})
			id = r.ID
			return wrap(err, "saving an instalment")
		}
		n, err := q.UpdateInstalment(ctx, db.UpdateInstalmentParams{
			DueOn: f.Date, Principal: f.Principal, Interest: f.Interest, Fee: f.Fee, ID: id, DebtID: debtID, HouseholdID: user.HouseholdID,
		})
		if err != nil {
			return fmt.Errorf("saving an instalment: %w", err)
		}
		if n == 0 {
			return ErrNotFound
		}
		return nil
	})
	return id, err
}

// DeleteInstalment deletes one instalment (id), or the whole schedule (id 0), with an undo.
func (s *Debts) DeleteInstalment(ctx context.Context, user db.User, debtID, id int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		before, err := debtUndoOf(ctx, q, user.HouseholdID, debtID)
		if err != nil {
			return err
		}
		if id != 0 && !slices.ContainsFunc(before.Instalments, func(r db.DebtInstalment) bool { return r.ID == id }) {
			return ErrNotFound
		}
		if _, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Debt: before}); err != nil {
			return err
		}
		if id == 0 {
			return wrap(q.DeleteInstalments(ctx, db.DeleteInstalmentsParams{HouseholdID: user.HouseholdID, DebtID: debtID}), "clearing a schedule")
		}
		_, err = q.DeleteInstalment(ctx, db.DeleteInstalmentParams{ID: id, DebtID: debtID, HouseholdID: user.HouseholdID})
		return wrap(err, "deleting an instalment")
	})
	return done, err
}

// ScheduleReading is what a file with a schedule means, read with some settings.
type ScheduleReading struct {
	Settings importer.ScheduleSettings
	Cells    [][]string // the first lines, split into cells
	Lines    []importer.ScheduleLine
	Terms    *importer.ScheduleTerms
}

// ReadSchedule reads a schedule (a file or pasted text) for a debt; without settings Moneta
// guesses them. Nothing is saved.
func (s *Debts) ReadSchedule(ctx context.Context, user db.User, debtID int64, raw []byte, settings *importer.ScheduleSettings) (ScheduleReading, error) {
	if _, err := s.store.GetDebt(ctx, db.GetDebtParams{ID: debtID, HouseholdID: user.HouseholdID}); err != nil {
		return ScheduleReading{}, notFound(err)
	}
	return s.readSchedule(raw, settings)
}

func (s *Debts) readSchedule(raw []byte, settings *importer.ScheduleSettings) (ScheduleReading, error) {
	text, err := importer.Decode(raw)
	if err != nil || strings.TrimSpace(text) == "" {
		return ScheduleReading{}, ErrNotASchedule
	}
	var set importer.ScheduleSettings
	if settings != nil {
		set = *settings
	} else {
		set = importer.GuessSchedule(text)
	}
	if !slices.Contains(importer.ScheduleSeparators, set.Separator) || !slices.Contains(importer.DateFormats, set.Dates) ||
		(set.Decimal != "," && set.Decimal != ".") || set.FirstLine < 1 {
		return ScheduleReading{}, ErrInvalidInput
	}
	cells := importer.Split(text, set.Separator)
	res := importer.ReadSchedule(cells, set, s.today())
	for len(set.Columns) < res.Width {
		set.Columns = append(set.Columns, "ignore")
	}
	return ScheduleReading{Settings: set, Cells: cells[:min(len(cells), cellsShown)], Lines: res.Lines, Terms: res.Terms}, nil
}

// SaveSchedule reads a schedule again, exactly as it was shown, and puts its instalments in the
// place of the schedule of the debt. The debt gets its balance, rate, payment and day from it.
func (s *Debts) SaveSchedule(ctx context.Context, user db.User, debtID int64, raw []byte, settings importer.ScheduleSettings) error {
	if len(importer.MissingScheduleRoles(settings.Columns)) > 0 {
		return ErrScheduleIncomplete
	}
	reading, err := s.readSchedule(raw, &settings)
	if err != nil {
		return err
	}
	var good []importer.ScheduleLine
	for _, l := range reading.Lines {
		if l.Status == importer.StatusNew {
			good = append(good, l)
		}
	}
	if len(good) == 0 || reading.Terms == nil {
		return ErrScheduleEmpty
	}
	return s.store.Tx(ctx, func(q *db.Queries) error {
		d, err := q.GetDebt(ctx, db.GetDebtParams{ID: debtID, HouseholdID: user.HouseholdID})
		if err != nil {
			return notFound(err)
		}
		if err := q.DeleteInstalments(ctx, db.DeleteInstalmentsParams{HouseholdID: user.HouseholdID, DebtID: debtID}); err != nil {
			return fmt.Errorf("clearing a schedule: %w", err)
		}
		for _, l := range good {
			if _, err := q.CreateInstalment(ctx, db.CreateInstalmentParams{
				HouseholdID: user.HouseholdID, DebtID: debtID, DueOn: l.Date, Principal: l.Principal, Interest: l.Interest, Fee: l.Fee,
			}); err != nil {
				return fmt.Errorf("saving an instalment: %w", err)
			}
		}
		t := reading.Terms
		_, err = q.UpdateDebt(ctx, db.UpdateDebtParams{
			Name: d.Name, Kind: d.Kind, Lender: d.Lender, Reference: d.Reference, Original: d.Original,
			Balance: t.Balance, AsOf: t.AsOf, Rate: min(t.Rate, maxRate), Payment: t.Payment, Day: int64(t.Day),
			ID: debtID, HouseholdID: user.HouseholdID,
		})
		return wrap(err, "saving a debt")
	})
}

// ---- Payments ----

// MarkPayment says by hand that a payment pays a debt, with the cents of it that are interest.
func (s *Debts) MarkPayment(ctx context.Context, user db.User, id, debtID, interest int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		r, err := rowOf(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		if r.Mirror {
			return ErrAddedByMoneta
		}
		if interest < 0 || interest > abs(r.Amount) {
			return ErrInvalidInput
		}
		if _, err := q.GetDebt(ctx, db.GetDebtParams{ID: debtID, HouseholdID: user.HouseholdID}); err != nil {
			return notFound(err)
		}
		now := stateOf(r)
		next := manual(s.now().UTC().Format(classifiedFormat))
		next.Debt, next.Interest, next.NotTransfer = debtID, interest, now.NotTransfer
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Rows: []rowChange{{ID: id, Before: now, After: next}}})
		return err
	})
	return done, err
}

// UnmarkPayment says that a payment does not pay a debt. It is nothing then, chosen by hand, so the
// rules do not make it a payment of the debt again.
func (s *Debts) UnmarkPayment(ctx context.Context, user db.User, id int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		r, err := rowOf(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		if !r.DebtID.Valid {
			return ErrNotDebtPayment
		}
		now := stateOf(r)
		next := manual(s.now().UTC().Format(classifiedFormat))
		next.NotTransfer = now.NotTransfer
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Rows: []rowChange{{ID: id, Before: now, After: next}}})
		return err
	})
	return done, err
}

// RulesOf returns the ids of the rules about a debt; for a rule that goes by the contract number,
// when it gave this debt to a payment.
func (s *Debts) RulesOf(ctx context.Context, user db.User, id int64) ([]int64, error) {
	var out []int64
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := q.GetDebt(ctx, db.GetDebtParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return notFound(err)
		}
		list, err := q.ListDebtRules(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing rules: %w", err)
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		used := map[int64]bool{}
		for _, r := range all {
			if r.DebtID.Int64 == id && r.ClassifiedByRuleID.Valid {
				used[r.ClassifiedByRuleID.Int64] = true
			}
		}
		for _, r := range list {
			if r.DebtID.Int64 == id || (r.DebtByReference && used[r.ID]) {
				out = append(out, r.ID)
			}
		}
		return nil
	})
	return out, err
}
