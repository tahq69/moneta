package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"moneta/internal/packs"
	"moneta/internal/store"
	"moneta/internal/store/db"

	"golang.org/x/text/unicode/norm"
)

// Categories are the categories of a household (spec §6.4, §6.5, §10.4).
type Categories struct{ store *store.Store }

func NewCategories(s *store.Store) *Categories { return &Categories{store: s} }

var (
	CategoryKinds = []string{"spending", "income"}
	// TaxRules says what payments of a spending category are for the tax refund (spec §7.11).
	TaxRules = []string{"health", "learning", "donation", "pension", "life", "ask"}
)

const maxCategoryName = 40

// Names are the names of a category; at least one is filled in.
type Names struct{ En, Lv, Ru string }

func (n Names) list() []string { return []string{n.En, n.Lv, n.Ru} }

// Category is a category with how many payments and rules it has.
type Category struct {
	db.Category
	Payments int64
	Rules    int64
}

// Names returns the names of the category.
func (c Category) Names() Names { return Names{c.NameEn, c.NameLv, c.NameRu} }

// List returns the categories of the household and the ids of those chosen by hand last, the
// newest first.
func (s *Categories) List(ctx context.Context, user db.User) (categories []Category, recent []int64, err error) {
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		if err := seedCategories(ctx, q, user.HouseholdID); err != nil {
			return err
		}
		rows, err := q.ListCategories(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing categories: %w", err)
		}
		counts, err := paymentCounts(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		ruleCounts, err := ruleCounts(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		for _, row := range rows {
			categories = append(categories, Category{Category: row, Payments: counts[row.ID], Rules: ruleCounts[row.ID]})
		}
		used, err := q.RecentCategories(ctx, db.RecentCategoriesParams{HouseholdID: user.HouseholdID, Most: user.RecentCategories})
		if err != nil {
			return fmt.Errorf("listing recent categories: %w", err)
		}
		for _, id := range used {
			recent = append(recent, id.Int64)
		}
		return nil
	})
	return categories, recent, err
}

func paymentCounts(ctx context.Context, q *db.Queries, householdID int64) (map[int64]int64, error) {
	rows, err := q.CountPaymentsByCategory(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("counting payments: %w", err)
	}
	counts := map[int64]int64{}
	for _, r := range rows {
		counts[r.CategoryID.Int64] = r.Payments
	}
	return counts, nil
}

func ruleCounts(ctx context.Context, q *db.Queries, householdID int64) (map[int64]int64, error) {
	rows, err := q.CountRulesByCategory(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("counting rules: %w", err)
	}
	counts := map[int64]int64{}
	for _, r := range rows {
		counts[r.CategoryID.Int64] = r.Rules
	}
	return counts, nil
}

// seedCategories gives a household the ready-made categories, once: those it deletes stay
// deleted.
func seedCategories(ctx context.Context, q *db.Queries, householdID int64) error {
	seeded, err := q.CategoriesSeeded(ctx, householdID)
	if err != nil {
		return fmt.Errorf("checking the categories: %w", err)
	}
	if seeded {
		return nil
	}
	for _, kind := range CategoryKinds {
		for _, top := range packs.Categories()[kind] {
			parent, err := createSeed(ctx, q, householdID, kind, top, sql.NullInt64{}, top.Color)
			if err != nil {
				return err
			}
			for _, child := range top.Inside {
				if _, err := createSeed(ctx, q, householdID, kind, child, sql.NullInt64{Int64: parent, Valid: true}, top.Color); err != nil {
					return err
				}
			}
		}
	}
	if err := q.SetCategoriesSeeded(ctx, householdID); err != nil {
		return fmt.Errorf("marking the categories: %w", err)
	}
	return nil
}

func createSeed(ctx context.Context, q *db.Queries, householdID int64, kind string, c packs.Category, parent sql.NullInt64, color int64) (int64, error) {
	row, err := q.CreateCategory(ctx, db.CreateCategoryParams{
		HouseholdID: householdID, ParentID: parent, Kind: kind,
		NameEn: c.Names["en"], NameLv: c.Names["lv"], NameRu: c.Names["ru"],
		Icon: c.Icon, Color: color, Tax: sql.NullString{String: c.Tax, Valid: c.Tax != ""},
		SeedKey: sql.NullString{String: c.Key, Valid: true},
	})
	if err != nil {
		return 0, fmt.Errorf("adding the category %s: %w", c.Key, err)
	}
	return row.ID, putLast(ctx, q, householdID, row.ID)
}

func putLast(ctx context.Context, q *db.Queries, householdID, id int64) error {
	if err := q.PutCategoryLast(ctx, db.PutCategoryLastParams{ID: id, HouseholdID: householdID}); err != nil {
		return fmt.Errorf("placing the category: %w", err)
	}
	return nil
}

// Move puts a category at another place, from 0, among those of its kind inside the same
// category, or among the main ones. The household has one order.
func (s *Categories) Move(ctx context.Context, user db.User, id int64, to int) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		all, err := q.ListCategories(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing categories: %w", err)
		}
		i := slices.IndexFunc(all, func(c db.Category) bool { return c.ID == id })
		if i < 0 {
			return ErrNotFound
		}
		moved := all[i]
		beside := slices.DeleteFunc(all, func(c db.Category) bool { return c.Kind != moved.Kind || c.ParentID != moved.ParentID })
		// They share out the positions they had, so the others stay where they are.
		positions := make([]int64, len(beside))
		for i, c := range beside {
			positions[i] = c.Position
		}
		beside = slices.DeleteFunc(beside, func(c db.Category) bool { return c.ID == id })
		beside = slices.Insert(beside, min(max(to, 0), len(beside)), moved)
		for i, c := range beside {
			err := q.SetCategoryPosition(ctx, db.SetCategoryPositionParams{Position: positions[i], ID: c.ID, HouseholdID: user.HouseholdID})
			if err != nil {
				return fmt.Errorf("ordering categories: %w", err)
			}
		}
		return nil
	})
}

// CategoryInput is what the category form sends. The kind is chosen once, when it is made.
type CategoryInput struct {
	Names  Names
	Kind   string
	Parent int64 // 0: at the top
	Icon   string
	Color  int64  // a child takes the colour of its parent
	Tax    string // spending only; empty: nothing
}

func (in CategoryInput) clean() (CategoryInput, error) {
	for _, name := range []*string{&in.Names.En, &in.Names.Lv, &in.Names.Ru} {
		*name = norm.NFC.String(strings.TrimSpace(*name))
		if utf8.RuneCountInString(*name) > maxCategoryName {
			return in, ErrInvalidInput
		}
	}
	if in.Names == (Names{}) {
		return in, ErrNameRequired
	}
	if !slices.Contains(CategoryKinds, in.Kind) || in.Icon == "" || in.Color < 1 || in.Color > 8 {
		return in, ErrInvalidInput
	}
	if in.Tax != "" && (in.Kind != "spending" || !slices.Contains(TaxRules, in.Tax)) {
		return in, ErrInvalidInput
	}
	return in, nil
}

// Create adds a category of the household's own.
func (s *Categories) Create(ctx context.Context, user db.User, in CategoryInput) (Category, error) {
	return s.save(ctx, user, 0, in)
}

// Update changes a category. Its children follow its colour.
func (s *Categories) Update(ctx context.Context, user db.User, id int64, in CategoryInput) (Category, error) {
	return s.save(ctx, user, id, in)
}

func (s *Categories) save(ctx context.Context, user db.User, id int64, in CategoryInput) (Category, error) {
	in, err := in.clean()
	if err != nil {
		return Category{}, err
	}
	var out Category
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		all, err := q.ListCategories(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing categories: %w", err)
		}
		if id != 0 {
			i := slices.IndexFunc(all, func(c db.Category) bool { return c.ID == id })
			if i < 0 {
				return ErrNotFound
			}
			if all[i].Kind != in.Kind {
				return ErrInvalidInput // changing it would turn past months around
			}
		}
		parent := sql.NullInt64{}
		if in.Parent != 0 {
			i := slices.IndexFunc(all, func(c db.Category) bool { return c.ID == in.Parent })
			if i < 0 {
				return ErrNotFound
			}
			p := all[i]
			// Two levels: the parent is at the top and of the same kind, and this one has no children.
			hasChildren := id != 0 && slices.ContainsFunc(all, func(c db.Category) bool { return c.ParentID.Int64 == id })
			if p.ID == id || p.ParentID.Valid || p.Kind != in.Kind || hasChildren {
				return ErrInvalidInput
			}
			parent = sql.NullInt64{Int64: p.ID, Valid: true}
			in.Color = p.Color
		}
		if nameTaken(all, id, parent, in) {
			return ErrCategoryNameTaken
		}
		tax := sql.NullString{String: in.Tax, Valid: in.Tax != ""}
		// A new one, and one that moves into or out of another, goes to the end.
		last := id == 0 || slices.ContainsFunc(all, func(c db.Category) bool { return c.ID == id && c.ParentID != parent })
		var row db.Category
		if id == 0 {
			row, err = q.CreateCategory(ctx, db.CreateCategoryParams{
				HouseholdID: user.HouseholdID, ParentID: parent, Kind: in.Kind,
				NameEn: in.Names.En, NameLv: in.Names.Lv, NameRu: in.Names.Ru, Icon: in.Icon, Color: in.Color, Tax: tax,
			})
		} else {
			row, err = q.UpdateCategory(ctx, db.UpdateCategoryParams{
				ParentID: parent, NameEn: in.Names.En, NameLv: in.Names.Lv, NameRu: in.Names.Ru,
				Icon: in.Icon, Color: in.Color, Tax: tax, ID: id, HouseholdID: user.HouseholdID,
			})
			if err == nil {
				err = q.SetChildrenColor(ctx, db.SetChildrenColorParams{
					Color: in.Color, ParentID: sql.NullInt64{Int64: id, Valid: true}, HouseholdID: user.HouseholdID,
				})
			}
		}
		if err != nil {
			return fmt.Errorf("saving the category: %w", err)
		}
		if last {
			if err := putLast(ctx, q, user.HouseholdID, row.ID); err != nil {
				return err
			}
		}
		counts, err := paymentCounts(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		rules, err := ruleCounts(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		out = Category{Category: row, Payments: counts[row.ID], Rules: rules[row.ID]}
		return nil
	})
	return out, err
}

// nameTaken tells whether another category in the same place has one of the names in the same
// language. Letter case does not count, in any alphabet.
func nameTaken(all []db.Category, id int64, parent sql.NullInt64, in CategoryInput) bool {
	return slices.ContainsFunc(all, func(c db.Category) bool {
		if c.ID == id || c.ParentID != parent || c.Kind != in.Kind {
			return false
		}
		theirs := Category{Category: c}.Names().list()
		for i, name := range in.Names.list() {
			if name != "" && strings.EqualFold(name, theirs[i]) {
				return true
			}
		}
		return false
	})
}

// Delete removes a category. One with others inside cannot be deleted until they are moved or
// deleted; the payments and rules of one that is used go to the category `to`, which is needed
// then.
func (s *Categories) Delete(ctx context.Context, user db.User, id, to int64) error {
	return s.store.Tx(ctx, func(q *db.Queries) error {
		if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return notFound(err)
		}
		children, err := q.CountChildren(ctx, db.CountChildrenParams{
			ParentID: sql.NullInt64{Int64: id, Valid: true}, HouseholdID: user.HouseholdID,
		})
		if err != nil {
			return fmt.Errorf("counting children: %w", err)
		}
		if children > 0 {
			return ErrCategoryHasChildren
		}
		counts, err := paymentCounts(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		rules, err := ruleCounts(ctx, q, user.HouseholdID)
		if err != nil {
			return err
		}
		switch {
		case to == id:
			return ErrInvalidInput
		case to != 0:
			if _, err := q.GetCategory(ctx, db.GetCategoryParams{ID: to, HouseholdID: user.HouseholdID}); err != nil {
				return notFound(err)
			}
			from, into := sql.NullInt64{Int64: id, Valid: true}, sql.NullInt64{Int64: to, Valid: true}
			err := q.MoveCategoryPayments(ctx, db.MoveCategoryPaymentsParams{ToID: into, FromID: from, HouseholdID: user.HouseholdID})
			if err != nil {
				return fmt.Errorf("moving payments: %w", err)
			}
			err = q.MoveCategoryRules(ctx, db.MoveCategoryRulesParams{ToID: into, FromID: from, HouseholdID: user.HouseholdID})
			if err != nil {
				return fmt.Errorf("moving rules: %w", err)
			}
		case counts[id] > 0 || rules[id] > 0:
			return ErrCategoryInUse
		}
		if _, err := q.DeleteCategory(ctx, db.DeleteCategoryParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("deleting the category: %w", err)
		}
		return nil
	})
}

// notFound turns a missing row into ErrNotFound.
func notFound(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	return err
}
