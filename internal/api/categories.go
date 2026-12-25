package api

import (
	"context"
	"net/http"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// Names are the names of a category in each language; at least one is there.
type Names struct {
	En string `json:"en,omitempty" maxLength:"40"`
	Lv string `json:"lv,omitempty" maxLength:"40"`
	Ru string `json:"ru,omitempty" maxLength:"40"`
}

// CategoryFields is what the category form sends.
type CategoryFields struct {
	Names  Names  `json:"names"`
	Kind   string `json:"kind" enum:"spending,income" doc:"Chosen when it is made; it cannot change"`
	Parent int64  `json:"parent,omitempty" doc:"The category it is inside; missing at the top"`
	Icon   string `json:"icon" minLength:"1" maxLength:"30"`
	Color  int64  `json:"color" minimum:"1" maximum:"8" doc:"One of the eight series colours; one inside another takes its parent's"`
	Tax    string `json:"tax,omitempty" enum:"health,learning,donation,pension,life,ask" doc:"Spending only: what its payments are for the tax refund"`
}

func categoryInput(f CategoryFields) service.CategoryInput {
	return service.CategoryInput{
		Names: service.Names{En: f.Names.En, Lv: f.Names.Lv, Ru: f.Names.Ru},
		Kind:  f.Kind, Parent: f.Parent, Icon: f.Icon, Color: f.Color, Tax: f.Tax,
	}
}

type Category struct {
	CategoryFields
	ID       int64  `json:"id"`
	Payments int64  `json:"payments" doc:"How many payments have it"`
	Rules    int64  `json:"rules" doc:"How many rules give it"`
	Ready    string `json:"ready,omitempty" doc:"Ready-made: which one it is, such as cash-not-recorded"`
}

func toCategory(c service.Category) Category {
	return Category{
		ID: c.ID, Payments: c.Payments, Rules: c.Rules, Ready: c.SeedKey.String,
		CategoryFields: CategoryFields{
			Names: Names{En: c.NameEn, Lv: c.NameLv, Ru: c.NameRu},
			Kind:  c.Kind, Parent: c.ParentID.Int64, Icon: c.Icon, Color: c.Color, Tax: c.Tax.String,
		},
	}
}

type CategoriesOutput struct {
	Body struct {
		Categories []Category `json:"categories" nullable:"false"`
		Recent     []int64    `json:"recent" nullable:"false" doc:"The categories chosen by hand last, the newest first"`
	}
}

type CategoryOutput struct {
	Body Category
}

type CategoryPath struct {
	ID int64 `path:"id"`
}

func registerCategories(a huma.API, d Deps) {
	tags := []string{"categories"}

	huma.Register(a, huma.Operation{
		OperationID: "list-categories",
		Method:      http.MethodGet,
		Path:        "/api/categories",
		Summary:     "The categories of the household, with the ready-made ones the first time",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*CategoriesOutput, error) {
		categories, recent, err := d.Categories.List(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := &CategoriesOutput{}
		out.Body.Categories = make([]Category, len(categories))
		for i, c := range categories {
			out.Body.Categories[i] = toCategory(c)
		}
		out.Body.Recent = append([]int64{}, recent...)
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-category",
		Method:        http.MethodPost,
		Path:          "/api/categories",
		Summary:       "Add a category",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct{ Body CategoryFields }) (*CategoryOutput, error) {
		return categoryOutput(d.Categories.Create(ctx, mustUser(ctx), categoryInput(in.Body)))
	})

	huma.Register(a, huma.Operation{
		OperationID: "update-category",
		Method:      http.MethodPut,
		Path:        "/api/categories/{id}",
		Summary:     "Change a category; the ones inside take its colour",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		CategoryPath
		Body CategoryFields
	},
	) (*CategoryOutput, error) {
		return categoryOutput(d.Categories.Update(ctx, mustUser(ctx), in.ID, categoryInput(in.Body)))
	})

	huma.Register(a, huma.Operation{
		OperationID:   "move-category",
		Method:        http.MethodPut,
		Path:          "/api/categories/{id}/position",
		Summary:       "Put a category at another place among those beside it",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		CategoryPath
		Body struct {
			Position int `json:"position" minimum:"0" doc:"From 0, among those of its kind inside the same category"`
		}
	},
	) (*struct{}, error) {
		return nil, d.Categories.Move(ctx, mustUser(ctx), in.ID, in.Body.Position)
	})

	huma.Register(a, huma.Operation{
		OperationID:   "delete-category",
		Method:        http.MethodDelete,
		Path:          "/api/categories/{id}",
		Summary:       "Delete a category; its payments go to another one",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		CategoryPath
		To int64 `query:"to" doc:"Where its payments go; needed when it has any"`
	},
	) (*struct{}, error) {
		return nil, d.Categories.Delete(ctx, mustUser(ctx), in.ID, in.To)
	})
}

func categoryOutput(c service.Category, err error) (*CategoryOutput, error) {
	if err != nil {
		return nil, err
	}
	return &CategoryOutput{Body: toCategory(c)}, nil
}
