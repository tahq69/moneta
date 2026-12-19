package api

import (
	"context"
	"net/http"

	"moneta/internal/recurring"
	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// SeriesFields is what people say about a recurring payment.
type SeriesFields struct {
	Name    string `json:"name" minLength:"1" maxLength:"80"`
	Kind    string `json:"kind" enum:"out,in,move" doc:"Money out, money in, or only moved to another own account: then it is in no sum"`
	Every   string `json:"every" enum:"week,twoWeeks,month,twoMonths,quarter,halfYear,year"`
	Next    string `json:"next" format:"date" doc:"The day of one that is due; all others follow from it"`
	Amount  int64  `json:"amount" minimum:"1" doc:"Cents without a sign; about the usual one when it varies"`
	Varies  bool   `json:"varies" doc:"It is another amount each time, such as for electricity"`
	Account int64  `json:"account,omitempty"`
	Payday  bool   `json:"payday,omitempty" doc:"Income only: the month begins with it. Only one has it"`
}

func (f SeriesFields) fields() service.SeriesFields {
	return service.SeriesFields{
		Name: f.Name, Kind: f.Kind, Every: recurring.Every(f.Every), Next: f.Next, Amount: f.Amount, Varies: f.Varies,
		Account: f.Account, Payday: f.Payday,
	}
}

// NewSeries is a recurring payment that people make by hand.
type NewSeries struct {
	SeriesFields
	Words string `json:"words,omitempty" maxLength:"200" doc:"How it is called in statements: a rule finds its payments by this"`
}

// Dated is a payment, as far as recurring payments need to know it.
type Dated struct {
	Date   string `json:"date" format:"date"`
	Amount int64  `json:"amount" doc:"Cents without a sign"`
}

func toDated(list []recurring.Dated) []Dated {
	out := make([]Dated, len(list))
	for i, d := range list {
		out[i] = Dated(d)
	}
	return out
}

// Pattern is when payments come and how much they are, as Moneta sees it.
type Pattern struct {
	Every  string `json:"every" enum:"week,twoWeeks,month,twoMonths,quarter,halfYear,year"`
	Next   string `json:"next" format:"date"`
	Amount int64  `json:"amount"`
	Varies bool   `json:"varies"`
}

func toPattern(p *recurring.Pattern) *Pattern {
	if p == nil {
		return nil
	}
	return &Pattern{Every: string(p.Every), Next: p.Next, Amount: p.Amount, Varies: p.Varies}
}

// SeriesChange is something people should know about a recurring payment, and can answer.
type SeriesChange struct {
	Kind string `json:"kind" enum:"price,stopped"`
	From int64  `json:"from,omitempty" doc:"price: what was expected"`
	To   int64  `json:"to,omitempty" doc:"price: what the last payment was"`
	On   string `json:"on,omitempty" format:"date" doc:"price: the day of the first payment with the other price"`
	Last string `json:"last,omitempty" format:"date" doc:"stopped: the day of its last payment"`
}

// Series is a recurring payment with what its payments say about it.
type Series struct {
	ID int64 `json:"id"`
	SeriesFields
	Category int64         `json:"category,omitempty" doc:"Of its last payment"`
	Since    string        `json:"since,omitempty" format:"date" doc:"The day of its first payment"`
	Last     *Dated        `json:"last,omitempty" doc:"Its last payment; missing: none came yet"`
	Missing  string        `json:"missing,omitempty" format:"date" doc:"A payment that should be here by now: the day it was due"`
	Change   *SeriesChange `json:"change,omitempty"`
	Ended    string        `json:"ended,omitempty" format:"date" doc:"The day it ended; its payments stay"`
}

func toSeries(v service.SeriesView) Series {
	r := v.Series
	out := Series{
		ID: r.ID,
		SeriesFields: SeriesFields{
			Name: r.Name, Kind: r.Kind, Every: r.Every, Next: v.Look.Next, Amount: r.Amount, Varies: r.Varies,
			Account: r.AccountID.Int64, Payday: r.Payday,
		},
		Category: v.Category, Since: v.Look.Since, Missing: v.Look.Missing, Ended: r.EndedOn.String,
	}
	if l := v.Look.Last; l != nil {
		out.Last = &Dated{Date: l.Date, Amount: l.Amount}
	}
	if c := v.Look.Change; c != nil {
		out.Change = &SeriesChange{Kind: c.Kind, From: c.From, To: c.To, On: c.On, Last: c.Last}
	}
	return out
}

func toSeriesList(list []service.SeriesView) []Series {
	out := make([]Series, len(list))
	for i, v := range list {
		out[i] = toSeries(v)
	}
	return out
}

// SeriesDue is something that is paid, or comes in, on a day of the month.
type SeriesDue struct {
	Key      string `json:"key"`
	Series   int64  `json:"series,omitempty" doc:"One of these two"`
	Debt     int64  `json:"debt,omitempty"`
	Name     string `json:"name"`
	Kind     string `json:"kind" enum:"out,in,move"`
	Category int64  `json:"category,omitempty"`
	Account  int64  `json:"account,omitempty"`
	Date     string `json:"date" format:"date"`
	Amount   int64  `json:"amount" doc:"What is expected, without a sign"`
	About    bool   `json:"about" doc:"The amount is another one each time"`
	State    string `json:"state" enum:"paid,due,late,skipped" doc:"late: it should be here by now. skipped: people said that it does not come this time"`
	Paid     *Dated `json:"paid,omitempty"`
	Payday   bool   `json:"payday,omitempty"`
}

// SeriesSuggestion is payments that look recurring and belong to nothing yet.
type SeriesSuggestion struct {
	Pattern
	Key      string  `json:"key"`
	Name     string  `json:"name"`
	Kind     string  `json:"kind" enum:"out,in,move"`
	Category int64   `json:"category,omitempty"`
	Account  int64   `json:"account"`
	Payments []Dated `json:"payments" nullable:"false" doc:"The oldest first"`
}

// SeriesOverview is what the page of recurring payments shows for a month.
type SeriesOverview struct {
	Today       string             `json:"today" format:"date"`
	Month       string             `json:"month" pattern:"^\\d{4}-\\d{2}$"`
	Months      []string           `json:"months" nullable:"false" doc:"All the months that can be shown"`
	Dues        []SeriesDue        `json:"dues" nullable:"false"`
	Series      []Series           `json:"series" nullable:"false" doc:"All of them, also those that are not due in this month"`
	Suggestions []SeriesSuggestion `json:"suggestions" nullable:"false"`
}

func toSeriesOverview(o service.SeriesOverview) SeriesOverview {
	out := SeriesOverview{
		Today: o.Today, Month: o.Month, Months: o.Months, Series: toSeriesList(o.Series),
		Dues: make([]SeriesDue, len(o.Dues)), Suggestions: make([]SeriesSuggestion, len(o.Suggestions)),
	}
	for i, d := range o.Dues {
		out.Dues[i] = SeriesDue{
			Key: d.Key, Series: d.Series, Debt: d.Debt, Name: d.Name, Kind: d.Kind, Category: d.Category, Account: d.Account,
			Date: d.Date, Amount: d.Amount, About: d.About, State: d.State, Payday: d.Payday,
		}
		if d.Paid != nil {
			out.Dues[i].Paid = &Dated{Date: d.Paid.Date, Amount: d.Paid.Amount}
		}
	}
	for i, s := range o.Suggestions {
		out.Suggestions[i] = SeriesSuggestion{
			Pattern: *toPattern(&s.Pattern), Key: s.Key, Name: s.Name, Kind: s.Kind, Category: s.Category,
			Account: s.Account, Payments: toDated(s.Payments),
		}
	}
	return out
}

// SeriesDetails is one recurring payment with its payments and its rules.
type SeriesDetails struct {
	Today    string        `json:"today" format:"date"`
	Series   Series        `json:"series"`
	Payments []Transaction `json:"payments" nullable:"false" doc:"The newest first"`
	Rules    []Rule        `json:"rules" nullable:"false"`
}

// SeriesGuess is what Moneta knows about a payment that people call recurring.
type SeriesGuess struct {
	Payments []Dated  `json:"payments" nullable:"false" doc:"Others like it, and itself, the oldest first"`
	Pattern  *Pattern `json:"pattern,omitempty" doc:"Missing: there are too few of them to tell"`
}

type SeriesPath struct {
	ID int64 `path:"id"`
}

func registerSeries(a huma.API, d Deps) {
	tags := []string{"series"}

	huma.Register(a, huma.Operation{
		OperationID: "get-series-overview",
		Method:      http.MethodGet,
		Path:        "/api/series",
		Summary:     "The recurring payments: what is due in a month, what changed, and what looks recurring",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		Month string `query:"month" pattern:"^\\d{4}-\\d{2}$" doc:"Missing: this month"`
	},
	) (*struct{ Body SeriesOverview }, error) {
		o, err := d.Series.Overview(ctx, mustUser(ctx), in.Month)
		if err != nil {
			return nil, err
		}
		return &struct{ Body SeriesOverview }{Body: toSeriesOverview(o)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-series",
		Method:        http.MethodPost,
		Path:          "/api/series",
		Summary:       "Make a recurring payment; with words, a rule finds its payments",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct{ Body NewSeries }) (*DoneOutput, error) {
		return doneOutput(d.Series.Create(ctx, mustUser(ctx), service.SeriesDraft{SeriesFields: in.Body.fields(), Words: in.Body.Words}))
	})

	huma.Register(a, huma.Operation{
		OperationID: "get-series",
		Method:      http.MethodGet,
		Path:        "/api/series/{id}",
		Summary:     "One recurring payment with its payments and rules",
		Tags:        tags,
	}, func(ctx context.Context, in *SeriesPath) (*struct{ Body SeriesDetails }, error) {
		v, err := d.Series.Details(ctx, mustUser(ctx), in.ID)
		if err != nil {
			return nil, err
		}
		out := SeriesDetails{
			Today: v.Today, Series: toSeries(v.Series),
			Payments: make([]Transaction, len(v.Payments)), Rules: make([]Rule, len(v.Rules)),
		}
		for i, t := range v.Payments {
			out.Payments[i] = toTransaction(t)
		}
		for i, r := range v.Rules {
			out.Rules[i] = toRule(ctx, r)
		}
		return &struct{ Body SeriesDetails }{Body: out}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "update-series",
		Method:      http.MethodPut,
		Path:        "/api/series/{id}",
		Summary:     "Change what people said about a recurring payment",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		SeriesPath
		Body SeriesFields
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Series.Save(ctx, mustUser(ctx), in.ID, in.Body.fields()))
	})

	huma.Register(a, huma.Operation{
		OperationID: "delete-series",
		Method:      http.MethodDelete,
		Path:        "/api/series/{id}",
		Summary:     "Delete a recurring payment and its rules; its payments stay",
		Tags:        tags,
	}, func(ctx context.Context, in *SeriesPath) (*DoneOutput, error) {
		return doneOutput(d.Series.Delete(ctx, mustUser(ctx), in.ID))
	})

	huma.Register(a, huma.Operation{
		OperationID: "answer-series-change",
		Method:      http.MethodPost,
		Path:        "/api/series/{id}/answer",
		Summary:     "Answer the note about a change: expect the new amount, only this time, it ended, or it goes on",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		SeriesPath
		Body struct {
			Answer string `json:"answer" enum:"accept,once,ended,goesOn"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Series.Answer(ctx, mustUser(ctx), in.ID, in.Body.Answer))
	})

	huma.Register(a, huma.Operation{
		OperationID: "set-series-ended",
		Method:      http.MethodPut,
		Path:        "/api/series/{id}/ended",
		Summary:     "Say that a recurring payment does not come any more, or after all does",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		SeriesPath
		Body struct {
			Ended bool `json:"ended"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Series.SetEnded(ctx, mustUser(ctx), in.ID, in.Body.Ended))
	})

	huma.Register(a, huma.Operation{
		OperationID: "skip-series",
		Method:      http.MethodPost,
		Path:        "/api/series/{id}/skip",
		Summary:     "Say that the payment that should be here by now does not come this time",
		Tags:        tags,
	}, func(ctx context.Context, in *SeriesPath) (*DoneOutput, error) {
		return doneOutput(d.Series.Skip(ctx, mustUser(ctx), in.ID))
	})

	huma.Register(a, huma.Operation{
		OperationID: "accept-series-suggestion",
		Method:      http.MethodPost,
		Path:        "/api/series/suggestions/accept",
		Summary:     "Make a suggestion a recurring payment, with a rule that finds its payments by the name in the statements",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		Body struct {
			Key  string `json:"key" minLength:"1" maxLength:"200"`
			Name string `json:"name,omitempty" maxLength:"80" doc:"Missing: the name in the statements"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Series.Accept(ctx, mustUser(ctx), in.Body.Key, in.Body.Name))
	})

	huma.Register(a, huma.Operation{
		OperationID: "dismiss-series-suggestion",
		Method:      http.MethodPost,
		Path:        "/api/series/suggestions/dismiss",
		Summary:     "Say that a suggestion is no recurring payment: it is never suggested again",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		Body struct {
			Key string `json:"key" minLength:"1" maxLength:"200"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Series.Dismiss(ctx, mustUser(ctx), in.Body.Key))
	})

	huma.Register(a, huma.Operation{
		OperationID: "guess-series",
		Method:      http.MethodPost,
		Path:        "/api/series/guess",
		Summary:     "What Moneta knows about a payment that people call recurring: the others like it, and how often they come",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		Body struct {
			Payment    int64       `json:"payment"`
			Conditions []Condition `json:"conditions" nullable:"false" maxItems:"20" doc:"What finds the others like it"`
		}
	},
	) (*struct{ Body SeriesGuess }, error) {
		g, err := d.Series.Guess(ctx, mustUser(ctx), in.Body.Payment, fromConditions(in.Body.Conditions))
		if err != nil {
			return nil, err
		}
		return &struct{ Body SeriesGuess }{Body: SeriesGuess{Payments: toDated(g.Payments), Pattern: toPattern(g.Pattern)}}, nil
	})

	registerSeriesPayments(a, d)
}

// registerSeriesPayments: saying by hand that a payment is one of a recurring payment, or that it is not.
func registerSeriesPayments(a huma.API, d Deps) {
	tags := []string{"transactions"}

	huma.Register(a, huma.Operation{
		OperationID: "set-series-payment",
		Method:      http.MethodPut,
		Path:        "/api/transactions/{id}/series",
		Summary:     "Say by hand that a payment is one of a recurring payment, there or a new one; with conditions, the others they find join too",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		TransactionPath
		Body struct {
			Series     int64         `json:"series,omitempty" doc:"The recurring payment; missing: make a new one of new"`
			New        *SeriesFields `json:"new,omitempty"`
			Conditions []Condition   `json:"conditions,omitempty" nullable:"false" maxItems:"20" doc:"A rule: payments that fit join now, and later ones too"`
		}
	},
	) (*DoneOutput, error) {
		to := service.MarkTo{ID: in.Body.Series}
		if in.Body.New != nil {
			f := in.Body.New.fields()
			to.Fields = &f
		}
		return doneOutput(d.Series.Mark(ctx, mustUser(ctx), in.ID, to, fromConditions(in.Body.Conditions)))
	})

	huma.Register(a, huma.Operation{
		OperationID: "remove-series-payment",
		Method:      http.MethodDelete,
		Path:        "/api/transactions/{id}/series",
		Summary:     "Say that a payment is not one of a recurring payment; rules leave it alone then",
		Tags:        tags,
	}, func(ctx context.Context, in *TransactionPath) (*DoneOutput, error) {
		return doneOutput(d.Series.Unmark(ctx, mustUser(ctx), in.ID))
	})
}
