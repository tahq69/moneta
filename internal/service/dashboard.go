package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"time"

	"moneta/internal/debts"
	"moneta/internal/forecast"
	"moneta/internal/recurring"
	"moneta/internal/store"
	"moneta/internal/store/db"
	"moneta/internal/transfers"
)

// Dashboard answers "how much is free until payday" and "what needs my attention" (spec §6.2, §6.12,
// §7.7). It adds nothing of its own to the database but the choice of accounts that count; everything
// else comes from the other services.
type Dashboard struct {
	store        *store.Store
	now          func() time.Time
	transactions *Transactions
	debts        *Debts
	series       *Series
	transfers    *Transfers
	rules        *Rules
	backups      *Backups
}

func NewDashboard(s *store.Store, t *Transactions, d *Debts, series *Series, tr *Transfers, r *Rules, b *Backups) *Dashboard {
	return &Dashboard{store: s, now: time.Now, transactions: t, debts: d, series: series, transfers: tr, rules: r, backups: b}
}

// What needs people. A kind is only in the list when there is something; the pages order them.
const (
	AttentionLate      = "late"
	AttentionBalance   = "balance"
	AttentionOld       = "old"
	AttentionUnsorted  = "unsorted"
	AttentionTransfers = "transfers"
	AttentionCash      = "cash"
	AttentionLoan      = "loan"
	AttentionPrice     = "price"
	AttentionStopped   = "stopped"
	AttentionSavings   = "savings"
	AttentionRecurring = "recurring"
	AttentionRules     = "rules"
	AttentionBackup    = "backup"
	AttentionBankEnds  = "bank_ends"
	AttentionBankFails = "bank_failed"
)

// OldAfter is how many days without a new payment make the numbers on the page old.
const OldAfter = 14

// Attention is one thing that needs people. Which fields count depends on Kind.
type Attention struct {
	Kind       string
	Count      int
	Name       string // late: the recurring payment or debt
	Date       string // late: the day it was due; old: the day of the newest payment
	Series     int64  // late
	Debt       int64  // late
	Account    int64  // balance
	Difference int64  // balance: the bank's balance less Moneta's
	Reference  string // loan
	Lender     string // loan
	Problem    string // backup: "folder" or "late"
}

// DashboardView is what the dashboard needs that no other page has.
type DashboardView struct {
	Today     string
	Forecast  *forecast.Forecast // nil: no recurring payments, so nobody knows what comes
	Attention []Attention
}

// Overview returns what is free until payday and what needs attention.
func (s *Dashboard) Overview(ctx context.Context, user db.User) (DashboardView, error) {
	today := s.now().Format(time.DateOnly)
	out := DashboardView{Today: today}
	err := s.store.Tx(ctx, func(q *db.Queries) (err error) {
		out.Forecast, err = buildForecast(ctx, q, user.HouseholdID, today)
		return err
	})
	if err != nil {
		return out, err
	}
	if out.Attention, err = s.attention(ctx, user, today); err != nil {
		return out, err
	}
	return out, nil
}

// buildForecast finds the expected payments and the money of the accounts of every day.
func buildForecast(ctx context.Context, q *db.Queries, householdID int64, today string) (*forecast.Forecast, error) {
	b, err := loadSeriesBook(ctx, q, householdID)
	if err != nil {
		return nil, err
	}
	if len(b.rows) == 0 {
		return nil, nil
	}
	rows, err := q.ListAccounts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing accounts: %w", err)
	}
	withBalance, err := withDetails(ctx, q, householdID, rows...)
	if err != nil {
		return nil, err
	}
	var accounts []forecast.Account
	for _, a := range withBalance {
		if !a.Archived && transfers.GroupOf(a.Type) == transfers.GroupEveryday {
			accounts = append(accounts, forecast.Account{ID: a.ID, Balance: a.Balance, Counted: a.InForecast})
		}
	}
	list, err := q.ListDebts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing debts: %w", err)
	}
	asOf := map[int64]string{}
	for _, d := range list {
		asOf[d.ID] = d.AsOf
	}
	// The newest payment of each tells where its money goes.
	lastOf := func(due DueView) (db.ListTransactionsBetweenRow, bool) {
		i := slices.IndexFunc(b.all, func(r db.ListTransactionsBetweenRow) bool {
			if due.Debt != 0 {
				return r.DebtID.Int64 == due.Debt
			}
			return r.SeriesID.Int64 == due.Series
		})
		if i < 0 {
			return db.ListTransactionsBetweenRow{}, false
		}
		return b.all[i], true
	}

	var events []forecast.Event
	// A month back for what is late, and enough months ahead for the longest look.
	for by := -1; by <= forecast.MaxDays/28+1; by++ {
		month := debts.AddMonths(today[:7], by)
		var dues []DueView
		for _, r := range b.rows {
			dues = append(dues, b.duesOf(b.view(r, today), month, today)...)
		}
		more, err := debtDues(ctx, q, householdID, b.all, month, today)
		if err != nil {
			return nil, err
		}
		dues = append(dues, more...)
		for _, due := range dues {
			if due.State != recurring.StateDue && due.State != recurring.StateLate {
				continue
			}
			if due.Debt != 0 && (by < 0 || due.Date <= asOf[due.Debt]) {
				continue // the schedule of a debt only goes on from its balance
			}
			e := forecast.Event{
				Key: due.Key, Series: due.Series, Debt: due.Debt, Name: due.Name, Kind: due.Kind, Category: due.Category,
				Account: due.Account, Date: due.Date, Amount: due.Amount, About: due.About, Payday: due.Payday,
			}
			if last, ok := lastOf(due); ok {
				if e.Account == 0 {
					e.Account = last.AccountID
				}
				if e.Kind == forecast.KindMove {
					e.To = targetOf(last)
				}
			}
			if e.Account == 0 && len(accounts) > 0 {
				e.Account = accounts[0].ID
			}
			events = append(events, e)
		}
	}
	f := forecast.Build(today, accounts, events)
	return &f, nil
}

// attention lists what needs people, one query for each kind. The pages order them.
func (s *Dashboard) attention(ctx context.Context, user db.User, today string) ([]Attention, error) {
	var out []Attention
	add := func(kind string, count int) {
		if count > 0 {
			out = append(out, Attention{Kind: kind, Count: count})
		}
	}

	series, err := s.series.Overview(ctx, user, "")
	if err != nil {
		return nil, err
	}
	for _, v := range series.Series {
		if v.Look.Missing != "" && v.EndedOn.String == "" {
			out = append(out, Attention{Kind: AttentionLate, Name: v.Name, Date: v.Look.Missing, Series: v.ID})
		}
	}
	changes := map[string]int{}
	for _, v := range series.Series {
		if v.Look.Change != nil {
			changes[v.Look.Change.Kind]++
		}
	}
	add(AttentionPrice, changes[recurring.ChangePrice])
	add(AttentionStopped, changes[recurring.ChangeStopped])
	add(AttentionRecurring, len(series.Suggestions))

	owed, err := s.debts.Overview(ctx, user)
	if err != nil {
		return nil, err
	}
	for _, d := range owed.Debts {
		if d.Missing != "" && d.Missing < today && !d.ClosedOn.Valid {
			out = append(out, Attention{Kind: AttentionLate, Name: d.Name, Date: d.Missing, Debt: d.ID})
		}
	}
	for _, u := range owed.Unknown {
		out = append(out, Attention{Kind: AttentionLoan, Reference: u.Reference, Lender: u.Lender})
	}

	page, err := s.transactions.List(ctx, user, Filters{Month: "all"})
	if err != nil {
		return nil, err
	}
	add(AttentionUnsorted, int(page.Summary.Unsorted))
	add(AttentionTransfers, len(page.Checks))
	add(AttentionCash, len(page.Withdrawals))
	if len(page.Transactions) > 0 {
		if newest := page.Transactions[0].BookedOn; recurring.Days(newest, today) > OldAfter {
			out = append(out, Attention{Kind: AttentionOld, Date: newest})
		}
	}

	year, err := s.transfers.Savings(ctx, user, 0)
	if err != nil {
		return nil, err
	}
	add(AttentionSavings, len(year.Hints))

	suggestions, err := s.rules.Suggestions(ctx, user)
	if err != nil {
		return nil, err
	}
	add(AttentionRules, len(suggestions))

	problem, err := s.backups.Trouble()
	if err != nil {
		return nil, err
	}
	if problem != "" {
		out = append(out, Attention{Kind: AttentionBackup, Problem: problem})
	}

	banks, err := bankAttention(ctx, s.store, user.HouseholdID, s.now())
	if err != nil {
		return nil, err
	}
	out = append(out, banks...)

	err = s.store.Tx(ctx, func(q *db.Queries) error {
		batches, err := q.ListImportBatches(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing imports: %w", err)
		}
		// Only the newest import of an account says anything about its balance.
		seen := map[int64]bool{}
		for _, batch := range batches {
			if seen[batch.AccountID] {
				continue
			}
			seen[batch.AccountID] = true
			if batch.StatementBalance.Valid && batch.MonetaBalance.Valid && batch.StatementBalance.Int64 != batch.MonetaBalance.Int64 {
				out = append(out, Attention{
					Kind: AttentionBalance, Account: batch.AccountID,
					Difference: batch.StatementBalance.Int64 - batch.MonetaBalance.Int64,
				})
			}
		}
		return nil
	})
	return out, err
}

// SetInForecast says whether the money of an account counts as there to spend.
func (s *Dashboard) SetInForecast(ctx context.Context, user db.User, id int64, counted bool) error {
	n, err := s.store.SetAccountInForecast(ctx, db.SetAccountInForecastParams{InForecast: counted, ID: id, HouseholdID: user.HouseholdID})
	if errors.Is(err, sql.ErrNoRows) || (err == nil && n == 0) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("choosing the accounts that count: %w", err)
	}
	return nil
}
