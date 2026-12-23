package service

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"

	"moneta/internal/rules"
	"moneta/internal/store"
	"moneta/internal/store/db"
)

// Tags are labels that cut across categories (spec §7.9). What a payment has of a tag is one `tagMark`:
// put there by people, put there by a rule, or taken off by people (and then no rule adds it again).

const (
	tagManual  = "manual"
	tagRule    = "rule"
	tagRemoved = "removed"

	maxTagName = 40
)

type Tags struct {
	store *store.Store
}

func NewTags(s *store.Store) *Tags { return &Tags{store: s} }

// TagFields are what people give a tag.
type TagFields struct {
	Name  string
	Color int64 // 1-8, a step of the palette
}

// TagLink is a tag on a payment, and who put it there.
type TagLink struct {
	ID   int64
	By   string // "manual" or "rule"
	Rule int64
}

// TagView is a tag with how much it is used and what it cost.
type TagView struct {
	db.Tag
	Payments int64 // how many have it
	Rules    int64 // how many rules add it
	Cost     int64 // what was spent less what came back
	From, To string
}

// ---- What a payment has ----

// tagMark is what a payment has of one tag. The names of the JSON fields never change: undos keep them.
type tagMark struct {
	State string `json:"state,omitempty"` // "", tagManual, tagRule or tagRemoved
	Rule  int64  `json:"rule,omitempty"`
}

func (m tagMark) on() bool { return m.State == tagManual || m.State == tagRule }

type tagChange struct {
	ID     int64   `json:"id"`
	Tag    int64   `json:"tag"`
	Before tagMark `json:"before"`
	After  tagMark `json:"after"`
}

// tagUndo is a deleted tag, with the payments that had it.
type tagUndo struct {
	Tag   db.Tag      `json:"tag"`
	Marks []tagChange `json:"marks"` // After is what the payment had
}

// tagBook is the marks of a household: payment, then tag.
type tagBook map[int64]map[int64]tagMark

func loadTags(ctx context.Context, q *db.Queries, householdID int64) (tagBook, error) {
	list, err := q.ListTransactionTags(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing tags of payments: %w", err)
	}
	book := tagBook{}
	for _, m := range list {
		if book[m.TransactionID] == nil {
			book[m.TransactionID] = map[int64]tagMark{}
		}
		book[m.TransactionID][m.TagID] = tagMark{State: m.State, Rule: m.RuleID.Int64}
	}
	return book, nil
}

// of is the tags a payment has.
func (b tagBook) of(payment int64) []TagLink {
	var out []TagLink
	for tag, m := range b[payment] {
		if m.on() {
			out = append(out, TagLink{ID: tag, By: m.State, Rule: m.Rule})
		}
	}
	slices.SortFunc(out, func(a, b TagLink) int { return cmp.Compare(a.ID, b.ID) })
	return out
}

func (b tagBook) attach(list []Transaction) {
	for i := range list {
		list[i].Tags = b.of(list[i].ID)
	}
}

func applyTags(ctx context.Context, q *db.Queries, changes []tagChange) error {
	for _, c := range changes {
		var err error
		if c.After.State == "" {
			err = q.DeleteTransactionTag(ctx, db.DeleteTransactionTagParams{TransactionID: c.ID, TagID: c.Tag})
		} else {
			err = q.PutTransactionTag(ctx, db.PutTransactionTagParams{
				TransactionID: c.ID, TagID: c.Tag, State: c.After.State, RuleID: nullInt(c.After.Rule),
			})
		}
		if err != nil {
			return fmt.Errorf("saving a tag of a payment: %w", err)
		}
	}
	return nil
}

// undoTags is what puts back the marks that are still as the change left them (rows changed since are left alone).
func undoTags(changes []tagChange, book tagBook) []tagChange {
	var back []tagChange
	for _, c := range changes {
		if book[c.ID][c.Tag] == c.After {
			back = append(back, tagChange{ID: c.ID, Tag: c.Tag, Before: c.After, After: c.Before})
		}
	}
	return back
}

// tagsOf reads the tags a rule adds.
func tagsOf(r db.Rule) []int64 {
	var ids []int64
	_ = json.Unmarshal([]byte(r.Tags), &ids) // written by us as a list of numbers
	return ids
}

func tagsJSON(ids []int64) string {
	if len(ids) == 0 {
		return "[]"
	}
	data, _ := json.Marshal(ids) // a list of numbers
	return string(data)
}

// tagChangesOf finds what the tags of the payments must be for the rules to be right. Every enabled rule that
// fits a payment adds its tags; the first one is the source. A tag that people put or took off stays as it
// is. A tag that a rule put there and no rule adds any more goes, unless the rule is only switched off.
// `only` limits it to some payments (nil: all of them).
func tagChangesOf(list []engineRule, all []db.ListTransactionsBetweenRow, book tagBook, only func(db.ListTransactionsBetweenRow) bool) []tagChange {
	enabled := map[int64]bool{}
	for _, r := range list {
		enabled[r.ID] = r.On
	}
	var out []tagChange
	for _, r := range all {
		if r.Mirror || (only != nil && !only(r)) {
			continue
		}
		want := map[int64]int64{} // tag → the rule that adds it
		for _, rule := range list {
			if !rule.On || len(rule.tags) == 0 || !rules.Fits(rule.Conditions, paymentOf(r)) {
				continue
			}
			for _, tag := range rule.tags {
				if _, ok := want[tag]; !ok {
					want[tag] = rule.ID
				}
			}
		}
		have := book[r.ID]
		var tags []int64
		for tag := range want {
			tags = append(tags, tag)
		}
		for tag := range have {
			tags = append(tags, tag)
		}
		slices.Sort(tags)
		for _, tag := range slices.Compact(tags) {
			cur := have[tag]
			by, wanted := want[tag]
			switch {
			case wanted && (cur.State == "" || cur.State == tagRule && cur.Rule != by):
				out = append(out, tagChange{ID: r.ID, Tag: tag, Before: cur, After: tagMark{State: tagRule, Rule: by}})
			case !wanted && cur.State == tagRule && (enabled[cur.Rule] || !slices.ContainsFunc(list, func(x engineRule) bool { return x.ID == cur.Rule })):
				out = append(out, tagChange{ID: r.ID, Tag: tag, Before: cur})
			}
		}
	}
	return out
}

// withDraft is the rules as they would stand with a draft in them: at `place` among the rules without
// `old`. A new one has the number -1.
func (d RuleDraft) withDraft(list []engineRule, old *db.Rule, place int) ([]engineRule, int64) {
	id := int64(-1)
	if old != nil {
		id = old.ID
	}
	self := engineRule{Rule: rules.Rule{ID: id, On: old == nil || old.Enabled, Conditions: d.Conditions}, tags: d.Tags}
	return slices.Insert(withoutRule(list, old), place, self), id
}

// tagMatches are the payments that a rule which only adds tags fits, as a preview shows them: those that
// get a tag (change), those that have the tags already (same) and those that lose a tag of this rule (lost).
func tagMatches(d RuleDraft, id int64, changes []tagChange, all []db.ListTransactionsBetweenRow) []Match {
	changed, lost := map[int64]bool{}, map[int64]bool{}
	for _, c := range changes {
		switch {
		case c.After.State == tagRule && c.After.Rule == id:
			changed[c.ID] = true
		case c.Before.State == tagRule && c.Before.Rule == id:
			lost[c.ID] = true
		}
	}
	var out []Match
	for _, r := range all {
		if r.Mirror {
			continue
		}
		group := ""
		switch {
		case changed[r.ID]:
			group = GroupChange
		case lost[r.ID]:
			group = GroupLost
		case rules.Fits(d.Conditions, paymentOf(r)):
			group = GroupSame
		default:
			continue
		}
		out = append(out, Match{Transaction: Transaction{ListTransactionsBetweenRow: r}, Group: group})
	}
	return out
}

// checkTags checks that the tags of a draft belong to the household.
func checkTags(ctx context.Context, q *db.Queries, householdID int64, ids []int64) error {
	for _, id := range ids {
		if _, err := q.GetTag(ctx, db.GetTagParams{ID: id, HouseholdID: householdID}); err != nil {
			return notFound(err)
		}
	}
	return nil
}

// ---- Tags themselves ----

func cleanTag(f TagFields) (TagFields, error) {
	f.Name = norm.NFC.String(strings.Join(strings.Fields(f.Name), " "))
	if f.Name == "" {
		return f, ErrNameRequired
	}
	if utf8.RuneCountInString(f.Name) > maxTagName || f.Color < 1 || f.Color > 8 {
		return f, ErrInvalidInput
	}
	return f, nil
}

// checkTagName refuses a name that another tag has, also when it differs only in accents or case.
func checkTagName(ctx context.Context, q *db.Queries, householdID, self int64, name string) error {
	list, err := q.ListTags(ctx, householdID)
	if err != nil {
		return fmt.Errorf("listing tags: %w", err)
	}
	if slices.ContainsFunc(list, func(t db.Tag) bool { return t.ID != self && fold(t.Name) == fold(name) }) {
		return ErrTagNameTaken
	}
	return nil
}

// byTag groups the payments by the tags they have.
func byTag(all []db.ListTransactionsBetweenRow, book tagBook) map[int64][]db.ListTransactionsBetweenRow {
	out := map[int64][]db.ListTransactionsBetweenRow{}
	for _, r := range all {
		for tag, m := range book[r.ID] {
			if m.on() {
				out[tag] = append(out[tag], r)
			}
		}
	}
	return out
}

// List returns the tags with how much they are used and what each cost.
func (s *Tags) List(ctx context.Context, user db.User) ([]TagView, error) {
	var out []TagView
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		list, err := q.ListTags(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing tags: %w", err)
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		categories, err := q.ListCategories(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing categories: %w", err)
		}
		book, err := loadTags(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		ruleRows, err := q.ListRules(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing rules: %w", err)
		}
		own := byTag(all, book)
		for _, tag := range list {
			view := TagView{Tag: tag, Payments: int64(len(own[tag.ID]))}
			var counted []db.ListTransactionsBetweenRow
			for _, r := range own[tag.ID] {
				if view.From == "" || r.BookedOn < view.From {
					view.From = r.BookedOn
				}
				view.To = max(view.To, r.BookedOn)
				if !r.TransferID.Valid {
					counted = append(counted, r)
				}
			}
			sum := Summarize(counted, categories)
			view.Cost = sum.Spent - sum.Income
			for _, r := range ruleRows {
				if slices.Contains(tagsOf(r), tag.ID) {
					view.Rules++
				}
			}
			out = append(out, view)
		}
		return nil
	})
	return out, err
}

// Create makes a tag.
func (s *Tags) Create(ctx context.Context, user db.User, f TagFields) (TagView, error) {
	f, err := cleanTag(f)
	if err != nil {
		return TagView{}, err
	}
	var tag db.Tag
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		if err := checkTagName(ctx, q, user.HouseholdID, 0, f.Name); err != nil {
			return err
		}
		tag, err = q.CreateTag(ctx, db.CreateTagParams{HouseholdID: user.HouseholdID, Name: f.Name, Color: f.Color})
		if err != nil {
			return fmt.Errorf("creating a tag: %w", err)
		}
		return nil
	})
	return TagView{Tag: tag}, err
}

// Update changes the name and the colour of a tag.
func (s *Tags) Update(ctx context.Context, user db.User, id int64, f TagFields) error {
	f, err := cleanTag(f)
	if err != nil {
		return err
	}
	return s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := q.GetTag(ctx, db.GetTagParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return notFound(err)
		}
		if err := checkTagName(ctx, q, user.HouseholdID, id, f.Name); err != nil {
			return err
		}
		if err := q.UpdateTag(ctx, db.UpdateTagParams{Name: f.Name, Color: f.Color, ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("saving a tag: %w", err)
		}
		return nil
	})
}

// Archive stops offering a tag (or offers it again). Its payments and its report stay.
func (s *Tags) Archive(ctx context.Context, user db.User, id int64, archived bool) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := q.GetTag(ctx, db.GetTagParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return notFound(err)
		}
		if err := q.SetTagArchived(ctx, db.SetTagArchivedParams{Archived: archived, ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("archiving a tag: %w", err)
		}
		return nil
	})
}

// Delete deletes a tag. Its payments stay. A rule that only added this tag goes too. Undo brings it all back.
func (s *Tags) Delete(ctx context.Context, user db.User, id int64) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		tag, err := q.GetTag(ctx, db.GetTagParams{ID: id, HouseholdID: user.HouseholdID})
		if err != nil {
			return notFound(err)
		}
		marks, err := q.ListTagMarks(ctx, id)
		if err != nil {
			return fmt.Errorf("listing the payments of a tag: %w", err)
		}
		gone := &tagUndo{Tag: tag}
		for _, m := range marks {
			gone.Marks = append(gone.Marks, tagChange{ID: m.TransactionID, Tag: id, After: tagMark{State: m.State, Rule: m.RuleID.Int64}})
		}
		before, err := q.ListRules(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing rules: %w", err)
		}
		for _, r := range before {
			ids := tagsOf(r)
			if !slices.Contains(ids, id) {
				continue
			}
			ids = slices.DeleteFunc(slices.Clone(ids), func(x int64) bool { return x == id })
			if r.Action == actionTags && len(ids) == 0 {
				if _, err := q.DeleteRule(ctx, db.DeleteRuleParams{ID: r.ID, HouseholdID: user.HouseholdID}); err != nil {
					return fmt.Errorf("deleting a rule: %w", err)
				}
				continue
			}
			if err := q.SetRuleTags(ctx, db.SetRuleTagsParams{Tags: tagsJSON(ids), ID: r.ID, HouseholdID: user.HouseholdID}); err != nil {
				return fmt.Errorf("saving a rule: %w", err)
			}
		}
		if _, err := q.DeleteTag(ctx, db.DeleteTagParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("deleting a tag: %w", err)
		}
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{WithRules: true, Rules: before, Tag: gone})
		return err
	})
	return done, err
}

// Set puts tags on payments, or takes them off, by hand: one change, one undo. A tag that is taken off is
// remembered: no rule adds it again.
func (s *Tags) Set(ctx context.Context, user db.User, ids []int64, payments []int64, on bool) (Done, error) {
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		for _, id := range ids {
			if _, err := q.GetTag(ctx, db.GetTagParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
				return notFound(err)
			}
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		known := byID(all)
		book, err := loadTags(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		next := tagMark{State: tagManual}
		if !on {
			next = tagMark{State: tagRemoved}
		}
		var changes []tagChange
		for _, payment := range slices.Compact(slices.Sorted(slices.Values(payments))) {
			r, ok := known[payment]
			if !ok {
				return ErrNotFound
			}
			if r.Mirror {
				return ErrAddedByMoneta
			}
			for _, id := range slices.Compact(slices.Sorted(slices.Values(ids))) {
				cur := book[payment][id]
				if cur == next || (!on && !cur.on()) {
					continue
				}
				changes = append(changes, tagChange{ID: payment, Tag: id, Before: cur, After: next})
			}
		}
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{Tags: changes})
		return err
	})
	return done, err
}

// ---- The report ----

// TagFilters say what a report is about.
type TagFilters struct {
	Period   string // "": all time; "2026": a year; "2026-07-03..2026-07-16": days
	Month    string // "2026-07": only this month of the period
	Category int64  // with the ones inside it
	Debts    bool   // only payments of debts
	None     bool   // only payments without a category
}

// MonthAmount is what a tag cost in a month.
type MonthAmount struct {
	Month  string
	Amount int64
}

// TagReport is what a tag cost.
type TagReport struct {
	Tag      TagView
	Years    []int // with payments, the newest first
	From, To string
	Spent    int64 // positive
	Back     int64 // positive
	Count    int64
	Parts    []Part
	Months   []MonthAmount
	Payments []Transaction
}

var (
	yearPattern  = regexp.MustCompile(`^\d{4}$`)
	dayPattern   = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`)
	monthPattern = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])$`)
)

// periodDays are the first and the last day of a period; empty for all time.
func periodDays(period string) (from, to string, err error) {
	parts := strings.Split(period, "..")
	switch {
	case period == "":
		return "", "", nil
	case yearPattern.MatchString(period):
		return period + "-01-01", period + "-12-31", nil
	case len(parts) == 2 && dayPattern.MatchString(parts[0]) && dayPattern.MatchString(parts[1]) && parts[0] <= parts[1]:
		return parts[0], parts[1], nil
	}
	return "", "", ErrInvalidInput
}

// monthsBetween is every month from one day to another, with both of them.
func monthsBetween(from, to string) []string {
	month, err := time.Parse("2006-01", from[:7])
	if err != nil {
		return nil
	}
	var out []string
	for ; month.Format("2006-01") <= to[:7]; month = month.AddDate(0, 1, 0) {
		out = append(out, month.Format("2006-01"))
	}
	return out
}

// Report adds up what a tag cost. Transfers are left out; payments of debts count.
func (s *Tags) Report(ctx context.Context, user db.User, id int64, f TagFilters) (TagReport, error) {
	var out TagReport
	fromDay, toDay, err := periodDays(f.Period)
	if err != nil || (f.Month != "" && !monthPattern.MatchString(f.Month)) {
		return out, ErrInvalidInput
	}
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		tag, err := q.GetTag(ctx, db.GetTagParams{ID: id, HouseholdID: user.HouseholdID})
		if err != nil {
			return notFound(err)
		}
		all, err := rows(ctx, q, user.HouseholdID, -1)
		if err != nil {
			return err
		}
		categories, err := q.ListCategories(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing categories: %w", err)
		}
		book, err := loadTags(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		own := byTag(all, book)[id]
		slices.SortFunc(own, func(a, b db.ListTransactionsBetweenRow) int {
			return cmp.Or(cmp.Compare(b.BookedOn, a.BookedOn), cmp.Compare(b.ID, a.ID))
		})
		out.Tag = TagView{Tag: tag, Payments: int64(len(own))}
		for _, r := range own {
			if y, err := strconv.Atoi(r.BookedOn[:4]); err == nil && !slices.Contains(out.Years, y) {
				out.Years = append(out.Years, y)
			}
		}
		parentOf := map[int64]int64{}
		for _, c := range categories {
			parentOf[c.ID] = c.ParentID.Int64
		}
		isOf := func(r db.ListTransactionsBetweenRow) bool {
			plain := !r.TransferID.Valid && !r.DebtID.Valid
			switch {
			case f.Debts:
				return r.DebtID.Valid && !r.TransferID.Valid
			case f.None:
				return plain && !r.CategoryID.Valid
			case f.Category != 0:
				c := r.CategoryID.Int64
				return plain && (c == f.Category || parentOf[c] == f.Category)
			}
			return true
		}
		inMonth := func(r db.ListTransactionsBetweenRow) bool {
			return f.Month == "" || strings.HasPrefix(r.BookedOn, f.Month)
		}
		var inPeriod, chosen []db.ListTransactionsBetweenRow
		for _, r := range own {
			if fromDay == "" || (r.BookedOn >= fromDay && r.BookedOn <= toDay) {
				inPeriod = append(inPeriod, r)
				if inMonth(r) {
					chosen = append(chosen, r)
				}
			}
		}
		if len(inPeriod) > 0 {
			out.To, out.From = inPeriod[0].BookedOn, inPeriod[len(inPeriod)-1].BookedOn
			for _, m := range monthsBetween(out.From, out.To) {
				var sum int64
				for _, r := range inPeriod {
					if !r.TransferID.Valid && isOf(r) && strings.HasPrefix(r.BookedOn, m) {
						sum -= r.Amount - r.Fee
					}
				}
				out.Months = append(out.Months, MonthAmount{Month: m, Amount: sum})
			}
		}
		sum := Summarize(chosen, categories)
		out.Spent, out.Back, out.Parts = sum.Spent, sum.Income, sum.Parts
		for _, r := range chosen {
			if !r.TransferID.Valid {
				out.Count++
			}
			if isOf(r) {
				out.Payments = append(out.Payments, Transaction{ListTransactionsBetweenRow: r})
			}
		}
		book.attach(out.Payments)
		return nil
	})
	return out, err
}

// ---- What saving, deleting and undoing a rule do with tags ----

// ownTagChanges keeps what one rule does: the tags it puts and the tags it no longer puts.
func ownTagChanges(changes []tagChange, rule int64) []tagChange {
	return slices.DeleteFunc(slices.Clone(changes), func(c tagChange) bool {
		puts := c.After.State == tagRule && c.After.Rule == rule
		took := c.Before.State == tagRule && c.Before.Rule == rule
		return !puts && !took
	})
}

// taggedBy is the payments that get a tag from the rule of a preview.
func taggedBy(changes []tagChange) []int64 {
	var out []int64
	for _, c := range changes {
		if c.After.State == tagRule && !slices.Contains(out, c.ID) {
			out = append(out, c.ID)
		}
	}
	return out
}

// tagChangesFor is what saving does with tags: the payments people left out keep theirs, and a new rule (-1 in
// the plan) has its number now.
func tagChangesFor(changes []tagChange, rule int64, except []int64) []tagChange {
	var out []tagChange
	for _, c := range changes {
		if slices.Contains(except, c.ID) {
			continue
		}
		if c.After.State == tagRule && c.After.Rule == -1 {
			c.After.Rule = rule
		}
		out = append(out, c)
	}
	return out
}

// paymentsOf counts the payments that changes touch.
func paymentsOf(changes []tagChange) int {
	seen := map[int64]bool{}
	for _, c := range changes {
		seen[c.ID] = true
	}
	return len(seen)
}

// tagsOfDeleted is what happens to the tags a rule put when it is deleted: they stay as if people had put them,
// or, with `clear`, go to the other rules.
func tagsOfDeleted(id int64, others []engineRule, all []db.ListTransactionsBetweenRow, book tagBook, clear bool) []tagChange {
	if clear {
		return slices.DeleteFunc(tagChangesOf(others, all, book, nil), func(c tagChange) bool {
			return c.Before.State != tagRule || c.Before.Rule != id
		})
	}
	var out []tagChange
	for payment, marks := range book {
		for tag, m := range marks {
			if m.State == tagRule && m.Rule == id {
				out = append(out, tagChange{ID: payment, Tag: tag, Before: m, After: tagMark{State: tagManual}})
			}
		}
	}
	slices.SortFunc(out, func(a, b tagChange) int { return cmp.Or(cmp.Compare(a.ID, b.ID), cmp.Compare(a.Tag, b.Tag)) })
	return out
}

// putTag brings a deleted tag back with the payments that had it (those that still exist).
func putTag(ctx context.Context, q *db.Queries, householdID int64, u tagUndo, now map[int64]db.ListTransactionsBetweenRow) error {
	if u.Tag.HouseholdID != householdID {
		return ErrInvalidInput
	}
	if err := checkTagName(ctx, q, householdID, u.Tag.ID, u.Tag.Name); err != nil {
		return err
	}
	if err := q.PutTag(ctx, db.PutTagParams{
		ID: u.Tag.ID, HouseholdID: householdID, Name: u.Tag.Name, Color: u.Tag.Color, Archived: u.Tag.Archived, CreatedAt: u.Tag.CreatedAt,
	}); err != nil {
		return fmt.Errorf("putting a tag back: %w", err)
	}
	var marks []tagChange
	for _, c := range u.Marks {
		if _, ok := now[c.ID]; ok {
			marks = append(marks, c)
		}
	}
	return applyTags(ctx, q, marks)
}
