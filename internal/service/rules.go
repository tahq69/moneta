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
	"moneta/internal/recurring"
	"moneta/internal/rules"
	"moneta/internal/store"
	"moneta/internal/store/db"
	"moneta/internal/transfers"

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

const (
	actionCategory = "category"
	actionTransfer = "transfer"
	actionDebt     = "debt"
	actionSeries   = "series"
	actionTags     = "tags"
	sourceRule     = "rule"
	sourceManual   = "manual"
	maxRuleName    = 80
	maxRuleTags    = 20
)

// Rule is a rule with how much it does.
type Rule struct {
	db.Rule
	Conditions []rules.Condition
	Payments   int64   // how many payments it sorted
	Last       string  // the day of the newest of them
	Tags       []int64 // the tags it adds
}

// RuleDraft is a rule as people make it: it gives a category, makes the payments transfers to an
// own account (Transfer; 0 is one that is not in Moneta), or payments of a debt.
type RuleDraft struct {
	Name       string
	Conditions []rules.Condition
	Category   int64
	Transfer   *int64
	Debt       *DebtResult
	Series     *SeriesResult
	Tags       []int64 // added to what fits, with any result or alone
}

// SeriesResult is the recurring payment the payments of a rule belong to (ID 0: a new one, called
// Name, which the rule makes with the pattern its payments show).
type SeriesResult struct {
	ID     int64
	Name   string
	Fields *SeriesFields // for a new one that people described: Name is theirs then
}

// DebtResult is which debt the payments of a rule pay (ID 0: the one whose contract number stands
// in the payment), and what is in them: "principal", "interest" or "both".
type DebtResult struct {
	ID   int64
	Part string
}

func (d RuleDraft) action() string {
	switch {
	case d.Series != nil:
		return actionSeries
	case d.Debt != nil:
		return actionDebt
	case d.Transfer != nil:
		return actionTransfer
	case d.Category == 0 && len(d.Tags) > 0:
		return actionTags
	}
	return actionCategory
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
	given := 0
	for _, has := range []bool{d.Category != 0, d.Transfer != nil, d.Debt != nil, d.Series != nil} {
		if has {
			given++
		}
	}
	slices.Sort(d.Tags)
	d.Tags = slices.Compact(d.Tags)
	if given > 1 || len(d.Tags) > maxRuleTags || (d.Debt != nil && !slices.Contains(debtParts, d.Debt.Part)) {
		return d, ErrInvalidInput
	}
	if d.Series != nil {
		series := *d.Series
		series.Name = norm.NFC.String(strings.TrimSpace(series.Name))
		if series.Fields != nil {
			fields, err := series.Fields.clean()
			if err != nil {
				return d, err
			}
			series.Fields, series.Name = &fields, fields.Name
		}
		if utf8.RuneCountInString(series.Name) > maxSeriesName || (result && series.ID == 0 && series.Name == "") {
			return d, ErrNameRequired
		}
		d.Series = &series
	}
	if result && given == 0 && len(d.Tags) == 0 {
		return d, ErrRuleIncomplete
	}
	return d, nil
}

// debtParts are what can be in a payment of a debt.
var debtParts = []string{"principal", "interest", "both"}

// checkResult checks that what a draft gives belongs to the household: its category, or the
// account it sends money to, which may be no loan (paying one back is a debt payment).
func checkResult(ctx context.Context, q *db.Queries, householdID int64, d RuleDraft) error {
	if err := checkTags(ctx, q, householdID, d.Tags); err != nil {
		return err
	}
	if d.Category != 0 {
		if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: d.Category, HouseholdID: householdID}); err != nil {
			return notFound(err)
		}
	}
	if d.Transfer != nil && *d.Transfer != 0 {
		a, err := q.GetAccount(ctx, db.GetAccountParams{ID: *d.Transfer, HouseholdID: householdID})
		if err != nil {
			return notFound(err)
		}
		if a.Type == "loan" {
			return ErrInvalidInput
		}
	}
	if d.Debt != nil && d.Debt.ID != 0 {
		if _, err := q.GetDebt(ctx, db.GetDebtParams{ID: d.Debt.ID, HouseholdID: householdID}); err != nil {
			return notFound(err)
		}
	}
	if d.Series != nil && d.Series.ID != 0 {
		if _, err := q.GetSeries(ctx, db.GetSeriesParams{ID: d.Series.ID, HouseholdID: householdID}); err != nil {
			return notFound(err)
		}
	}
	return nil
}

// given is what a draft gives, as a rule keeps it.
type given struct {
	category, transfer, debt, series sql.NullInt64
	byReference                      bool
	part                             sql.NullString
}

func (d RuleDraft) gives() given {
	switch {
	case d.Series != nil:
		return given{series: sql.NullInt64{Int64: d.Series.ID, Valid: d.Series.ID != 0}}
	case d.Debt != nil:
		return given{
			debt: sql.NullInt64{Int64: d.Debt.ID, Valid: d.Debt.ID != 0}, byReference: d.Debt.ID == 0,
			part: sql.NullString{String: d.Debt.Part, Valid: true},
		}
	case d.Transfer != nil:
		return given{transfer: sql.NullInt64{Int64: *d.Transfer, Valid: *d.Transfer != 0}}
	case d.action() == actionTags:
		return given{}
	}
	return given{category: sql.NullInt64{Int64: d.Category, Valid: true}}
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
	// The rule goes by the contract number, and no debt has the one of this payment.
	GroupUnknown = "unknown"
)

// Match is a payment a rule fits, and what the rule would do with it.
type Match struct {
	Transaction Transaction
	Group       string
	Rule        int64 // the rule that decides now, for GroupOther
	// For a rule about transfers: the payment on the other side, or what happens without one.
	Side *Transaction
	// "added": Moneta adds the other side; "waiting": its statement may come.
	SideKind string
	// For a rule about debts: the debt, and how much of the payment is interest.
	Debt *DebtLink
}

// DebtLink is the debt a payment pays, and the cents of it that are interest.
type DebtLink struct {
	ID       int64
	Interest int64
}

// Preview is what a rule would do. Nothing is saved.
type Preview struct {
	Checked int // how many payments were looked at
	Matches []Match
	// How many payments saving would change. Nil: the draft cannot be saved yet.
	Changed *int
	// For a rule about recurring payments: how often its payments seem to come. Nil: too few to tell.
	Pattern *recurring.Pattern
	// The payments that get a tag from the rule, when it gives something else too.
	Tagged []int64
}

// Done is what a change did, and how to undo it.
type Done struct {
	Changed int
	Undo    int64
	Rule    int64 // the rule that was saved
}

// byRule is the state a rule gives a payment `p` that is `now`; without a rule the payment is
// nothing. A transfer to the account it went to already keeps its other side, and what people
// said about transfers stays. A payment of a debt gets the part of it that is interest; when it
// stays with the same debt and part, the interest that people corrected stays.
func byRule(r *engineRule, p db.ListTransactionsBetweenRow, at string, now state) state {
	if r == nil {
		return state{NotTransfer: now.NotTransfer}
	}
	st := state{
		NotTransfer: now.NotTransfer,
		Source:      sql.NullString{String: sourceRule, Valid: true},
		Rule:        sql.NullInt64{Int64: r.ID, Valid: true},
		At:          sql.NullString{String: at, Valid: true},
	}
	switch r.row.Action {
	case actionTransfer:
		st.Transfer = sql.NullInt64{Int64: r.row.TransferTo.Int64, Valid: true}
		if now.Transfer == st.Transfer {
			st.Other = now.Other
		}
		return st
	case actionDebt:
		if d := r.book.debtOf(r.row, p); d != nil {
			st.Debt, st.Interest = d.ID, d.interest(p, r.row.DebtPart.String)
			if now.Debt == st.Debt && now.Rule == st.Rule {
				st.Interest = now.Interest
			}
		}
		return st
	}
	st.Category = r.row.CategoryID
	return st
}

// undoData is what a change was before. Rules are all of them, as they were, when the change
// touched rules (WithRules): none is a list too.
type undoData struct {
	WithRules bool        `json:"withRules,omitempty"`
	Rules     []db.Rule   `json:"rules,omitempty"`
	Rows      []rowChange `json:"rows,omitempty"`
	Debt      *debtUndo   `json:"debt,omitempty"`
	// Which payments belonged to which recurring payment, and the recurring payments as they were.
	Links  []linkChange `json:"links,omitempty"`
	Tags   []tagChange  `json:"tags,omitempty"`
	Tag    *tagUndo     `json:"tag,omitempty"` // a tag that was deleted
	Series *seriesUndo  `json:"series,omitempty"`
	// A suggestion of a rule that people said no to: the undo offers it again.
	RuleDismissal string `json:"ruleDismissal,omitempty"`
}

// debtUndo is a debt as it was, with its schedule: closing, deleting and changes of the schedule
// put it back whole.
type debtUndo struct {
	Row         db.Debt             `json:"row"`
	Instalments []db.DebtInstalment `json:"instalments"`
}

// ---- Reading ----

// engineRule is a rule as the engine needs it, with what it gives, and the debts of the household
// for a rule about debts.
type engineRule struct {
	rules.Rule
	row  db.Rule
	book *debtBook
	tags []int64 // the tags it adds
}

func toEngine(list []db.Rule, book *debtBook) ([]engineRule, error) {
	out := make([]engineRule, 0, len(list))
	for _, r := range list {
		var conditions []rules.Condition
		if err := json.Unmarshal([]byte(r.Conditions), &conditions); err != nil {
			return nil, fmt.Errorf("reading the conditions of rule %d: %w", r.ID, err)
		}
		out = append(out, engineRule{Rule: rules.Rule{ID: r.ID, On: r.Enabled, Conditions: conditions}, row: r, book: book, tags: tagsOf(r)})
	}
	return out, nil
}

// decide returns the first rule that is on and fits a payment, or nil. Rules that give a
// category, a transfer or a debt decide; a payment that people said is no transfer is left alone
// by rules about transfers. A rule about debts fits only money out, and only when it finds its
// debt: one that goes by the contract number lets the next rules decide when no debt has it.
func decide(list []engineRule, r db.ListTransactionsBetweenRow) *engineRule {
	p := paymentOf(r)
	for i := range list {
		rule := &list[i]
		switch {
		case !rule.On, rule.row.Action != actionCategory && rule.row.Action != actionTransfer && rule.row.Action != actionDebt,
			rule.row.Action == actionTransfer && r.NotTransfer,
			rule.row.Action == actionDebt && r.Amount >= 0:
			continue
		}
		if rules.Fits(rule.Conditions, p) && (rule.row.Action != actionDebt || rule.book.debtOf(rule.row, r) != nil) {
			return rule
		}
	}
	return nil
}

// givenTo tells whether a payment is what a draft gives already.
func (d RuleDraft) givenTo(r db.ListTransactionsBetweenRow, book *debtBook) bool {
	switch {
	case d.Debt != nil:
		row := db.Rule{DebtID: sql.NullInt64{Int64: d.Debt.ID, Valid: d.Debt.ID != 0}, DebtByReference: d.Debt.ID == 0}
		found := book.debtOf(row, r)
		return found != nil && !isLeg(r) && r.DebtID.Int64 == found.ID
	case d.Transfer != nil:
		return isLeg(r) && targetOf(r) == *d.Transfer
	}
	return d.Category != 0 && !isLeg(r) && r.CategoryID.Int64 == d.Category
}

func paymentOf(r db.ListTransactionsBetweenRow) rules.Payment {
	return rules.Payment{Account: r.AccountID, Amount: r.Amount, Who: r.Counterparty, Description: r.Description, Reference: r.Reference}
}

func listRules(ctx context.Context, q *db.Queries, householdID int64) ([]engineRule, error) {
	list, err := q.ListRules(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing rules: %w", err)
	}
	book, err := loadBook(ctx, q, householdID)
	if err != nil {
		return nil, err
	}
	return toEngine(list, book)
}

// rows returns the newest payments of the household, at most limit of them (-1: all).
func rows(ctx context.Context, q *db.Queries, householdID int64) ([]db.ListTransactionsBetweenRow, error) {
	out, err := q.ListTransactionsBetween(ctx, db.ListTransactionsBetweenParams{
		HouseholdID: householdID, FromDay: "0000-01-01", ToDay: "9999-12-31", MaxRows: -1,
	})
	if err != nil {
		return nil, fmt.Errorf("listing payments: %w", err)
	}
	return out, nil
}

// List returns the rules in their order, with how much each one does.
func (s *Rules) List(ctx context.Context, user db.User) ([]Rule, error) {
	var out []Rule
	err := s.store.Tx(ctx, func(q *db.Queries) (err error) {
		out, err = rulesWithUse(ctx, q, user.HouseholdID)
		return err
	})
	return out, err
}

// rulesWithUse is the rules in their order, each with how much it does.
func rulesWithUse(ctx context.Context, q *db.Queries, householdID int64) ([]Rule, error) {
	list, err := listRules(ctx, q, householdID)
	if err != nil {
		return nil, err
	}
	use, err := q.RuleUse(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("counting what rules did: %w", err)
	}
	tagUse, err := q.RuleTagUse(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("counting what rules tagged: %w", err)
	}
	var out []Rule
	for _, r := range list {
		rule := Rule{Rule: r.row, Conditions: r.Conditions, Tags: r.tags}
		for _, u := range tagUse {
			if u.RuleID.Int64 == r.ID {
				rule.Payments += u.Payments
				rule.Last = max(rule.Last, u.LastDay)
			}
		}
		for _, u := range use {
			if u.RuleID == r.ID {
				rule.Payments, rule.Last = u.Payments, u.LastDay
			}
		}
		out = append(out, rule)
	}
	return out, nil
}

// ---- Preview and save: one way to find what a rule does ----

// plan finds what a draft does with the payments, with the rule `old` it changes (or none).
// A new rule goes after the household's own rules and before the ready-made ones; a changed one
// stays at its place. The preview and saving look at all payments.
type plan struct {
	list    []engineRule // all rules, as they are
	place   int          // where the draft stands in the list without `old`
	matches []Match
	rows    map[int64]db.ListTransactionsBetweenRow
	checked int
	book    *debtBook
	// What the draft does with the tags of the payments it looks at.
	tagChanges []tagChange
}

func makePlan(ctx context.Context, q *db.Queries, householdID int64, d RuleDraft, old *db.Rule) (plan, error) {
	var p plan
	var err error
	if p.list, err = listRules(ctx, q, householdID); err != nil {
		return p, err
	}
	if p.book, err = loadBook(ctx, q, householdID); err != nil {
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

	list, err := rows(ctx, q, householdID)
	if err != nil {
		return p, err
	}
	p.rows = make(map[int64]db.ListTransactionsBetweenRow, len(list))
	for _, r := range list {
		if r.Mirror {
			continue
		}
		p.checked++
		p.rows[r.ID] = r
		if d.action() == actionTags {
			continue
		}
		match := Match{Transaction: Transaction{ListTransactionsBetweenRow: r}}
		if d.Series != nil {
			if group, rule, ok := seriesGroup(d, old, earlier, r); ok {
				match.Group, match.Rule = group, rule
				p.matches = append(p.matches, match)
			}
			continue
		}
		switch {
		case !rules.Fits(d.Conditions, paymentOf(r)):
			if old == nil || r.ClassifiedByRuleID.Int64 != old.ID {
				continue
			}
			match.Group = GroupLost
		case d.Debt != nil && r.Amount >= 0:
			continue
		case d.givenTo(r, p.book):
			match.Group = GroupSame
		case fixed(r), d.Transfer != nil && r.NotTransfer:
			match.Group = GroupManual
		case d.Debt != nil && d.Debt.ID == 0 && p.book.debtOf(draftRow(d), r) == nil:
			match.Group = GroupUnknown
		default:
			if winner := decide(earlier, r); winner != nil {
				match.Group, match.Rule = GroupOther, winner.ID
			} else {
				match.Group = GroupChange
			}
		}
		if d.Debt != nil && match.Group != GroupLost && match.Group != GroupUnknown {
			if found := p.book.debtOf(draftRow(d), r); found != nil {
				match.Debt = &DebtLink{ID: found.ID, Interest: found.interest(r, d.Debt.Part)}
			}
		}
		p.matches = append(p.matches, match)
	}
	if len(d.Tags) > 0 || (old != nil && len(tagsOf(*old)) > 0) {
		book, err := loadTags(ctx, q, householdID)
		if err != nil {
			return p, err
		}
		with, id := d.withDraft(p.list, old, p.place)
		p.tagChanges = ownTagChanges(tagChangesOf(with, list, book, nil), id)
		if d.action() == actionTags {
			p.matches = tagMatches(d, id, p.tagChanges, list)
		}
	}
	return p, nil
}

// draftRow is a draft about debts as a rule keeps it, so the book can find its debt.
func draftRow(d RuleDraft) db.Rule {
	g := d.gives()
	return db.Rule{Action: actionDebt, DebtID: g.debt, DebtByReference: g.byReference, DebtPart: g.part}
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

// Preview shows what a rule would do, with what was chosen in the preview so far. `old` is the rule
// that is changed (0: a new one). It writes nothing.
func (s *Rules) Preview(ctx context.Context, user db.User, d RuleDraft, old int64, e Extras) (Preview, error) {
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
		if err := checkResult(ctx, q, user.HouseholdID, d); err != nil {
			return err
		}
		p, err := makePlan(ctx, q, user.HouseholdID, d, rule)
		if err != nil {
			return err
		}
		out = Preview{Checked: p.checked, Matches: p.matches}
		if d.action() != actionTags {
			out.Tagged = taggedBy(p.tagChanges)
		}
		if d.Series != nil {
			out.Pattern = patternOfMatches(p.matches, s.now().Format(time.DateOnly))
		}
		if full, err := d.clean(true); err == nil && sameKind(rule, full) {
			done, err := savePlan(ctx, q, s.now, user.HouseholdID, rule, full, e, 0, p, true)
			if err != nil {
				return err
			}
			out.Changed = &done.Changed
		}
		if d.Transfer != nil {
			return sidesOf(ctx, q, user.HouseholdID, *d.Transfer, p, out.Matches)
		}
		return nil
	})
	return out, err
}

// sidesOf says for the payments a rule about transfers changes what happens on the other side:
// the payment there, a side that Moneta adds, or one that may still come.
func sidesOf(ctx context.Context, q *db.Queries, householdID, target int64, p plan, matches []Match) error {
	if target == 0 {
		return nil
	}
	imported, err := q.ListImportedAccounts(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing imported accounts: %w", err)
	}
	var all []transfers.Row
	for _, r := range p.rows {
		all = append(all, matchRow(r))
	}
	used := map[int64]bool{}
	for i, m := range matches {
		if m.Group != GroupChange && m.Group != GroupSame {
			continue
		}
		r := p.rows[m.Transaction.ID]
		switch {
		case isLeg(r) && targetOf(r) == target && r.OtherID != 0:
			if side, ok := p.rows[r.OtherID]; ok {
				matches[i].Side = &Transaction{ListTransactionsBetweenRow: side}
			}
		case !slices.Contains(imported, target):
			matches[i].SideKind = "added"
		default:
			leg := matchRow(r)
			sides := slices.DeleteFunc(transfers.Sides(leg, target, all, true), func(s transfers.Row) bool { return used[s.ID] })
			if side, ok := transfers.Pick(leg, sides); ok {
				matches[i].Side, used[side.ID] = &Transaction{ListTransactionsBetweenRow: p.rows[side.ID]}, true
			} else {
				matches[i].SideKind = "waiting"
			}
		}
	}
	return nil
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
		var err error
		done, err = saveRule(ctx, q, s.now, user.HouseholdID, id, d, e, 0)
		return err
	})
	return done, err
}

// saveRule is Save inside a transaction. `also` is a payment that joins the recurring payment of
// a rule about them whatever the rules before it say (0: none).
func saveRule(ctx context.Context, q *db.Queries, now func() time.Time, householdID, id int64, d RuleDraft, e Extras, also int64) (Done, error) {
	old, err := ownRule(ctx, q, householdID, id)
	if err != nil {
		return Done{}, err
	}
	if !sameKind(old, d) {
		return Done{}, ErrInvalidInput
	}
	if err := checkResult(ctx, q, householdID, d); err != nil {
		return Done{}, err
	}
	p, err := makePlan(ctx, q, householdID, d, old)
	if err != nil {
		return Done{}, err
	}
	return savePlan(ctx, q, now, householdID, old, d, e, also, p, false)
}

// sameKind tells whether the rule `old` (nil: none) may become the draft. What a rule gives does not
// change from recurring payments to the others, nor from only adding tags to giving more, and back.
func sameKind(old *db.Rule, d RuleDraft) bool {
	return old == nil || (old.Action == actionSeries) == (d.Series != nil) && (old.Action == actionTags) == (d.action() == actionTags)
}

// savePlan does what a plan says. A dry run is the preview: it writes nothing and only counts
// the payments that would change.
func savePlan(ctx context.Context, q *db.Queries, now func() time.Time, householdID int64, old *db.Rule, d RuleDraft, e Extras, also int64, p plan, dry bool) (Done, error) {
	var done Done
	var err error
	before := rowsOf(p.list)
	var snap *seriesUndo
	if d.Series != nil && d.Series.ID == 0 && dry {
		d.Series = &SeriesResult{ID: -1} // any recurring payment that is not there yet
	} else if d.Series != nil && d.Series.ID == 0 {
		if snap, err = snapshotSeries(ctx, q, householdID); err != nil {
			return done, err
		}
		made, err := createSeriesFor(ctx, q, householdID, *d.Series, p, now().Format(time.DateOnly))
		if err != nil {
			return done, err
		}
		d.Series = &SeriesResult{ID: made, Name: d.Series.Name}
	}
	conditions, err := json.Marshal(d.Conditions)
	if err != nil {
		return done, fmt.Errorf("writing conditions: %w", err)
	}
	g := d.gives()
	var rule db.Rule
	switch {
	case dry:
		rule = db.Rule{
			ID: -1, HouseholdID: householdID, Enabled: true, Conditions: string(conditions), Action: d.action(), CategoryID: g.category, TransferTo: g.transfer,
			DebtID: g.debt, DebtByReference: g.byReference, DebtPart: g.part, SeriesID: g.series,
		}
		if old != nil {
			rule.ID = old.ID
		}
	case old == nil:
		rule, err = q.CreateRule(ctx, db.CreateRuleParams{
			HouseholdID: householdID, Enabled: true, Name: d.Name, Conditions: string(conditions),
			Action: d.action(), CategoryID: g.category, TransferTo: g.transfer,
			DebtID: g.debt, DebtByReference: g.byReference, DebtPart: g.part, SeriesID: g.series, Tags: tagsJSON(d.Tags),
		})
	default:
		rule = *old
		rule.Name, rule.Conditions, rule.Action, rule.CategoryID, rule.TransferTo = d.Name, string(conditions), d.action(), g.category, g.transfer
		rule.DebtID, rule.DebtByReference, rule.DebtPart, rule.SeriesID = g.debt, g.byReference, g.part, g.series
		rule.Tags = tagsJSON(d.Tags)
		err = q.UpdateRule(ctx, db.UpdateRuleParams{
			Name: d.Name, Conditions: string(conditions), Action: d.action(), CategoryID: g.category, TransferTo: g.transfer,
			DebtID: g.debt, DebtByReference: g.byReference, DebtPart: g.part, SeriesID: g.series, Tags: tagsJSON(d.Tags),
			ID: old.ID, HouseholdID: householdID,
		})
	}
	if err != nil {
		return done, fmt.Errorf("saving the rule: %w", err)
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
	if !dry {
		if err := reorder(ctx, q, householdID, order); err != nil {
			return done, err
		}
	}
	write := func(u undoData) (Done, error) {
		var err error
		if dry {
			done.Changed, err = resolve(ctx, q, householdID, &u)
		} else {
			done.Changed, done.Undo, err = finish(ctx, q, householdID, u)
		}
		return done, err
	}
	after, err := toEngine(order, p.book)
	if err != nil {
		return done, err
	}
	self := after[place]
	withoutSelf := slices.Delete(slices.Clone(after), place, place+1)

	done.Rule = rule.ID
	tagCh := tagChangesFor(p.tagChanges, rule.ID, e.Except)
	if d.Series != nil {
		links := seriesLinks(p, e, &self, withoutSelf, also)
		return write(undoData{WithRules: true, Rules: before, Links: links, Series: snap, Tags: tagCh})
	}
	if d.action() == actionTags {
		return write(undoData{WithRules: true, Rules: before, Tags: tagCh})
	}
	at := now().UTC().Format(classifiedFormat)
	var changes []rowChange
	for _, m := range p.matches {
		r := p.rows[m.Transaction.ID]
		was := stateOf(r)
		next := was
		switch g := groupOf(m, e); {
		case g == GroupLost:
			next = byRule(decide(withoutSelf, r), r, at, was)
		case g == GroupChange && !slices.Contains(e.Except, r.ID):
			next = byRule(&self, r, at, was)
			next.NotTransfer = false // people chose to change it
		case g == GroupSame && !fixed(r) && decide(after[:place], r) == nil:
			// It has the category already; now it is this rule that gives it.
			next = byRule(&self, r, at, was)
		}
		if !next.same(was) {
			changes = append(changes, rowChange{ID: r.ID, Before: was, After: next})
		}
	}
	return write(undoData{WithRules: true, Rules: before, Rows: changes, Tags: tagCh})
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

// finish makes the changes whole (the other sides of transfers follow), writes them and
// remembers how to undo it all. It returns how many payments got another category or transfer:
// those that only learned which rule gives theirs do not count. Every change that people can
// undo goes through here: rules, transfers, answers.
func finish(ctx context.Context, q *db.Queries, householdID int64, u undoData) (changed int, undo int64, err error) {
	if changed, err = resolve(ctx, q, householdID, &u); err != nil {
		return 0, 0, err
	}
	if err := apply(ctx, q, householdID, u.Rows); err != nil {
		return 0, 0, err
	}
	if err := applyLinks(ctx, q, householdID, u.Links); err != nil {
		return 0, 0, err
	}
	if err := applyTags(ctx, q, u.Tags); err != nil {
		return 0, 0, err
	}
	data, err := json.Marshal(u)
	if err != nil {
		return 0, 0, fmt.Errorf("writing the undo: %w", err)
	}
	if err := forgetUndos(ctx, q, householdID); err != nil {
		return 0, 0, err
	}
	undo, err = q.CreateUndo(ctx, db.CreateUndoParams{HouseholdID: householdID, Data: string(data)})
	if err != nil {
		return 0, 0, fmt.Errorf("saving the undo: %w", err)
	}
	return changed, undo, nil
}

// resolve makes the changes whole and counts the payments that get something else. It writes
// nothing.
func resolve(ctx context.Context, q *db.Queries, householdID int64, u *undoData) (changed int, err error) {
	all, err := rows(ctx, q, householdID)
	if err != nil {
		return 0, err
	}
	imported, err := q.ListImportedAccounts(ctx, householdID)
	if err != nil {
		return 0, fmt.Errorf("listing imported accounts: %w", err)
	}
	u.Rows = complete(u.Rows, all, imported, time.Now().UTC().Format(classifiedFormat))
	for _, c := range u.Rows {
		if c.Before.gives(c.After) {
			changed++
		}
	}
	changed += len(u.Links)
	if changed == 0 {
		changed = paymentsOf(u.Tags)
	}
	return changed, nil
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
		all, err := rows(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		now := byID(all)
		var back []rowChange
		for _, c := range u.Rows {
			if r, ok := now[c.ID]; ok && stateOf(r).same(c.After) {
				back = append(back, rowChange{ID: c.ID, Before: c.After, After: c.Before})
			}
		}
		if u.Tag != nil {
			if err := putTag(ctx, q, user.HouseholdID, *u.Tag, now); err != nil {
				return err
			}
		}
		book, err := loadTags(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		if err := applyTags(ctx, q, undoTags(u.Tags, book)); err != nil {
			return err
		}
		if u.Debt != nil {
			if err := putDebt(ctx, q, user.HouseholdID, *u.Debt); err != nil {
				return err
			}
		}
		if u.Series != nil {
			if err := putSeries(ctx, q, user.HouseholdID, *u.Series); err != nil {
				return err
			}
		}
		var linksBack []linkChange
		for _, c := range u.Links {
			if r, ok := now[c.ID]; ok && linkOf(r) == c.After {
				linksBack = append(linksBack, linkChange{ID: c.ID, Before: c.After, After: c.Before})
			}
		}
		if err := applyLinks(ctx, q, user.HouseholdID, linksBack); err != nil {
			return err
		}
		if err := apply(ctx, q, user.HouseholdID, back); err != nil {
			return err
		}
		if u.WithRules {
			if err := putRules(ctx, q, user.HouseholdID, u.Rules); err != nil {
				return err
			}
		}
		if u.RuleDismissal != "" {
			if err := q.DeleteRulesDismissed(ctx, db.DeleteRulesDismissedParams{HouseholdID: user.HouseholdID, Key: u.RuleDismissal}); err != nil {
				return fmt.Errorf("offering a suggestion again: %w", err)
			}
		}
		return forgetUndos(ctx, q, user.HouseholdID)
	})
}

// forgetUndos forgets the undo of a household, and with it the debts that only it could bring back.
func forgetUndos(ctx context.Context, q *db.Queries, householdID int64) error {
	if err := q.DeleteUndos(ctx, householdID); err != nil {
		return fmt.Errorf("forgetting older undos: %w", err)
	}
	if err := q.PurgeDeletedDebts(ctx, householdID); err != nil {
		return fmt.Errorf("deleting debts: %w", err)
	}
	return nil
}

// putDebt makes a debt and its schedule what they were.
func putDebt(ctx context.Context, q *db.Queries, householdID int64, u debtUndo) error {
	d := u.Row
	if d.HouseholdID != householdID {
		return ErrInvalidInput
	}
	if _, err := q.PutDebt(ctx, db.PutDebtParams{
		Name: d.Name, Kind: d.Kind, Lender: d.Lender, Reference: d.Reference, Original: d.Original, Balance: d.Balance,
		AsOf: d.AsOf, Rate: d.Rate, Payment: d.Payment, Day: d.Day, ClosedOn: d.ClosedOn, Deleted: d.Deleted,
		ID: d.ID, HouseholdID: householdID,
	}); err != nil {
		return fmt.Errorf("putting a debt back: %w", err)
	}
	if err := q.DeleteInstalments(ctx, db.DeleteInstalmentsParams{HouseholdID: householdID, DebtID: d.ID}); err != nil {
		return fmt.Errorf("clearing a schedule: %w", err)
	}
	for _, r := range u.Instalments {
		if _, err := q.CreateInstalment(ctx, db.CreateInstalmentParams{
			HouseholdID: householdID, DebtID: d.ID, DueOn: r.DueOn, Principal: r.Principal, Interest: r.Interest, Fee: r.Fee,
		}); err != nil {
			return fmt.Errorf("putting an instalment back: %w", err)
		}
	}
	return nil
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
			Conditions: r.Conditions, Action: r.Action, CategoryID: r.CategoryID, TransferTo: r.TransferTo, Pack: r.Pack,
			SeedKey: r.SeedKey, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
			DebtID: r.DebtID, DebtByReference: r.DebtByReference, DebtPart: r.DebtPart, SeriesID: r.SeriesID, Tags: r.Tags,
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
	if err := q.KeepSeriesRulePayments(ctx, db.KeepSeriesRulePaymentsParams{
		SeriesRuleID: sql.NullInt64{Int64: id, Valid: true}, HouseholdID: householdID,
	}); err != nil {
		return fmt.Errorf("keeping the payments of a rule about recurring payments: %w", err)
	}
	if err := q.KeepRuleTags(ctx, db.KeepRuleTagsParams{RuleID: sql.NullInt64{Int64: id, Valid: true}, HouseholdID: householdID}); err != nil {
		return fmt.Errorf("keeping the tags of a rule: %w", err)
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
		all, err := rows(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		at := s.stamp()
		var changes []rowChange
		for _, r := range all {
			if r.ClassifiedByRuleID.Int64 != id {
				continue
			}
			next := stateOf(r)
			next.Source, next.Locked, next.Rule = sql.NullString{String: sourceManual, Valid: true}, true, sql.NullInt64{}
			if clear {
				next = byRule(decide(others, r), r, at, stateOf(r))
			}
			changes = append(changes, rowChange{ID: r.ID, Before: stateOf(r), After: next})
		}
		u := undoData{WithRules: true, Rules: rowsOf(list), Rows: changes}
		for _, r := range all {
			if r.SeriesRuleID.Int64 != id {
				continue
			}
			// They stay in their recurring payment, as if people had said so; or go to the other rules.
			next := link{Series: r.SeriesID.Int64, Source: sourceManual}
			if clear {
				next = ruleLink(decideSeries(others, r))
			}
			u.Links = append(u.Links, linkChange{ID: r.ID, Before: linkOf(r), After: next})
		}
		book, err := loadTags(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		u.Tags = tagsOfDeleted(id, others, all, book, clear)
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
		if fixed(r) {
			continue
		}
		winner := decide(list, r)
		if winner == nil {
			continue
		}
		now := stateOf(r)
		if next := byRule(winner, r, at, now); !next.same(now) {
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
		all, err := rows(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		byID := make(map[int64]db.ListTransactionsBetweenRow, len(all))
		for _, r := range all {
			byID[r.ID] = r
		}
		changes := changesOfAll(list, all, s.stamp())
		book, err := loadTags(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		tagCh := tagChangesOf(list, all, book, nil)
		for _, rule := range list {
			var own []Transaction
			for _, c := range tagCh {
				if c.After.State == tagRule && c.After.Rule == rule.ID {
					own = append(own, Transaction{ListTransactionsBetweenRow: byID[c.ID]})
				}
			}
			for _, c := range changes {
				if c.After.Rule.Int64 == rule.ID && c.Before.gives(c.After) && !slices.ContainsFunc(own, func(t Transaction) bool { return t.ID == c.ID }) {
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
		all, err := rows(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		book, err := loadTags(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Rows: changesOfAll(list, all, s.stamp()), Tags: tagChangesOf(list, all, book, nil)})
		return err
	})
	return done, err
}

// Given is what a payment is after the rules decided: a category, a transfer to an account (0:
// one not in Moneta), a payment of a debt, or nothing.
type Given struct {
	Category int64
	Transfer *int64
	Debt     *DebtLink
}

func givenOf(st state) Given {
	switch {
	case st.Transfer.Valid:
		return Given{Transfer: &st.Transfer.Int64}
	case st.Debt != 0:
		return Given{Debt: &DebtLink{ID: st.Debt, Interest: st.Interest}}
	}
	return Given{Category: st.Category.Int64}
}

// Release lets the rules decide again about a payment whose category was chosen by hand (spec
// §5.1). It returns what it is now.
func (s *Rules) Release(ctx context.Context, user db.User, id int64) (given Given, done Done, err error) {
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
		next := byRule(decide(list, r), r, s.stamp(), stateOf(r))
		given = givenOf(next)
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Rows: []rowChange{{ID: id, Before: stateOf(r), After: next}}})
		return err
	})
	return given, done, err
}

// classifyNew asks the rules about new payments that are nothing yet: those of an import, or a
// payment in cash. It runs inside the transaction that made them; there is no undo, the import
// has its own.
func classifyNew(ctx context.Context, q *db.Queries, householdID int64, at string, isNew func(db.ListTransactionsBetweenRow) bool) error {
	list, err := listRules(ctx, q, householdID)
	if err != nil || len(list) == 0 {
		return err
	}
	all, err := rows(ctx, q, householdID)
	if err != nil {
		return err
	}
	var links []linkChange
	for _, r := range all {
		if r.SeriesID.Valid || r.SeriesSource.Valid || !isNew(r) {
			continue
		}
		if winner := decideSeries(list, r); winner != nil {
			links = append(links, linkChange{ID: r.ID, After: ruleLink(winner)})
		}
	}
	if err := applyLinks(ctx, q, householdID, links); err != nil {
		return err
	}
	book, err := loadTags(ctx, q, householdID)
	if err != nil {
		return err
	}
	if err := applyTags(ctx, q, tagChangesOf(list, all, book, isNew)); err != nil {
		return err
	}
	var changes []rowChange
	for _, r := range all {
		if r.CategoryID.Valid || r.TransferID.Valid || r.DebtID.Valid || r.Locked || r.Mirror || !isNew(r) {
			continue
		}
		if winner := decide(list, r); winner != nil {
			now := stateOf(r)
			changes = append(changes, rowChange{ID: r.ID, Before: now, After: byRule(winner, r, at, now)})
		}
	}
	if len(changes) == 0 {
		return nil
	}
	imported, err := q.ListImportedAccounts(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing imported accounts: %w", err)
	}
	return apply(ctx, q, householdID, complete(changes, all, imported, at))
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
			action, given, part := actionTransfer, sql.NullInt64{}, sql.NullString{}
			switch {
			case r.Debt != "":
				action, part = actionDebt, sql.NullString{String: r.Debt, Valid: true}
			case r.Transfer == "":
				if category == 0 {
					category = r.CategoryID
				}
				if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: category, HouseholdID: householdID}); err != nil {
					return notFound(err)
				}
				action, given = actionCategory, sql.NullInt64{Int64: category, Valid: true}
			}
			conditions, err := json.Marshal(r.Conditions)
			if err != nil {
				return fmt.Errorf("writing conditions: %w", err)
			}
			if _, err := q.CreateRule(ctx, db.CreateRuleParams{
				HouseholdID: householdID, Position: position, Enabled: true, Conditions: string(conditions),
				Action: action, CategoryID: given, DebtByReference: action == actionDebt, DebtPart: part,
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
