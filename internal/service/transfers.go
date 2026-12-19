package service

import (
	"cmp"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"moneta/internal/rules"
	"moneta/internal/store"
	"moneta/internal/store/db"
	"moneta/internal/transfers"

	"golang.org/x/text/unicode/norm"
)

// Transfers are money that moved between own accounts (spec §7.2–§7.4), savings, and counted
// cash (spec §7.12). Changes of what payments are go through finish, so they can be undone like
// the changes of rules.
type Transfers struct {
	store *store.Store
	now   func() time.Time
}

func NewTransfers(s *store.Store) *Transfers { return &Transfers{store: s, now: time.Now} }

func (s *Transfers) stamp() string { return s.now().UTC().Format(classifiedFormat) }

// Sides returns the payments in other accounts that can be the other side of a payment, the
// nearest day first (spec §7.2: the sheet "Transfer between own accounts").
func (s *Transfers) Sides(ctx context.Context, user db.User, id int64) ([]Transaction, error) {
	var out []Transaction
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		r, err := rowOf(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		around, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
			HouseholdID: user.HouseholdID, FromDay: shiftDay(r.BookedOn, -transfers.Window-1),
			ToDay: shiftDay(r.BookedOn, transfers.Window+1), MaxRows: -1,
		})
		if err != nil {
			return fmt.Errorf("listing payments: %w", err)
		}
		loans, err := loanAccounts(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		var list []transfers.Row
		for _, x := range around {
			if !slices.Contains(loans, x.AccountID) {
				list = append(list, matchRow(x))
			}
		}
		index := byID(around)
		for _, side := range transfers.Sides(matchRow(r), 0, list, false) {
			out = append(out, Transaction{ListTransactionsBetweenRow: index[side.ID]})
		}
		return nil
	})
	return out, err
}

func loanAccounts(ctx context.Context, q *db.Queries, householdID int64) ([]int64, error) {
	list, err := q.ListAccounts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing accounts: %w", err)
	}
	var out []int64
	for _, a := range list {
		if a.Type == "loan" {
			out = append(out, a.ID)
		}
	}
	return out, nil
}

// Mark makes a payment a transfer to an own account (0: one that is not in Moneta), chosen by
// hand. Other is the payment on the other side when people chose one; else Moneta takes the
// one that is clear, or adds it in an account without statements.
func (s *Transfers) Mark(ctx context.Context, user db.User, id, target, other int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		var err error
		done, err = s.mark(ctx, q, user.HouseholdID, id, target, other)
		return err
	})
	return done, err
}

func (s *Transfers) mark(ctx context.Context, q *db.Queries, householdID, id, target, other int64) (Done, error) {
	r, err := rowOf(ctx, q, householdID, id)
	if err != nil {
		return Done{}, err
	}
	switch {
	case r.Mirror:
		return Done{}, ErrAddedByMoneta
	case r.Counted.Valid:
		return Done{}, ErrCountRow
	case isLeg(r) && r.OtherID != 0 && targetOf(r) != target:
		// Spec §7.3: a transfer with both sides cannot be pointed somewhere else.
		return Done{}, ErrTransferHasSide
	}
	if target != 0 {
		a, err := q.GetAccount(ctx, db.GetAccountParams{ID: target, HouseholdID: householdID})
		if err != nil {
			return Done{}, notFound(err)
		}
		if a.ID == r.AccountID || a.Type == "loan" {
			return Done{}, ErrInvalidInput
		}
	}
	at := s.stamp()
	next := manual(at)
	next.Transfer = sql.NullInt64{Int64: target, Valid: true}
	changes := []rowChange{{ID: id, Before: stateOf(r), After: next}}
	if other != 0 {
		p, err := rowOf(ctx, q, householdID, other)
		if err != nil {
			return Done{}, err
		}
		around, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
			HouseholdID: householdID, FromDay: shiftDay(r.BookedOn, -transfers.Window-1),
			ToDay: shiftDay(r.BookedOn, transfers.Window+1), MaxRows: -1,
		})
		if err != nil {
			return Done{}, fmt.Errorf("listing payments: %w", err)
		}
		list := make([]transfers.Row, len(around))
		for i, x := range around {
			list[i] = matchRow(x)
		}
		if target == 0 || !slices.ContainsFunc(transfers.Sides(matchRow(r), target, list, false), func(x transfers.Row) bool { return x.ID == other }) {
			return Done{}, ErrInvalidInput
		}
		changes[0].After.Other = other
		side := manual(at)
		side.Transfer, side.Other = sql.NullInt64{Int64: r.AccountID, Valid: true}, id
		changes = append(changes, rowChange{ID: other, Before: stateOf(p), After: side})
		if err := learnName(ctx, q, householdID, r.AccountID, p.Counterparty); err != nil {
			return Done{}, err
		}
	}
	if err := learnName(ctx, q, householdID, target, r.Counterparty); err != nil {
		return Done{}, err
	}
	var done Done
	done.Changed, done.Undo, err = finish(ctx, q, householdID, undoData{Rows: changes})
	return done, err
}

// learnName remembers that a text in a statement stands for an own account (spec §4.3).
func learnName(ctx context.Context, q *db.Queries, householdID, account int64, text string) error {
	text = norm.NFC.String(strings.Join(strings.Fields(text), " "))
	name := rules.Fold(text)
	if account == 0 || name == "" || len([]rune(text)) > maxWho {
		return nil
	}
	if err := q.LearnAccountName(ctx, db.LearnAccountNameParams{HouseholdID: householdID, AccountID: account, Name: name, Shown: text}); err != nil {
		return fmt.Errorf("learning the name of an account: %w", err)
	}
	return nil
}

// Unmark says that a payment is no transfer. Both sides are payments like any other again: the
// rules may sort them, but no rule and no matching makes them transfers again (spec §7.2).
func (s *Transfers) Unmark(ctx context.Context, user db.User, id int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		r, err := rowOf(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		if r.Mirror {
			return ErrAddedByMoneta
		}
		if !isLeg(r) {
			return ErrNotFound
		}
		list, err := listRules(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		at := s.stamp()
		// Each side goes back to the rules, as one that people said is no transfer.
		free := func(x db.ListTransactionsBetweenRow) rowChange {
			now := stateOf(x)
			next := state{NotTransfer: true}
			if !x.Counted.Valid {
				asked := x
				asked.NotTransfer = true
				next = byRule(decide(list, asked), asked, at, next)
			}
			return rowChange{ID: x.ID, Before: now, After: next}
		}
		changes := []rowChange{free(r)}
		if r.OtherID != 0 {
			p, err := rowOf(ctx, q, user.HouseholdID, r.OtherID)
			if err != nil {
				return err
			}
			changes = append(changes, free(p))
		}
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Rows: changes})
		return err
	})
	return done, err
}

// Answer answers "Is it a transfer?" about a payment: other is the payment on its other side, or
// 0 for "no", which is remembered.
func (s *Transfers) Answer(ctx context.Context, user db.User, id, other int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		if other != 0 {
			p, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: other, HouseholdID: user.HouseholdID})
			if err != nil {
				return notFound(err)
			}
			done, err = s.mark(ctx, q, user.HouseholdID, id, p.AccountID, other)
			return err
		}
		return s.notTransfer(ctx, q, user.HouseholdID, id, &done)
	})
	return done, err
}

// notTransfer remembers that a payment is no transfer, without changing what it is.
func (s *Transfers) notTransfer(ctx context.Context, q *db.Queries, householdID, id int64, done *Done) error {
	r, err := rowOf(ctx, q, householdID, id)
	if err != nil {
		return err
	}
	if r.Mirror || isLeg(r) {
		return ErrInvalidInput
	}
	now := stateOf(r)
	next := now
	next.NotTransfer = true
	done.Changed, done.Undo, err = finish(ctx, q, householdID, undoData{Rows: []rowChange{{ID: id, Before: now, After: next}}})
	return err
}

// Withdrawal says whose wallet cash that was taken out went to (spec §7.2); 0: nobody follows
// it, and it keeps its category.
func (s *Transfers) Withdrawal(ctx context.Context, user db.User, id, wallet int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		if wallet == 0 {
			return s.notTransfer(ctx, q, user.HouseholdID, id, &done)
		}
		a, err := q.GetAccount(ctx, db.GetAccountParams{ID: wallet, HouseholdID: user.HouseholdID})
		if err != nil {
			return notFound(err)
		}
		if a.Type != "cash" {
			return ErrNotCash
		}
		done, err = s.mark(ctx, q, user.HouseholdID, id, wallet, 0)
		return err
	})
	return done, err
}

// ---- Savings ----

// Move is a transfer that touches a savings account, or two that are one move through another
// account (Through). From and To are 0 for an account that is not in Moneta.
type Move struct {
	ID      int64
	Date    string
	Amount  int64 // positive
	From    int64
	To      int64
	Through int64
	Counted bool
	Parts   []int64 // the transfers of a move through another account: the one out, then the one in
}

// ChainHint is money that left savings and soon came to other savings: maybe one move.
type ChainHint struct {
	Out, In Move
}

// SavingsYear is what the page of savings shows (spec §6.8).
type SavingsYear struct {
	Year   int
	Years  []int
	Moves  []Move // the newest first
	Income [12]int64
	Hints  []ChainHint
}

// Savings returns a year of savings (0: the newest year that has moves, or this one).
func (s *Transfers) Savings(ctx context.Context, user db.User, year int) (SavingsYear, error) {
	var out SavingsYear
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		moves, err := allMoves(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		seen := map[int]bool{}
		for _, m := range moves {
			if y, err := strconv.Atoi(m.move.Date[:4]); err == nil {
				seen[y] = true
			}
		}
		for y := range seen {
			out.Years = append(out.Years, y)
		}
		slices.Sort(out.Years)
		out.Year = year
		if out.Year == 0 {
			out.Year = s.now().Year()
			if len(out.Years) > 0 {
				out.Year = out.Years[len(out.Years)-1]
			}
		}
		prefix := strconv.Itoa(out.Year) + "-"
		var outs, ins []transfers.Move
		byTransfer := map[int64]Move{}
		for _, m := range moves {
			if !strings.HasPrefix(m.move.Date, prefix) {
				continue
			}
			out.Moves = append(out.Moves, m.move)
			if m.move.Through != 0 || !m.move.Counted {
				continue
			}
			tm := transfers.Move{ID: m.move.ID, Day: m.move.Date, Amount: m.move.Amount}
			switch m.kind {
			case transfers.KindOut:
				outs, byTransfer[m.move.ID] = append(outs, tm), m.move
			case transfers.KindIn:
				ins, byTransfer[m.move.ID] = append(ins, tm), m.move
			}
		}
		slices.SortFunc(out.Moves, func(a, b Move) int { return cmp.Or(strings.Compare(b.Date, a.Date), cmp.Compare(b.ID, a.ID)) })
		answers, err := q.ListChainAnswers(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing answers: %w", err)
		}
		answered := func(o, i int64) bool {
			return slices.ContainsFunc(answers, func(a db.ListChainAnswersRow) bool { return a.OutTransferID == o && a.InTransferID == i })
		}
		for _, c := range transfers.Chains(outs, ins, answered) {
			out.Hints = append(out.Hints, ChainHint{Out: byTransfer[c[0]], In: byTransfer[c[1]]})
		}
		all, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
			HouseholdID: user.HouseholdID, FromDay: prefix + "01-01", ToDay: prefix + "12-31", MaxRows: -1,
		})
		if err != nil {
			return fmt.Errorf("listing payments: %w", err)
		}
		categories, err := q.ListCategories(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing categories: %w", err)
		}
		for month := range 12 {
			key := fmt.Sprintf("%s%02d", prefix, month+1)
			of := slices.DeleteFunc(slices.Clone(all), func(r db.ListTransactionsBetweenRow) bool { return !strings.HasPrefix(r.BookedOn, key) })
			out.Income[month] = Summarize(of, categories).Income
		}
		return nil
	})
	return out, err
}

type kindedMove struct {
	move Move
	kind string
}

// allMoves returns every transfer that touches a savings account, two of one reallocation
// group as one move.
func allMoves(ctx context.Context, q *db.Queries, householdID int64) ([]kindedMove, error) {
	accounts, err := q.ListAccounts(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing accounts: %w", err)
	}
	groupOf := func(id sql.NullInt64) string {
		if i := slices.IndexFunc(accounts, func(a db.Account) bool { return a.ID == id.Int64 }); id.Valid && i >= 0 {
			return transfers.GroupOf(accounts[i].Type)
		}
		return ""
	}
	list, err := q.ListTransfers(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing transfers: %w", err)
	}
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return nil, err
	}
	first := map[int64]db.ListTransactionsBetweenRow{} // the earliest side of each transfer
	for _, r := range all {
		if !isLeg(r) {
			continue
		}
		if f, ok := first[r.TransferID.Int64]; !ok || r.BookedOn < f.BookedOn {
			first[r.TransferID.Int64] = r
		}
	}
	single := map[int64]kindedMove{}
	groups := map[int64][]kindedMove{}
	for _, t := range list {
		leg, ok := first[t.ID]
		if !ok {
			continue
		}
		from, to := groupOf(t.FromAccountID), groupOf(t.ToAccountID)
		if from != transfers.GroupSavings && to != transfers.GroupSavings && !t.ReallocationGroup.Valid {
			continue
		}
		m := kindedMove{
			move: Move{ID: t.ID, Date: leg.BookedOn, Amount: abs(leg.Amount), From: t.FromAccountID.Int64, To: t.ToAccountID.Int64, Counted: t.Counted},
			kind: transfers.KindOf(from, to),
		}
		if t.ReallocationGroup.Valid {
			groups[t.ReallocationGroup.Int64] = append(groups[t.ReallocationGroup.Int64], m)
		} else {
			single[t.ID] = m
		}
	}
	var out []kindedMove
	for _, m := range single {
		out = append(out, m)
	}
	for _, g := range groups {
		if len(g) != 2 {
			out = append(out, g...)
			continue
		}
		slices.SortFunc(g, func(a, b kindedMove) int {
			return cmp.Or(strings.Compare(a.move.Date, b.move.Date), cmp.Compare(a.move.ID, b.move.ID))
		})
		o, i := g[0].move, g[1].move
		out = append(out, kindedMove{
			move: Move{
				ID: i.ID, Date: i.Date, Amount: i.Amount, From: o.From, To: i.To, Through: o.To,
				Counted: o.Counted && i.Counted, Parts: []int64{o.ID, i.ID},
			},
			kind: transfers.KindBetween,
		})
	}
	return out, nil
}

func abs(n int64) int64 {
	if n < 0 {
		return -n
	}
	return n
}

// AnswerChain says whether two transfers are one move of savings through another account
// (spec §7.4). "No" is remembered.
func (s *Transfers) AnswerChain(ctx context.Context, user db.User, out, in int64, one bool) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := q.ListTransfers(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing transfers: %w", err)
		}
		for _, id := range []int64{out, in} {
			if !slices.ContainsFunc(list, func(t db.Transfer) bool { return t.ID == id }) {
				return ErrNotFound
			}
		}
		if out == in {
			return ErrInvalidInput
		}
		if !one {
			if err := q.AnswerChain(ctx, db.AnswerChainParams{HouseholdID: user.HouseholdID, OutTransferID: out, InTransferID: in}); err != nil {
				return fmt.Errorf("remembering an answer: %w", err)
			}
			return nil
		}
		if err := q.ForgetChainAnswer(ctx, db.ForgetChainAnswerParams{HouseholdID: user.HouseholdID, OutTransferID: out, InTransferID: in}); err != nil {
			return fmt.Errorf("forgetting an answer: %w", err)
		}
		for _, id := range []int64{out, in} {
			if _, err := q.SetTransferGroup(ctx, db.SetTransferGroupParams{
				ReallocationGroup: sql.NullInt64{Int64: out, Valid: true}, ID: id, HouseholdID: user.HouseholdID,
			}); err != nil {
				return fmt.Errorf("joining a move: %w", err)
			}
		}
		return nil
	})
}

// ForgetChain takes back an answer "two moves", so the hint comes again.
func (s *Transfers) ForgetChain(ctx context.Context, user db.User, out, in int64) error {
	if err := s.store.ForgetChainAnswer(ctx, db.ForgetChainAnswerParams{HouseholdID: user.HouseholdID, OutTransferID: out, InTransferID: in}); err != nil {
		return fmt.Errorf("forgetting an answer: %w", err)
	}
	return nil
}

// Split makes one move through another account two transfers again.
func (s *Transfers) Split(ctx context.Context, user db.User, id int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := q.ListTransfers(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing transfers: %w", err)
		}
		i := slices.IndexFunc(list, func(t db.Transfer) bool { return t.ID == id })
		if i < 0 || !list[i].ReallocationGroup.Valid {
			return ErrNotFound
		}
		for _, t := range list {
			if t.ReallocationGroup == list[i].ReallocationGroup {
				if _, err := q.SetTransferGroup(ctx, db.SetTransferGroupParams{ID: t.ID, HouseholdID: user.HouseholdID}); err != nil {
					return fmt.Errorf("parting a move: %w", err)
				}
			}
		}
		return nil
	})
}

// SetCounted puts a transfer, or a whole move, into the sums of savings or takes it out.
func (s *Transfers) SetCounted(ctx context.Context, user db.User, id int64, counted bool) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := q.ListTransfers(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing transfers: %w", err)
		}
		i := slices.IndexFunc(list, func(t db.Transfer) bool { return t.ID == id })
		if i < 0 {
			return ErrNotFound
		}
		for _, t := range list {
			if t.ID == id || (list[i].ReallocationGroup.Valid && t.ReallocationGroup == list[i].ReallocationGroup) {
				if _, err := q.SetTransferCounted(ctx, db.SetTransferCountedParams{Counted: counted, ID: t.ID, HouseholdID: user.HouseholdID}); err != nil {
					return fmt.Errorf("counting a transfer: %w", err)
				}
			}
		}
		return nil
	})
}

// ForgetName forgets a name Moneta learned for an account from a transfer.
func (s *Transfers) ForgetName(ctx context.Context, user db.User, account, id int64) error {
	n, err := s.store.ForgetAccountName(ctx, db.ForgetAccountNameParams{ID: id, AccountID: account, HouseholdID: user.HouseholdID})
	if err != nil {
		return fmt.Errorf("forgetting a name: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// ---- Counted cash ----

// CashCount is what people counted in a wallet at the end of a day. Category is what the
// difference was, when they said so (0: what Moneta takes by itself).
type CashCount struct {
	Account  int64
	Date     string
	Amount   int64
	Category int64
}

// Count saves what people counted (spec §7.12); a second count on the same day takes the place
// of the first. It returns the count, and the one it replaced, for the undo.
func (s *Transfers) Count(ctx context.Context, user db.User, in CashCount) (id int64, replaced *CashCount, err error) {
	day, err := time.Parse(time.DateOnly, in.Date)
	if err != nil {
		return 0, nil, ErrDateInvalid
	}
	if day.Format(time.DateOnly) > s.now().Format(time.DateOnly) {
		return 0, nil, ErrDateInFuture
	}
	if in.Amount < 0 {
		return 0, nil, ErrInvalidInput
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
		category := sql.NullInt64{Int64: in.Category, Valid: in.Category != 0}
		if category.Valid {
			if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: in.Category, HouseholdID: user.HouseholdID}); err != nil {
				return notFound(err)
			}
		}
		counts, err := q.ListCashCounts(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing counts: %w", err)
		}
		if i := slices.IndexFunc(counts, func(c db.CashCount) bool { return c.AccountID == in.Account && c.Day == in.Date }); i >= 0 {
			c := counts[i]
			replaced = &CashCount{Account: c.AccountID, Date: c.Day, Amount: c.Amount, Category: c.CategoryID.Int64}
		}
		saved, err := q.SaveCashCount(ctx, db.SaveCashCountParams{
			HouseholdID: user.HouseholdID, AccountID: in.Account, Day: in.Date, Amount: in.Amount, CategoryID: category,
		})
		if err != nil {
			return fmt.Errorf("saving a count: %w", err)
		}
		id = saved.ID
		return settle(ctx, q, user.HouseholdID)
	})
	return id, replaced, err
}

// DeleteCount deletes a count with the row it made.
func (s *Transfers) DeleteCount(ctx context.Context, user db.User, id int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		c, err := q.GetCashCount(ctx, db.GetCashCountParams{ID: id, HouseholdID: user.HouseholdID})
		if errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("getting a count: %w", err)
		}
		if _, err := q.DeleteCashCount(ctx, db.DeleteCashCountParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("deleting a count: %w", err)
		}
		if c.TransactionID.Valid {
			if err := q.DeleteTransaction(ctx, db.DeleteTransactionParams{ID: c.TransactionID.Int64, HouseholdID: user.HouseholdID}); err != nil {
				return fmt.Errorf("deleting the row of a count: %w", err)
			}
		}
		return settle(ctx, q, user.HouseholdID)
	})
}
