package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"moneta/internal/packs"
	"moneta/internal/rules"
	"moneta/internal/store"
	"moneta/internal/store/db"

	"golang.org/x/text/unicode/norm"
)

// Rules are the rules of a household (spec §5.4, §6.6, §7.1): they give payments their
// categories. The order of the list decides: the first rule that is on and fits wins. What a
// rule decided is remembered on the payment (classified_by_rule_id); a category chosen by hand is
// locked, and rules never change it.
type Rules struct {
	store *store.Store
	now   func() time.Time
}

func NewRules(s *store.Store) *Rules { return &Rules{store: s, now: time.Now} }

// PreviewRows is how many of the newest payments a preview looks at (spec §5.4, step 3).
const PreviewRows = 1000

const (
	actionCategory = "category"
	sourceRule     = "rule"
	sourceManual   = "manual"
	maxRuleName    = 80
)

// Rule is a rule with how much it does.
type Rule struct {
	db.Rule
	Conditions []rules.Condition
	Payments   int64  // how many payments it sorted
	Last       string // the day of the newest of them
}

// RuleDraft is a rule as people make it. Only categories exist so far.
type RuleDraft struct {
	Name       string
	Conditions []rules.Condition
	Category   int64
}

// clean checks a draft. A preview may come before the category is chosen (`result` false): it
// shows which payments the rule fits.
func (d RuleDraft) clean(result bool) (RuleDraft, error) {
	d.Name = norm.NFC.String(strings.TrimSpace(d.Name))
	if utf8.RuneCountInString(d.Name) > maxRuleName {
		return d, ErrInvalidInput
	}
	d.Conditions = rules.Clean(d.Conditions)
	if rules.Check(d.Conditions) != nil {
		return d, ErrRuleIncomplete
	}
	if result && d.Category == 0 {
		return d, ErrRuleIncomplete
	}
	return d, nil
}

// Extras are what people chose in the preview, beyond the rule itself.
type Extras struct {
	Except []int64 // payments that stay as they are this time
	Manual bool    // also change payments whose category was chosen by hand
	Before []int64 // rules that this one goes before
}

// Groups of a match (spec §5.4, step 3).
const (
	GroupChange = "change" // gets the category
	GroupSame   = "same"   // has it already
	GroupManual = "manual" // has another one, chosen by hand
	GroupOther  = "other"  // a rule that comes first decides
	GroupLost   = "lost"   // the rule sorted it, and does not fit it any more
)

// Match is a payment a rule fits, and what the rule would do with it.
type Match struct {
	Transaction Transaction
	Group       string
	Rule        int64 // the rule that decides now, for GroupOther
}

// Preview is what a rule would do. Nothing is saved.
type Preview struct {
	Checked int // how many payments were looked at
	Matches []Match
}

// Done is what a change did, and how to undo it.
type Done struct {
	Changed int
	Undo    int64
	Rule    int64 // the rule that was saved
}

// state is who chose the category of a payment, as it is kept.
type state struct {
	Category sql.NullInt64  `json:"category"`
	Source   sql.NullString `json:"source"`
	Locked   bool           `json:"locked"`
	Rule     sql.NullInt64  `json:"rule"`
	At       sql.NullString `json:"at"`
}

func stateOf(r db.ListTransactionsBetweenRow) state {
	return state{Category: r.CategoryID, Source: r.Source, Locked: r.Locked, Rule: r.ClassifiedByRuleID, At: r.ClassifiedAt}
}

// byRule is the state a rule gives; without a rule the payment has no category.
func byRule(r *engineRule, at string) state {
	if r == nil {
		return state{}
	}
	return state{
		Category: r.row.CategoryID,
		Source:   sql.NullString{String: sourceRule, Valid: true},
		Rule:     sql.NullInt64{Int64: r.ID, Valid: true},
		At:       sql.NullString{String: at, Valid: true},
	}
}

func (a state) same(b state) bool {
	return a.Category == b.Category && a.Source == b.Source && a.Locked == b.Locked && a.Rule == b.Rule
}

// rowChange is a payment whose category changes. Undo puts Before back, only while it still is
// After: what people chose since then stays.
type rowChange struct {
	ID     int64 `json:"id"`
	Before state `json:"before"`
	After  state `json:"after"`
}

// undoData is what a change was before. Rules are all of them, as they were, when the change
// touched rules (WithRules): none is a list too.
type undoData struct {
	WithRules bool        `json:"withRules,omitempty"`
	Rules     []db.Rule   `json:"rules,omitempty"`
	Rows      []rowChange `json:"rows,omitempty"`
}

// ---- Reading ----

// engineRule is a rule as the engine needs it, with what it gives.
type engineRule struct {
	rules.Rule
	row db.Rule
}

func toEngine(list []db.Rule) ([]engineRule, error) {
	out := make([]engineRule, 0, len(list))
	for _, r := range list {
		var conditions []rules.Condition
		if err := json.Unmarshal([]byte(r.Conditions), &conditions); err != nil {
			return nil, fmt.Errorf("reading the conditions of rule %d: %w", r.ID, err)
		}
		out = append(out, engineRule{Rule: rules.Rule{ID: r.ID, On: r.Enabled, Conditions: conditions}, row: r})
	}
	return out, nil
}

// decide returns the first rule that is on and fits, or nil. Only rules that give a category
// decide about one.
func decide(list []engineRule, p rules.Payment) *engineRule {
	for i := range list {
		r := &list[i]
		if r.row.Action == actionCategory && r.On && rules.Fits(r.Conditions, p) {
			return r
		}
	}
	return nil
}

func paymentOf(r db.ListTransactionsBetweenRow) rules.Payment {
	return rules.Payment{Account: r.AccountID, Amount: r.Amount, Who: r.Counterparty, Description: r.Description, Reference: r.Reference}
}

func listRules(ctx context.Context, q *db.Queries, householdID int64) ([]engineRule, error) {
	list, err := q.ListRules(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing rules: %w", err)
	}
	return toEngine(list)
}

// rows returns the newest payments of the household, at most limit of them (-1: all).
func rows(ctx context.Context, q *db.Queries, householdID, limit int64) ([]db.ListTransactionsBetweenRow, error) {
	out, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
		HouseholdID: householdID, FromDay: "0000-01-01", ToDay: "9999-12-31", MaxRows: limit,
	})
	if err != nil {
		return nil, fmt.Errorf("listing payments: %w", err)
	}
	return out, nil
}

// List returns the rules in their order, with how much each one does.
func (s *Rules) List(ctx context.Context, user db.User) ([]Rule, error) {
	var out []Rule
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := listRules(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		use, err := q.RuleUse(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("counting what rules did: %w", err)
		}
		for _, r := range list {
			rule := Rule{Rule: r.row, Conditions: r.Conditions}
			for _, u := range use {
				if u.RuleID == r.ID {
					rule.Payments, rule.Last = u.Payments, u.LastDay
				}
			}
			out = append(out, rule)
		}
		return nil
	})
	return out, err
}

// ---- Preview and save: one way to find what a rule does ----

// plan finds what a draft does with the payments, with the rule `old` it changes (or none).
// A new rule goes after the household's own rules and before the ready-made ones; a changed one
// stays at its place. The preview looks at the newest PreviewRows payments, saving at all.
type plan struct {
	list    []engineRule // all rules, as they are
	place   int          // where the draft stands in the list without `old`
	matches []Match
	rows    map[int64]db.ListTransactionsBetweenRow
	checked int
}

func makePlan(ctx context.Context, q *db.Queries, householdID int64, d RuleDraft, old *db.Rule, limit, include int64) (plan, error) {
	var p plan
	var err error
	if p.list, err = listRules(ctx, q, householdID); err != nil {
		return p, err
	}
	others := withoutRule(p.list, old)
	p.place = slices.IndexFunc(others, func(r engineRule) bool { return r.row.SeedKey.Valid })
	if old != nil {
		p.place = slices.IndexFunc(p.list, func(r engineRule) bool { return r.ID == old.ID })
	}
	if p.place < 0 {
		p.place = len(others)
	}
	earlier := others[:p.place]

	list, err := rows(ctx, q, householdID, limit)
	if err != nil {
		return p, err
	}
	if include != 0 && !slices.ContainsFunc(list, func(r db.ListTransactionsBetweenRow) bool { return r.ID == include }) {
		t, err := q.GetTransaction(ctx, db.GetTransactionParams{ID: include, HouseholdID: householdID})
		if err != nil {
			return p, notFound(err)
		}
		day, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
			HouseholdID: householdID, FromDay: t.BookedOn, ToDay: t.BookedOn, MaxRows: -1,
		})
		if err != nil {
			return p, fmt.Errorf("listing payments: %w", err)
		}
		for _, r := range day {
			if r.ID == include {
				list = append(list, r)
			}
		}
	}
	p.checked = len(list)
	p.rows = make(map[int64]db.ListTransactionsBetweenRow, len(list))
	for _, r := range list {
		p.rows[r.ID] = r
		pay := paymentOf(r)
		match := Match{Transaction: Transaction{ListTransactionsBetweenRow: r}}
		switch {
		case !rules.Fits(d.Conditions, pay):
			if old == nil || r.ClassifiedByRuleID.Int64 != old.ID {
				continue
			}
			match.Group = GroupLost
		case d.Category != 0 && r.CategoryID.Int64 == d.Category:
			match.Group = GroupSame
		case r.Locked:
			match.Group = GroupManual
		default:
			if winner := decide(earlier, pay); winner != nil {
				match.Group, match.Rule = GroupOther, winner.ID
			} else {
				match.Group = GroupChange
			}
		}
		p.matches = append(p.matches, match)
	}
	return p, nil
}

func withoutRule(list []engineRule, old *db.Rule) []engineRule {
	if old == nil {
		return list
	}
	return slices.DeleteFunc(slices.Clone(list), func(r engineRule) bool { return r.ID == old.ID })
}

// groupOf is where a payment belongs after what people chose in the preview.
func groupOf(m Match, e Extras) string {
	if m.Group == GroupManual && e.Manual {
		return GroupChange
	}
	if m.Group == GroupOther && slices.Contains(e.Before, m.Rule) {
		return GroupChange
	}
	return m.Group
}

// Preview shows what a rule would do with the newest payments, and with the payment it is made
// from. `old` is the rule that is changed (0: a new one).
func (s *Rules) Preview(ctx context.Context, user db.User, d RuleDraft, old, payment int64) (Preview, error) {
	d, err := d.clean(false)
	if err != nil {
		return Preview{}, err
	}
	var out Preview
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		rule, err := ownRule(ctx, q, user.HouseholdID, old)
		if err != nil {
			return err
		}
		if d.Category != 0 {
			if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: d.Category, HouseholdID: user.HouseholdID}); err != nil {
				return notFound(err)
			}
		}
		p, err := makePlan(ctx, q, user.HouseholdID, d, rule, PreviewRows, payment)
		if err != nil {
			return err
		}
		out = Preview{Checked: p.checked, Matches: p.matches}
		return nil
	})
	return out, err
}

func ownRule(ctx context.Context, q *db.Queries, householdID, id int64) (*db.Rule, error) {
	if id == 0 {
		return nil, nil
	}
	r, err := q.GetRule(ctx, db.GetRuleParams{ID: id, HouseholdID: householdID})
	if err != nil {
		return nil, notFound(err)
	}
	return &r, nil
}

// Save makes a rule (id 0) or changes one, and gives its category to every payment it fits, of
// all time, as the preview showed. Payments it no longer fits go to the other rules.
func (s *Rules) Save(ctx context.Context, user db.User, id int64, d RuleDraft, e Extras) (Done, error) {
	d, err := d.clean(true)
	if err != nil {
		return Done{}, err
	}
	var done Done
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		old, err := ownRule(ctx, q, user.HouseholdID, id)
		if err != nil {
			return err
		}
		if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: d.Category, HouseholdID: user.HouseholdID}); err != nil {
			return notFound(err)
		}
		p, err := makePlan(ctx, q, user.HouseholdID, d, old, -1, 0)
		if err != nil {
			return err
		}
		before := rowsOf(p.list)
		conditions, err := json.Marshal(d.Conditions)
		if err != nil {
			return fmt.Errorf("writing conditions: %w", err)
		}
		category := sql.NullInt64{Int64: d.Category, Valid: true}
		var rule db.Rule
		if old == nil {
			rule, err = q.CreateRule(ctx, db.CreateRuleParams{
				HouseholdID: user.HouseholdID, Enabled: true, Name: d.Name, Conditions: string(conditions),
				Action: actionCategory, CategoryID: category,
			})
		} else {
			rule = *old
			rule.Name, rule.Conditions, rule.CategoryID = d.Name, string(conditions), category
			err = q.UpdateRule(ctx, db.UpdateRuleParams{
				Name: d.Name, Conditions: string(conditions), CategoryID: category, ID: old.ID, HouseholdID: user.HouseholdID,
			})
		}
		if err != nil {
			return fmt.Errorf("saving the rule: %w", err)
		}
		// Its place: where it belongs, or before the rules people put it above.
		others := withoutRule(p.list, old)
		place := p.place
		for _, b := range e.Before {
			if i := slices.IndexFunc(others, func(r engineRule) bool { return r.ID == b }); i >= 0 {
				place = min(place, i)
			}
		}
		order := slices.Insert(rowsOf(others), place, rule)
		if err := reorder(ctx, q, user.HouseholdID, order); err != nil {
			return err
		}
		after, err := toEngine(order)
		if err != nil {
			return err
		}
		self := after[place]
		withoutSelf := slices.Delete(slices.Clone(after), place, place+1)

		at := s.stamp()
		var changes []rowChange
		for _, m := range p.matches {
			r := p.rows[m.Transaction.ID]
			now := stateOf(r)
			next := now
			switch g := groupOf(m, e); {
			case g == GroupLost:
				next = byRule(decide(withoutSelf, paymentOf(r)), at)
			case g == GroupChange && !slices.Contains(e.Except, r.ID):
				next = byRule(&self, at)
			case g == GroupSame && !r.Locked && decide(after[:place], paymentOf(r)) == nil:
				// It has the category already; now it is this rule that gives it.
				next = byRule(&self, at)
			}
			if !next.same(now) {
				changes = append(changes, rowChange{ID: r.ID, Before: now, After: next})
			}
		}
		done.Rule = rule.ID
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{WithRules: true, Rules: before, Rows: changes})
		return err
	})
	return done, err
}

// ---- Writing, and the way back ----

func rowsOf(list []engineRule) []db.Rule {
	out := make([]db.Rule, len(list))
	for i, r := range list {
		out[i] = r.row
	}
	return out
}

// reorder gives the rules the positions of their order.
func reorder(ctx context.Context, q *db.Queries, householdID int64, order []db.Rule) error {
	for i := range order {
		if order[i].Position == int64(i) {
			continue
		}
		order[i].Position = int64(i)
		if err := q.SetRulePosition(ctx, db.SetRulePositionParams{Position: int64(i), ID: order[i].ID, HouseholdID: householdID}); err != nil {
			return fmt.Errorf("ordering rules: %w", err)
		}
	}
	return nil
}

// stamp is when a category was chosen, as classified_at keeps it.
func (s *Rules) stamp() string { return s.now().UTC().Format(classifiedFormat) }

func writeRow(ctx context.Context, q *db.Queries, householdID, id int64, st state) error {
	err := q.SetTransactionCategory(ctx, db.SetTransactionCategoryParams{
		CategoryID: st.Category, Source: st.Source, Locked: st.Locked, ClassifiedAt: st.At,
		ClassifiedByRuleID: st.Rule, ID: id, HouseholdID: householdID,
	})
	if err != nil {
		return fmt.Errorf("setting the category of a payment: %w", err)
	}
	return nil
}

// finish writes the payments that change and remembers how to undo it all. It returns how many
// payments got another category: those that only learned which rule gives theirs do not count.
func finish(ctx context.Context, q *db.Queries, householdID int64, u undoData) (changed int, undo int64, err error) {
	for _, c := range u.Rows {
		if err := writeRow(ctx, q, householdID, c.ID, c.After); err != nil {
			return 0, 0, err
		}
		if c.Before.Category != c.After.Category {
			changed++
		}
	}
	data, err := json.Marshal(u)
	if err != nil {
		return 0, 0, fmt.Errorf("writing the undo: %w", err)
	}
	if err := q.DeleteUndos(ctx, householdID); err != nil {
		return 0, 0, fmt.Errorf("forgetting older undos: %w", err)
	}
	undo, err = q.CreateUndo(ctx, db.CreateUndoParams{HouseholdID: householdID, Data: string(data)})
	if err != nil {
		return 0, 0, fmt.Errorf("saving the undo: %w", err)
	}
	return changed, undo, nil
}

// Undo puts back what a change of rules did. Only the newest change can be undone. A payment
// whose category people changed since then keeps it.
func (s *Rules) Undo(ctx context.Context, user db.User, id int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		data, err := q.GetUndo(ctx, db.GetUndoParams{ID: id, HouseholdID: user.HouseholdID})
		if errors.Is(err, sql.ErrNoRows) {
			return ErrUndoGone
		}
		if err != nil {
			return fmt.Errorf("getting the undo: %w", err)
		}
		var u undoData
		if err := json.Unmarshal([]byte(data), &u); err != nil {
			return fmt.Errorf("reading the undo: %w", err)
		}
		// The payments first: deleting a rule made since then would make them look chosen by hand.
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		byID := make(map[int64]db.ListTransactionsBetweenRow, len(all))
		for _, r := range all {
			byID[r.ID] = r
		}
		for _, c := range u.Rows {
			if r, ok := byID[c.ID]; ok && stateOf(r).same(c.After) {
				if err := writeRow(ctx, q, user.HouseholdID, c.ID, c.Before); err != nil {
					return err
				}
			}
		}
		if u.WithRules {
			if err := putRules(ctx, q, user.HouseholdID, u.Rules); err != nil {
				return err
			}
		}
		return q.DeleteUndos(ctx, user.HouseholdID)
	})
}

// putRules makes the rules of the household what they were. Rules made since then are deleted,
// and their payments keep their categories as if chosen by hand: nothing changes unseen.
func putRules(ctx context.Context, q *db.Queries, householdID int64, was []db.Rule) error {
	now, err := q.ListRules(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing rules: %w", err)
	}
	for _, r := range now {
		if slices.ContainsFunc(was, func(w db.Rule) bool { return w.ID == r.ID }) {
			continue
		}
		if err := dropRule(ctx, q, householdID, r.ID); err != nil {
			return err
		}
	}
	for _, r := range was {
		if r.HouseholdID != householdID {
			return ErrInvalidInput
		}
		if err := q.PutRule(ctx, db.PutRuleParams{
			ID: r.ID, HouseholdID: householdID, Position: r.Position, Enabled: r.Enabled, Name: r.Name,
			Conditions: r.Conditions, Action: r.Action, CategoryID: r.CategoryID, Pack: r.Pack, SeedKey: r.SeedKey,
			CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
		}); err != nil {
			return fmt.Errorf("putting a rule back: %w", err)
		}
	}
	return nil
}

// dropRule deletes a rule. The payments it sorted keep their category, chosen by hand now.
func dropRule(ctx context.Context, q *db.Queries, householdID, id int64) error {
	if err := q.KeepRulePayments(ctx, db.KeepRulePaymentsParams{
		ClassifiedByRuleID: sql.NullInt64{Int64: id, Valid: true}, HouseholdID: householdID,
	}); err != nil {
		return fmt.Errorf("keeping the payments of a rule: %w", err)
	}
	n, err := q.DeleteRule(ctx, db.DeleteRuleParams{ID: id, HouseholdID: householdID})
	if err != nil {
		return fmt.Errorf("deleting a rule: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// ---- The list ----

// SetEnabled switches a rule on or off. It changes no payments: "Apply all rules" does.
func (s *Rules) SetEnabled(ctx context.Context, user db.User, id int64, on bool) error {
	n, err := s.store.SetRuleEnabled(ctx, db.SetRuleEnabledParams{Enabled: on, ID: id, HouseholdID: user.HouseholdID})
	if err != nil {
		return fmt.Errorf("switching a rule: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// Move puts a rule at another place of the list, from 0. It changes no payments.
func (s *Rules) Move(ctx context.Context, user db.User, id int64, to int) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := q.ListRules(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing rules: %w", err)
		}
		from := slices.IndexFunc(list, func(r db.Rule) bool { return r.ID == id })
		if from < 0 {
			return ErrNotFound
		}
		rule := list[from]
		list = slices.Delete(list, from, from+1)
		list = slices.Insert(list, min(max(to, 0), len(list)), rule)
		return reorder(ctx, q, user.HouseholdID, list)
	})
}

// Delete deletes a rule. Its payments keep their categories as if chosen by hand, or, with
// clear, lose them and go to the other rules.
func (s *Rules) Delete(ctx context.Context, user db.User, id int64, clear bool) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := listRules(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		if !slices.ContainsFunc(list, func(r engineRule) bool { return r.ID == id }) {
			return ErrNotFound
		}
		others := slices.DeleteFunc(slices.Clone(list), func(r engineRule) bool { return r.ID == id })
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		at := s.stamp()
		var changes []rowChange
		for _, r := range all {
			if r.ClassifiedByRuleID.Int64 != id {
				continue
			}
			next := state{Category: r.CategoryID, Source: sql.NullString{String: sourceManual, Valid: true}, Locked: true, At: r.ClassifiedAt}
			if clear {
				next = byRule(decide(others, paymentOf(r)), at)
			}
			changes = append(changes, rowChange{ID: r.ID, Before: stateOf(r), After: next})
		}
		u := undoData{WithRules: true, Rules: rowsOf(list), Rows: changes}
		// The rows are written before the rule goes: none may point to it then.
		if done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, u); err != nil {
			return err
		}
		if err := dropRule(ctx, q, user.HouseholdID, id); err != nil {
			return err
		}
		return reorder(ctx, q, user.HouseholdID, rowsOf(others))
	})
	return done, err
}

// RuleChanges is what running all rules again would give the payments of one rule.
type RuleChanges struct {
	Rule         int64
	Transactions []Transaction
}

// changesOfAll finds what running every rule again changes: each payment that is not locked
// gets the category of the first rule that fits it. Payments no rule fits stay as they are.
func changesOfAll(list []engineRule, all []db.ListTransactionsBetweenRow, at string) []rowChange {
	var changes []rowChange
	for _, r := range all {
		if r.Locked {
			continue
		}
		winner := decide(list, paymentOf(r))
		if winner == nil {
			continue
		}
		now := stateOf(r)
		if next := byRule(winner, at); !next.same(now) {
			changes = append(changes, rowChange{ID: r.ID, Before: now, After: next})
		}
	}
	return changes
}

// CheckAll shows what running all rules again would change, by rule. Nothing is saved.
func (s *Rules) CheckAll(ctx context.Context, user db.User) ([]RuleChanges, error) {
	var out []RuleChanges
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := listRules(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		byID := make(map[int64]db.ListTransactionsBetweenRow, len(all))
		for _, r := range all {
			byID[r.ID] = r
		}
		changes := changesOfAll(list, all, s.stamp())
		for _, rule := range list {
			var own []Transaction
			for _, c := range changes {
				if c.After.Rule.Int64 == rule.ID && c.Before.Category != c.After.Category {
					own = append(own, Transaction{ListTransactionsBetweenRow: byID[c.ID]})
				}
			}
			if len(own) > 0 {
				out = append(out, RuleChanges{Rule: rule.ID, Transactions: own})
			}
		}
		return nil
	})
	return out, err
}

// ApplyAll runs every rule again over all payments that are not locked.
func (s *Rules) ApplyAll(ctx context.Context, user db.User) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := listRules(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Rows: changesOfAll(list, all, s.stamp())})
		return err
	})
	return done, err
}

// Release lets the rules decide again about a payment whose category was chosen by hand (spec
// §5.1). It returns the category it has now (0: none).
func (s *Rules) Release(ctx context.Context, user db.User, id int64) (category int64, done Done, err error) {
	err = s.store.Tx(ctx, func(q *db.Queries) error {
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
		i := slices.IndexFunc(day, func(r db.ListTransactionsBetweenRow) bool { return r.ID == id })
		if i < 0 {
			return ErrNotFound
		}
		r := day[i]
		list, err := listRules(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		next := byRule(decide(list, paymentOf(r)), s.stamp())
		category = next.Category.Int64
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Rows: []rowChange{{ID: id, Before: stateOf(r), After: next}}})
		return err
	})
	return category, done, err
}

// classifyNew asks the rules about new payments that have no category yet: those of an import,
// or a payment in cash. It runs inside the transaction that made them.
func classifyNew(ctx context.Context, q *db.Queries, householdID int64, at string, isNew func(db.ListTransactionsBetweenRow) bool) error {
	list, err := listRules(ctx, q, householdID)
	if err != nil || len(list) == 0 {
		return err
	}
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return err
	}
	for _, r := range all {
		if r.CategoryID.Valid || !isNew(r) {
			continue
		}
		if winner := decide(list, paymentOf(r)); winner != nil {
			if err := writeRow(ctx, q, householdID, r.ID, byRule(winner, at)); err != nil {
				return err
			}
		}
	}
	return nil
}

// ---- Ready-made rules ----

// Pack is a pack of ready-made rules as a household sees it.
type Pack struct {
	packs.RulePack
	News  bool // the household added rules of it, and Moneta has learned new ones since
	Rules []PackRule
}

// PackRule is a ready-made rule with the category it gives in this household (0: that category
// was deleted) and whether the household has it ("had"), deleted it ("gone"), or neither.
type PackRule struct {
	packs.PackRule
	CategoryID int64
	State      string
}

// Packs lists the ready-made rules.
func (s *Rules) Packs(ctx context.Context, user db.User) ([]Pack, error) {
	var out []Pack
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		var err error
		out, err = listPacks(ctx, q, user.HouseholdID)
		return err
	})
	return out, err
}

func listPacks(ctx context.Context, q *db.Queries, householdID int64) ([]Pack, error) {
	if err := seedCategories(ctx, q, householdID); err != nil {
		return nil, err
	}
	categories, err := q.ListCategories(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing categories: %w", err)
	}
	have, err := q.ListRules(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing rules: %w", err)
	}
	seenRows, err := q.ListPackRulesSeen(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing seen rules: %w", err)
	}
	seen := map[string]bool{} // seed key → it was added
	for _, r := range seenRows {
		seen[r.SeedKey] = r.Added
	}
	var out []Pack
	for _, p := range packs.RulePacks() {
		pack := Pack{RulePack: p}
		known, unknown := false, false
		for _, r := range p.Rules {
			key := p.SeedKey(r)
			rule := PackRule{PackRule: r}
			if i := slices.IndexFunc(categories, func(c db.Category) bool { return c.SeedKey.String == r.Category }); i >= 0 {
				rule.CategoryID = categories[i].ID
			}
			added, ok := seen[key]
			switch {
			case slices.ContainsFunc(have, func(h db.Rule) bool { return h.SeedKey.String == key }):
				rule.State = "had"
			case added:
				rule.State = "gone"
			}
			known = known || ok
			unknown = unknown || !ok
			pack.Rules = append(pack.Rules, rule)
		}
		pack.News = known && unknown
		out = append(out, pack)
	}
	return out, nil
}

// ReadyPacks returns the ready-made rules for the first run, before a household exists, with the
// ready-made categories they give. Those categories are not made yet: their ids are their
// places in the order seedCategories makes them, only good for this answer.
func ReadyPacks() ([]Pack, []Category) {
	var categories []Category
	ids := map[string]int64{}
	add := func(kind string, c packs.Category, parent, color int64) int64 {
		id := int64(len(categories) + 1)
		ids[c.Key] = id
		categories = append(categories, Category{Category: db.Category{
			ID: id, ParentID: sql.NullInt64{Int64: parent, Valid: parent != 0}, Kind: kind,
			NameEn: c.Names["en"], NameLv: c.Names["lv"], NameRu: c.Names["ru"], Icon: c.Icon, Color: color,
			Tax: sql.NullString{String: c.Tax, Valid: c.Tax != ""}, SeedKey: sql.NullString{String: c.Key, Valid: true},
		}})
		return id
	}
	for _, kind := range CategoryKinds {
		for _, top := range packs.Categories()[kind] {
			parent := add(kind, top, 0, top.Color)
			for _, child := range top.Inside {
				add(kind, child, parent, top.Color)
			}
		}
	}
	var out []Pack
	for _, p := range packs.RulePacks() {
		pack := Pack{RulePack: p}
		for _, r := range p.Rules {
			pack.Rules = append(pack.Rules, PackRule{PackRule: r, CategoryID: ids[r.Category]})
		}
		out = append(out, pack)
	}
	return out, categories
}

// AddPacks adds ready-made rules, by their seed keys, with the category each one gives (0: the
// one of the pack). They go to the end of the list. All rules of their packs count as seen, so
// only rules Moneta learns later are news. Payments do not change: "Apply all rules" does that.
func (s *Rules) AddPacks(ctx context.Context, user db.User, picks map[string]int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		return addPacks(ctx, q, user.HouseholdID, picks)
	})
}

func addPacks(ctx context.Context, q *db.Queries, householdID int64, picks map[string]int64) error {
	list, err := listPacks(ctx, q, householdID)
	if err != nil {
		return err
	}
	have, err := q.ListRules(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing rules: %w", err)
	}
	position := int64(len(have))
	found := 0
	for _, p := range list {
		if !slices.ContainsFunc(p.Rules, func(r PackRule) bool { _, ok := picks[p.SeedKey(r.PackRule)]; return ok }) {
			continue
		}
		for _, r := range p.Rules {
			key := p.SeedKey(r.PackRule)
			category, picked := picks[key]
			if err := q.SeePackRule(ctx, db.SeePackRuleParams{HouseholdID: householdID, SeedKey: key, Added: picked}); err != nil {
				return fmt.Errorf("remembering a ready-made rule: %w", err)
			}
			if !picked {
				continue
			}
			found++
			if r.State == "had" {
				continue
			}
			if category == 0 {
				category = r.CategoryID
			}
			if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: category, HouseholdID: householdID}); err != nil {
				return notFound(err)
			}
			conditions, err := json.Marshal(r.Conditions)
			if err != nil {
				return fmt.Errorf("writing conditions: %w", err)
			}
			if _, err := q.CreateRule(ctx, db.CreateRuleParams{
				HouseholdID: householdID, Position: position, Enabled: true, Conditions: string(conditions),
				Action: actionCategory, CategoryID: sql.NullInt64{Int64: category, Valid: true},
				Pack: sql.NullString{String: p.ID, Valid: true}, SeedKey: sql.NullString{String: key, Valid: true},
			}); err != nil {
				return fmt.Errorf("adding a ready-made rule: %w", err)
			}
			position++
		}
	}
	if found != len(picks) {
		return ErrNotFound
	}
	return nil
}
