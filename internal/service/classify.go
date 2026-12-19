package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"time"

	"moneta/internal/store/db"
	"moneta/internal/transfers"
)

// What a payment is (spec §5.1) is exactly one of: nothing, a category, a side of a transfer, or a
// payment of a debt. Every change of it goes through apply, so transfers, the mirrors Moneta adds
// and the rows of cash counts always follow the payments.

const sourceMatch = "auto_match"

// state is what a payment is and who chose it, as it is kept. A side of a transfer has the
// account on the other side (0: one that is not in Moneta) and the payment there (0: none yet). A
// payment of a debt has the cents of it that are interest. The names of the JSON fields never
// change: undos keep them.
type state struct {
	Category    sql.NullInt64  `json:"category"`
	Transfer    sql.NullInt64  `json:"transfer"`
	Other       int64          `json:"other,omitempty"`
	Debt        int64          `json:"debt,omitempty"`
	Interest    int64          `json:"interest,omitempty"`
	NotTransfer bool           `json:"notTransfer,omitempty"`
	Source      sql.NullString `json:"source"`
	Locked      bool           `json:"locked"`
	Rule        sql.NullInt64  `json:"rule"`
	At          sql.NullString `json:"at"`
}

func stateOf(r db.ListTransactionsBetweenRow) state {
	s := state{
		Category: r.CategoryID, Source: r.Source, Locked: r.Locked, Rule: r.ClassifiedByRuleID, At: r.ClassifiedAt,
		NotTransfer: r.NotTransfer,
	}
	switch {
	case isLeg(r):
		s.Category = sql.NullInt64{}
		s.Transfer = sql.NullInt64{Int64: targetOf(r), Valid: true}
		s.Other = r.OtherID
	case r.DebtID.Valid && !r.Mirror:
		s.Category = sql.NullInt64{}
		s.Debt, s.Interest = r.DebtID.Int64, r.DebtInterest
	}
	return s
}

func (a state) same(b state) bool {
	return a.Category == b.Category && a.Transfer == b.Transfer && a.Other == b.Other && a.Debt == b.Debt &&
		a.Interest == b.Interest && a.NotTransfer == b.NotTransfer && a.Source == b.Source && a.Locked == b.Locked &&
		a.Rule == b.Rule
}

// gives tells whether two states give a payment something else: another category, transfer or debt.
func (a state) gives(b state) bool {
	return a.Category != b.Category || a.Transfer != b.Transfer || a.Debt != b.Debt
}

// isLeg tells whether a payment is a real side of a transfer, not one Moneta added.
func isLeg(r db.ListTransactionsBetweenRow) bool { return r.TransferID.Valid && !r.Mirror }

// targetOf is the account on the other side of a transfer; 0: one that is not in Moneta.
func targetOf(r db.ListTransactionsBetweenRow) int64 {
	if r.Amount < 0 {
		return r.TransferTo.Int64
	}
	return r.TransferFrom.Int64
}

// fixed payments are left alone by rules: chosen by hand, added by Moneta, or joined by Moneta
// with their other side.
func fixed(r db.ListTransactionsBetweenRow) bool {
	return r.Locked || r.Mirror || (isLeg(r) && r.Source.String == sourceMatch)
}

func manual(at string) state {
	return state{Source: sql.NullString{String: sourceManual, Valid: true}, Locked: true, At: sql.NullString{String: at, Valid: true}}
}

// rowChange is a payment whose state changes. Undo puts Before back, only while it still is
// After: what people chose since then stays.
type rowChange struct {
	ID     int64 `json:"id"`
	Before state `json:"before"`
	After  state `json:"after"`
}

func byID(list []db.ListTransactionsBetweenRow) map[int64]db.ListTransactionsBetweenRow {
	out := make(map[int64]db.ListTransactionsBetweenRow, len(list))
	for _, r := range list {
		out[r.ID] = r
	}
	return out
}

// ---- Partners ----

// complete makes changes whole: a transfer that stays to the same account keeps its other side,
// one to an account with statements gets the side that is clear, and the payments on the other
// sides follow. A payment that loses its other side waits for another, unless Moneta had joined
// it: then it is a payment like any other again.
func complete(changes []rowChange, all []db.ListTransactionsBetweenRow, imported []int64, at string) []rowChange {
	rows := byID(all)
	for i, c := range changes {
		if c.After.Transfer.Valid && c.After.Other == 0 && c.Before.Transfer == c.After.Transfer {
			changes[i].After.Other = c.Before.Other
		}
	}
	changes = pairUp(changes, all, imported)

	in := map[int64]bool{}
	for _, c := range changes {
		in[c.ID] = true
	}
	add := func(id int64, next func(state) state) {
		r, ok := rows[id]
		if !ok || in[id] || r.Mirror {
			return
		}
		now := stateOf(r)
		if n := next(now); !n.same(now) {
			changes = append(changes, rowChange{ID: id, Before: now, After: n})
			in[id] = true
		}
	}
	alone := func(s state) state {
		if s.Source.String == sourceMatch {
			return state{NotTransfer: s.NotTransfer}
		}
		s.Other = 0
		return s
	}
	for i := 0; i < len(changes); i++ {
		c := changes[i]
		if c.Before.Other != 0 && c.Before.Other != c.After.Other {
			add(c.Before.Other, alone)
		}
		if c.After.Other == 0 {
			continue
		}
		account := rows[c.ID].AccountID
		self := c.ID
		add(c.After.Other, func(s state) state {
			if !s.Transfer.Valid || s.Transfer.Int64 != account {
				s = state{Source: sql.NullString{String: sourceMatch, Valid: true}, At: sql.NullString{String: at, Valid: true}}
			}
			s.Category, s.Transfer, s.Other, s.NotTransfer = sql.NullInt64{}, sql.NullInt64{Int64: account, Valid: true}, self, false
			return s
		})
	}
	return changes
}

// pairUp gives payments that become transfers to an account with statements the side there that
// is clear. Payments that changes decide about are no sides.
func pairUp(changes []rowChange, all []db.ListTransactionsBetweenRow, imported []int64) []rowChange {
	planned := map[int64]bool{}
	for _, c := range changes {
		planned[c.ID] = true
	}
	var rows []transfers.Row
	for _, r := range all {
		if !planned[r.ID] {
			rows = append(rows, matchRow(r))
		}
	}
	index := byID(all)
	used := map[int64]bool{}
	for i, c := range changes {
		a := c.After
		if !a.Transfer.Valid || a.Other != 0 || a.Transfer.Int64 == 0 || !slices.Contains(imported, a.Transfer.Int64) {
			continue
		}
		r, ok := index[c.ID]
		if !ok {
			continue
		}
		leg := matchRow(r)
		sides := slices.DeleteFunc(transfers.Sides(leg, a.Transfer.Int64, rows, true), func(s transfers.Row) bool { return used[s.ID] })
		if side, ok := transfers.Pick(leg, sides); ok {
			changes[i].After.Other = side.ID
			used[side.ID] = true
		}
	}
	return changes
}

// matchRow is a payment as the matcher sees it. The day is when it was paid, if the bank says so.
func matchRow(r db.ListTransactionsBetweenRow) transfers.Row {
	day := r.BookedOn
	if r.OccurredAt.Valid && len(r.OccurredAt.String) >= len(time.DateOnly) {
		day = r.OccurredAt.String[:len(time.DateOnly)]
	}
	row := transfers.Row{
		ID: r.ID, Account: r.AccountID, Day: day, Amount: r.Amount, Who: r.Counterparty, What: r.Description,
		Category: r.CategoryID.Valid || r.DebtID.Valid, Locked: r.Locked, NotTransfer: r.NotTransfer, Mirror: r.Mirror,
	}
	if isLeg(r) {
		row.Transfer, row.Target, row.Partner = true, targetOf(r), r.OtherID
	}
	return row
}

// ---- Writing ----

// apply writes what payments are now. A side of a transfer joins the transfer of the payment on
// its other side, or gets a new one. Then mirrors and the rows of cash counts follow (settle).
func apply(ctx context.Context, q *db.Queries, householdID int64, changes []rowChange) error {
	kept := map[int64]bool{}
	for _, c := range changes {
		cur, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: c.ID, HouseholdID: householdID})
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return fmt.Errorf("getting a payment: %w", err)
		}
		var transfer sql.NullInt64
		if cur.TransferID.Valid && !cur.Mirror && c.After.Transfer.Valid &&
			c.Before.Transfer == c.After.Transfer && c.Before.Other == c.After.Other {
			transfer, kept[c.ID] = cur.TransferID, true
		}
		if err := writeState(ctx, q, householdID, c.ID, c.After, transfer); err != nil {
			return err
		}
	}
	for _, c := range changes {
		if !c.After.Transfer.Valid || kept[c.ID] {
			continue
		}
		t, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: c.ID, HouseholdID: householdID})
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return fmt.Errorf("getting a payment: %w", err)
		}
		transfer, err := transferFor(ctx, q, householdID, t, c.After)
		if err != nil {
			return err
		}
		if err := writeState(ctx, q, householdID, c.ID, c.After, transfer); err != nil {
			return err
		}
	}
	return settle(ctx, q, householdID)
}

func writeState(ctx context.Context, q *db.Queries, householdID, id int64, st state, transfer sql.NullInt64) error {
	category := st.Category
	debt, interest := sql.NullInt64{Int64: st.Debt, Valid: st.Debt != 0}, st.Interest
	if st.Transfer.Valid || debt.Valid {
		category = sql.NullInt64{}
	}
	if st.Transfer.Valid || !debt.Valid {
		debt, interest = sql.NullInt64{}, 0
	}
	err := q.SetTransactionClassification(ctx, db.SetTransactionClassificationParams{
		CategoryID: category, Source: st.Source, Locked: st.Locked, ClassifiedAt: st.At, ClassifiedByRuleID: st.Rule,
		TransferID: transfer, NotTransfer: st.NotTransfer, DebtID: debt, DebtInterest: interest, ID: id, HouseholdID: householdID,
	})
	if err != nil {
		return fmt.Errorf("saving what a payment is: %w", err)
	}
	return nil
}

// transferFor returns the transfer a payment joins: the one of its other side, while that waits
// for it, or a new one.
func transferFor(ctx context.Context, q *db.Queries, householdID int64, t db.Transaction, st state) (sql.NullInt64, error) {
	if st.Other != 0 {
		p, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: st.Other, HouseholdID: householdID})
		switch {
		case errors.Is(err, sql.ErrNoRows):
		case err != nil:
			return sql.NullInt64{}, fmt.Errorf("getting the other side: %w", err)
		case p.TransferID.Valid && !p.Mirror && p.AccountID != t.AccountID && p.Amount == -t.Amount:
			n, err := q.CountTransferSides(ctx, db.CountTransferSidesParams{TransferID: p.TransferID, HouseholdID: householdID})
			if err != nil {
				return sql.NullInt64{}, fmt.Errorf("counting the sides of a transfer: %w", err)
			}
			if n == 1 {
				return p.TransferID, nil
			}
		}
	}
	own := sql.NullInt64{Int64: t.AccountID, Valid: true}
	other := sql.NullInt64{Int64: st.Transfer.Int64, Valid: st.Transfer.Int64 != 0}
	from, to := own, other
	if t.Amount > 0 {
		from, to = other, own
	}
	id, err := q.CreateTransfer(ctx, db.CreateTransferParams{HouseholdID: householdID, FromAccountID: from, ToAccountID: to})
	if err != nil {
		return sql.NullInt64{}, fmt.Errorf("making a transfer: %w", err)
	}
	return sql.NullInt64{Int64: id, Valid: true}, nil
}

// settle puts right what follows from the payments: transfers without sides go, accounts that
// never had a statement get the other sides of their transfers (spec §7.3), and the rows of cash
// counts are worked out again (spec §7.12). It runs in the transaction of every change.
func settle(ctx context.Context, q *db.Queries, householdID int64) error {
	if err := tidy(ctx, q, householdID); err != nil {
		return err
	}
	if err := syncMirrors(ctx, q, householdID); err != nil {
		return err
	}
	if err := settleCounts(ctx, q, householdID); err != nil {
		return err
	}
	return tidy(ctx, q, householdID)
}

func tidy(ctx context.Context, q *db.Queries, householdID int64) error {
	if err := q.DeleteLonelyMirrors(ctx, householdID); err != nil {
		return fmt.Errorf("deleting mirrors: %w", err)
	}
	if err := q.DeleteEmptyTransfers(ctx, householdID); err != nil {
		return fmt.Errorf("deleting transfers: %w", err)
	}
	if err := q.ClearLonelyGroups(ctx, householdID); err != nil {
		return fmt.Errorf("parting moves: %w", err)
	}
	return nil
}

// syncMirrors gives every transfer with one side the other side in its account, when that
// account never had a statement; mirrors that are not needed any more go.
func syncMirrors(ctx context.Context, q *db.Queries, householdID int64) error {
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return err
	}
	imported, err := q.ListImportedAccounts(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing imported accounts: %w", err)
	}
	legs := map[int64][]db.ListTransactionsBetweenRow{}
	for _, r := range all {
		if isLeg(r) {
			legs[r.TransferID.Int64] = append(legs[r.TransferID.Int64], r)
		}
	}
	type mirror struct {
		leg     db.ListTransactionsBetweenRow
		account int64
	}
	want := map[int64]mirror{}
	for transfer, sides := range legs {
		if len(sides) != 1 {
			continue
		}
		leg := sides[0]
		if other := targetOf(leg); other != 0 && !slices.Contains(imported, other) {
			want[transfer] = mirror{leg: leg, account: other}
		}
	}
	have, err := q.ListMirrors(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing mirrors: %w", err)
	}
	for _, m := range have {
		w, ok := want[m.TransferID.Int64]
		if ok && w.account == m.AccountID && m.Amount == -w.leg.Amount && m.BookedOn == w.leg.BookedOn &&
			m.ExternalID.String == mirrorID(w.leg.ID) {
			delete(want, m.TransferID.Int64)
			continue
		}
		if err := q.DeleteTransaction(ctx, db.DeleteTransactionParams{ID: m.ID, HouseholdID: householdID}); err != nil {
			return fmt.Errorf("deleting a mirror: %w", err)
		}
	}
	for transfer, w := range want {
		if err := q.CreateMirror(ctx, db.CreateMirrorParams{
			HouseholdID: householdID, AccountID: w.account, BookedOn: w.leg.BookedOn, OccurredAt: w.leg.OccurredAt,
			Amount: -w.leg.Amount, Counterparty: w.leg.Counterparty, Description: w.leg.Description,
			ExternalID: sql.NullString{String: mirrorID(w.leg.ID), Valid: true},
			TransferID: sql.NullInt64{Int64: transfer, Valid: true},
		}); err != nil {
			return fmt.Errorf("adding a mirror: %w", err)
		}
	}
	return nil
}

func mirrorID(source int64) string { return "mirror:" + strconv.FormatInt(source, 10) }

// settleCounts makes the row of every cash count what was counted less everything else in the
// wallet until the end of that day. At zero the row goes; when its sign turns, it gets what
// Moneta takes by itself for the other case.
func settleCounts(ctx context.Context, q *db.Queries, householdID int64) error {
	counts, err := q.ListCashCounts(ctx, householdID)
	if err != nil || len(counts) == 0 {
		return wrap(err, "listing cash counts")
	}
	accounts, err := q.ListAccounts(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing accounts: %w", err)
	}
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return err
	}
	categories, err := q.ListCategories(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing categories: %w", err)
	}
	opening := map[int64]int64{}
	for _, a := range accounts {
		opening[a.ID] = a.OpeningBalance
	}
	countOf := map[int64]int64{}
	tc := make([]transfers.Count, len(counts))
	for i, c := range counts {
		tc[i] = transfers.Count{ID: c.ID, Account: c.AccountID, Day: c.Day, Amount: c.Amount}
		if c.TransactionID.Valid {
			countOf[c.TransactionID.Int64] = c.ID
		}
	}
	var entries []transfers.Entry
	for _, r := range all {
		entries = append(entries, transfers.Entry{Account: r.AccountID, Day: r.BookedOn, Amount: r.Amount - r.Fee, Count: countOf[r.ID]})
	}
	want := transfers.Settle(opening, tc, entries)
	rows := byID(all)
	at := time.Now().UTC().Format(classifiedFormat)
	for _, c := range counts {
		amount := want[c.ID]
		r, present := rows[c.TransactionID.Int64]
		present = present && c.TransactionID.Valid
		switch {
		case amount == 0:
			if present {
				if err := q.DeleteTransaction(ctx, db.DeleteTransactionParams{ID: r.ID, HouseholdID: householdID}); err != nil {
					return fmt.Errorf("deleting the row of a count: %w", err)
				}
			}
			if c.TransactionID.Valid {
				if err := q.SetCashCountTransaction(ctx, db.SetCashCountTransactionParams{ID: c.ID, HouseholdID: householdID}); err != nil {
					return fmt.Errorf("saving a count: %w", err)
				}
			}
			continue
		case present && (r.Amount < 0) == (amount < 0):
			if r.Amount != amount {
				if err := q.SetTransactionAmount(ctx, db.SetTransactionAmountParams{Amount: amount, ID: r.ID, HouseholdID: householdID}); err != nil {
					return fmt.Errorf("changing the row of a count: %w", err)
				}
			}
			continue
		}
		id := r.ID
		if present {
			if err := q.SetTransactionAmount(ctx, db.SetTransactionAmountParams{Amount: amount, ID: id, HouseholdID: householdID}); err != nil {
				return fmt.Errorf("changing the row of a count: %w", err)
			}
		} else {
			id, err = q.CreateOwnTransaction(ctx, db.CreateOwnTransactionParams{
				HouseholdID: householdID, AccountID: c.AccountID, BookedOn: c.Day, Amount: amount,
			})
			if err != nil {
				return fmt.Errorf("adding the row of a count: %w", err)
			}
			if err := q.SetCashCountTransaction(ctx, db.SetCashCountTransactionParams{
				TransactionID: sql.NullInt64{Int64: id, Valid: true}, ID: c.ID, HouseholdID: householdID,
			}); err != nil {
				return fmt.Errorf("saving a count: %w", err)
			}
		}
		st := countState(c, amount, categories, at)
		var transfer sql.NullInt64
		if st.Transfer.Valid {
			t, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: id, HouseholdID: householdID})
			if err != nil {
				return fmt.Errorf("getting the row of a count: %w", err)
			}
			if transfer, err = transferFor(ctx, q, householdID, t, st); err != nil {
				return err
			}
		}
		if err := writeState(ctx, q, householdID, id, st, transfer); err != nil {
			return err
		}
	}
	return nil
}

// countState is what the row of a count is by itself: what people said when they counted, if it
// fits the sign; else missing money is "Cash, not recorded" and more money came from an own
// account whose statement is not here yet.
func countState(c db.CashCount, amount int64, categories []db.Category, at string) state {
	st := manual(at)
	kind := "spending"
	if amount > 0 {
		kind = "income"
	}
	if i := slices.IndexFunc(categories, func(x db.Category) bool { return x.ID == c.CategoryID.Int64 }); c.CategoryID.Valid && i >= 0 &&
		categories[i].Kind == kind {
		st.Category = c.CategoryID
		return st
	}
	if amount > 0 {
		st.Transfer = sql.NullInt64{Valid: true}
		return st
	}
	if i := slices.IndexFunc(categories, func(x db.Category) bool { return x.SeedKey.String == seedNotRecorded }); i >= 0 {
		st.Category = sql.NullInt64{Int64: categories[i].ID, Valid: true}
	}
	return st
}

// Ready-made categories that Moneta needs to know.
const (
	seedNotRecorded = "cash-not-recorded"
	seedWithdrawals = "cash-withdrawals"
	seedFees        = "bank-fees"
)

func wrap(err error, doing string) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("%s: %w", doing, err)
}
