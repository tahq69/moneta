package api

import (
	"context"
	"net/http"
	"strconv"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// Tag is a label for payments, with how much it is used and what it cost.
type Tag struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Color    int64  `json:"color" minimum:"1" maximum:"8" doc:"A step of the palette"`
	Archived bool   `json:"archived,omitempty" doc:"Not offered any more; its payments and its report stay"`
	Payments int64  `json:"payments" doc:"How many payments have it"`
	Rules    int64  `json:"rules" doc:"How many rules add it"`
	Cost     int64  `json:"cost" doc:"Cents: what was spent less what came back"`
	From     string `json:"from,omitempty" format:"date" doc:"The day of its first payment"`
	To       string `json:"to,omitempty" format:"date" doc:"The day of its last payment"`
}

func toTag(t service.TagView) Tag {
	return Tag{
		ID: t.ID, Name: t.Name, Color: t.Color, Archived: t.Archived, Payments: t.Payments, Rules: t.Rules,
		Cost: t.Cost, From: t.From, To: t.To,
	}
}

// TagFields are what people give a tag.
type TagFields struct {
	Name  string `json:"name" maxLength:"40"`
	Color int64  `json:"color" minimum:"1" maximum:"8" doc:"A step of the palette"`
}

// TagLink is a tag on a payment, and who put it there.
type TagLink struct {
	ID   int64  `json:"id"`
	By   string `json:"by" enum:"manual,rule"`
	Rule int64  `json:"rule,omitempty" doc:"The rule that put it there"`
}

func toTagLinks(list []service.TagLink) []TagLink {
	out := make([]TagLink, len(list))
	for i, l := range list {
		out[i] = TagLink{ID: l.ID, By: l.By, Rule: l.Rule}
	}
	return out
}

// MonthAmount is what a tag cost in a month.
type MonthAmount struct {
	Month  string `json:"month" pattern:"^\\d{4}-\\d{2}$"`
	Amount int64  `json:"amount" doc:"Cents, positive: spent less what came back"`
}

// TagReport is what a tag cost.
type TagReport struct {
	Tag      Tag           `json:"tag"`
	Years    []int         `json:"years" nullable:"false" doc:"The years that have payments, the newest first"`
	From     string        `json:"from,omitempty" format:"date" doc:"The first payment in the period"`
	To       string        `json:"to,omitempty" format:"date" doc:"The last payment in the period"`
	Spent    int64         `json:"spent" doc:"Cents, positive"`
	Back     int64         `json:"back" doc:"Cents, positive: refunds and returned deposits"`
	Count    int64         `json:"count" doc:"How many payments are counted"`
	Parts    []Part        `json:"parts" nullable:"false" doc:"By category, the largest first"`
	Months   []MonthAmount `json:"months" nullable:"false" doc:"Every month from the first payment to the last"`
	Payments []Transaction `json:"payments" nullable:"false" doc:"The newest first; transfers are there but not counted"`
}

func toTagReport(r service.TagReport) TagReport {
	out := TagReport{
		Tag: toTag(r.Tag), Years: append([]int{}, r.Years...), From: r.From, To: r.To, Spent: r.Spent, Back: r.Back, Count: r.Count,
		Parts: toParts(r.Parts), Months: make([]MonthAmount, len(r.Months)), Payments: toTransactions(r.Payments),
	}
	for i, m := range r.Months {
		out.Months[i] = MonthAmount{Month: m.Month, Amount: m.Amount}
	}
	return out
}

type TagPath struct {
	ID int64 `path:"id"`
}

type TagReportInput struct {
	ID       int64  `path:"id"`
	Period   string `query:"period" pattern:"^(\\d{4}|\\d{4}-\\d{2}-\\d{2}\\.\\.\\d{4}-\\d{2}-\\d{2})$" doc:"A year or the days in between; missing: all the time"`
	Month    string `query:"month" pattern:"^\\d{4}-(0[1-9]|1[0-2])$" doc:"Only this month of the period"`
	Category string `query:"category" pattern:"^(none|debts|[1-9][0-9]*)$" doc:"A category with the ones inside it, the payments of debts, or none"`
}

type TagsOutput struct {
	Body struct {
		Tags []Tag `json:"tags" nullable:"false"`
	}
}

func registerTags(a huma.API, d Deps) {
	tags := []string{"tags"}

	huma.Register(a, huma.Operation{
		OperationID: "list-tags",
		Method:      http.MethodGet,
		Path:        "/api/tags",
		Summary:     "The tags of the household, with how much each is used and what it cost",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*TagsOutput, error) {
		list, err := d.Tags.List(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := &TagsOutput{}
		out.Body.Tags = make([]Tag, len(list))
		for i, t := range list {
			out.Body.Tags[i] = toTag(t)
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-tag",
		Method:        http.MethodPost,
		Path:          "/api/tags",
		Summary:       "Make a tag",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct{ Body TagFields }) (*struct{ Body Tag }, error) {
		t, err := d.Tags.Create(ctx, mustUser(ctx), service.TagFields{Name: in.Body.Name, Color: in.Body.Color})
		if err != nil {
			return nil, err
		}
		return &struct{ Body Tag }{Body: toTag(t)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "update-tag",
		Method:        http.MethodPut,
		Path:          "/api/tags/{id}",
		Summary:       "Change the name and the colour of a tag",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		ID   int64 `path:"id"`
		Body TagFields
	},
	) (*struct{}, error) {
		return nil, d.Tags.Update(ctx, mustUser(ctx), in.ID, service.TagFields{Name: in.Body.Name, Color: in.Body.Color})
	})

	huma.Register(a, huma.Operation{
		OperationID:   "archive-tag",
		Method:        http.MethodPut,
		Path:          "/api/tags/{id}/archived",
		Summary:       "Stop offering a tag, or offer it again",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		ID   int64 `path:"id"`
		Body struct {
			Archived bool `json:"archived"`
		}
	},
	) (*struct{}, error) {
		return nil, d.Tags.Archive(ctx, mustUser(ctx), in.ID, in.Body.Archived)
	})

	huma.Register(a, huma.Operation{
		OperationID: "delete-tag",
		Method:      http.MethodDelete,
		Path:        "/api/tags/{id}",
		Summary:     "Delete a tag; its payments stay. It can be undone",
		Tags:        tags,
	}, func(ctx context.Context, in *TagPath) (*DoneOutput, error) {
		return doneOutput(d.Tags.Delete(ctx, mustUser(ctx), in.ID))
	})

	huma.Register(a, huma.Operation{
		OperationID: "tag-payments",
		Method:      http.MethodPut,
		Path:        "/api/tag-payments",
		Summary:     "Put tags on payments, or take them off. A tag that is taken off is not added by a rule again",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		Body struct {
			Tags     []int64 `json:"tags" nullable:"false" minItems:"1" maxItems:"20"`
			Payments []int64 `json:"payments" nullable:"false" minItems:"1" maxItems:"100000"`
			On       bool    `json:"on"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Tags.Set(ctx, mustUser(ctx), in.Body.Tags, in.Body.Payments, in.Body.On))
	})

	huma.Register(a, huma.Operation{
		OperationID: "get-tag-report",
		Method:      http.MethodGet,
		Path:        "/api/tags/{id}/report",
		Summary:     "What a tag cost, for the whole time, a year or some days",
		Tags:        tags,
	}, func(ctx context.Context, in *TagReportInput) (*struct{ Body TagReport }, error) {
		f := service.TagFilters{Period: in.Period, Month: in.Month}
		switch in.Category {
		case "":
		case "none":
			f.None = true
		case "debts":
			f.Debts = true
		default:
			f.Category, _ = strconv.ParseInt(in.Category, 10, 64) // the pattern lets only numbers through
		}
		r, err := d.Tags.Report(ctx, mustUser(ctx), in.ID, f)
		if err != nil {
			return nil, err
		}
		return &struct{ Body TagReport }{Body: toTagReport(r)}, nil
	})
}
