package service

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode"

	"moneta/internal/rules"
	"moneta/internal/store/db"
)

// Rule suggestions (spec §7.10): what people set by hand for the same payments again and again.

const (
	// suggestAfter is how many payments set by hand with the same words and the same result make a suggestion.
	suggestAfter = 3
	// suggestShare is how much of the payments with the same words (in per cent) must have the result.
	suggestShare = 75
)

// RuleSuggestion is a rule that would do what people do by hand.
type RuleSuggestion struct {
	Key     string // what it looks for and gives: a dismissed one is never offered again
	Words   string // what it looks for in the statement
	Draft   RuleDraft
	Payment int64 // the newest of the payments it is made from
	ByHand  int   // how many were chosen by hand
	Changes int   // how many others would get the same now
}

// chunkOf is the longest run of words without digits: "SHOP 1234 RIGA CENTRE" is "RIGA CENTRE".
func chunkOf(text string) string {
	var best, run []string
	flush := func() {
		if len(strings.Join(run, " ")) > len(strings.Join(best, " ")) {
			best = run
		}
		run = nil
	}
	for _, w := range strings.Fields(text) {
		if strings.IndexFunc(w, unicode.IsDigit) >= 0 {
			flush()
			continue
		}
		run = append(run, w)
	}
	flush()
	return strings.Join(best, " ")
}

// handResult is what people chose for a payment by hand: "c3" a category, "d2" a debt. "": nothing,
// or not by hand. Transfers are not suggested: the wizard cannot start from one.
func handResult(r db.ListTransactionsBetweenRow) string {
	st := stateOf(r)
	if !st.Locked || st.Source.String != sourceManual || r.Mirror || st.NotTransfer {
		return ""
	}
	switch {
	case st.Transfer.Valid:
		return ""
	case st.Debt != 0:
		return fmt.Sprintf("d%d", st.Debt)
	case st.Category.Valid:
		return fmt.Sprintf("c%d", st.Category.Int64)
	}
	return ""
}

// draftOf is the rule that gives a result to the payments with some words.
func draftOf(place, words, result string) (RuleDraft, bool) {
	var id int64
	if _, err := fmt.Sscanf(result[1:], "%d", &id); err != nil {
		return RuleDraft{}, false
	}
	d := RuleDraft{Conditions: text(place, words)}
	switch result[0] {
	case 'c':
		d.Category = id
	case 'd':
		d.Debt = &DebtResult{ID: id, Part: "both"}
	default:
		return RuleDraft{}, false
	}
	return d, true
}

// gives tells whether a rule gives what a draft gives.
func gives(r db.Rule, d RuleDraft) bool {
	if d.Debt != nil {
		return r.Action == actionDebt && (r.DebtByReference || r.DebtID.Int64 == d.Debt.ID)
	}
	return r.Action == actionCategory && r.CategoryID.Int64 == d.Category
}

// ruleSuggestions finds the patterns among the payments set by hand: the same words (the longest part of
// the name without digits, or else of the description) at least suggestAfter times with the same
// result, which is at least suggestShare per cent of those with the same words. Those that a rule gives
// already, and those that people dismissed, are left out. The newest payment of a suggestion is the one
// a rule is made from; its changes are worked out the way the preview does.
func ruleSuggestions(ctx context.Context, q *db.Queries, householdID int64) ([]RuleSuggestion, error) {
	dismissed, err := q.ListRulesDismissed(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("listing dismissed suggestions: %w", err)
	}
	all, err := rows(ctx, q, householdID, -1)
	if err != nil {
		return nil, err
	}
	list, err := listRules(ctx, q, householdID)
	if err != nil {
		return nil, err
	}
	type group struct {
		place, words string
		results      map[string]int
		newest       map[string]db.ListTransactionsBetweenRow
		total        int
	}
	groups := map[string]*group{}
	var order []string // as the payments come: the newest first
	for _, r := range all {
		result := handResult(r)
		if result == "" {
			continue
		}
		place, words := rules.PlaceWho, chunkOf(r.Counterparty)
		if words == "" {
			place, words = rules.PlaceDescription, chunkOf(r.Description)
		}
		if words == "" {
			continue
		}
		key := place + ":" + rules.Fold(words)
		g := groups[key]
		if g == nil {
			g = &group{place: place, words: words, results: map[string]int{}, newest: map[string]db.ListTransactionsBetweenRow{}}
			groups[key], order = g, append(order, key)
		}
		g.results[result]++
		g.total++
		if _, ok := g.newest[result]; !ok {
			g.newest[result] = r
		}
	}
	var out []RuleSuggestion
	for _, key := range order {
		g := groups[key]
		result, n := "", 0
		for res, count := range g.results {
			if count > n || (count == n && res < result) {
				result, n = res, count
			}
		}
		if n < suggestAfter || n*100 < g.total*suggestShare {
			continue
		}
		id := key + ":" + result
		if slices.Contains(dismissed, id) {
			continue
		}
		draft, ok := draftOf(g.place, g.words, result)
		if !ok {
			continue
		}
		newest := g.newest[result]
		if winner := decide(list, newest); winner != nil && gives(winner.row, draft) {
			continue
		}
		if draft, err = draft.clean(true); err != nil {
			continue
		}
		if err := checkResult(ctx, q, householdID, draft); err != nil {
			continue // a category, account or debt that is gone
		}
		p, err := makePlan(ctx, q, householdID, draft, nil, -1, 0)
		if err != nil {
			return nil, err
		}
		changes := 0
		for _, m := range p.matches {
			if m.Group == GroupChange {
				changes++
			}
		}
		out = append(out, RuleSuggestion{Key: id, Words: "“" + g.words + "”", Draft: draft, Payment: newest.ID, ByHand: n, Changes: changes})
	}
	slices.SortStableFunc(out, func(a, b RuleSuggestion) int { return cmp.Compare(b.ByHand, a.ByHand) })
	return out, nil
}

// Suggestions returns the rules that people could make.
func (s *Rules) Suggestions(ctx context.Context, user db.User) ([]RuleSuggestion, error) {
	var out []RuleSuggestion
	err := s.store.Tx(ctx, func(q *db.Queries) (err error) {
		out, err = ruleSuggestions(ctx, q, user.HouseholdID)
		return err
	})
	return out, err
}

// DismissSuggestion says that a suggestion is not wanted: it is never offered again, until the undo.
func (s *Rules) DismissSuggestion(ctx context.Context, user db.User, key string) (Done, error) {
	key = strings.TrimSpace(key)
	if key == "" || len(key) > 300 {
		return Done{}, ErrInvalidInput
	}
	var done Done
	err := s.store.Tx(ctx, func(q *db.Queries) (err error) {
		if err = q.AddRulesDismissed(ctx, db.AddRulesDismissedParams{HouseholdID: user.HouseholdID, Key: key}); err != nil {
			return fmt.Errorf("dismissing a suggestion: %w", err)
		}
		done.Changed, done.Undo, err = finish(ctx, q, user.HouseholdID, undoData{RuleDismissal: key})
		return err
	})
	return done, err
}
