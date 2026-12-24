package api

import (
	"context"
	"net/http"

	"moneta/internal/forecast"

	"github.com/danielgtaylor/huma/v2"
)

// ForecastEvent is a payment or income that is expected.
type ForecastEvent struct {
	Key      string `json:"key"`
	Series   int64  `json:"series,omitempty" doc:"One of series and debt"`
	Debt     int64  `json:"debt,omitempty"`
	Name     string `json:"name"`
	Kind     string `json:"kind" enum:"out,in,move"`
	Category int64  `json:"category,omitempty"`
	Account  int64  `json:"account"`
	To       int64  `json:"to,omitempty" doc:"A move between own accounts: where it goes, when Moneta knows it"`
	Date     string `json:"date" format:"date" doc:"One that should be here by now is expected today"`
	Late     string `json:"late,omitempty" format:"date" doc:"The day it should have come"`
	Amount   int64  `json:"amount" doc:"Cents without a sign"`
	About    bool   `json:"about" doc:"The amount is another one each time"`
	Payday   bool   `json:"payday,omitempty" doc:"Income of the payday"`
}

// ForecastAccount is an account of every day with its money.
type ForecastAccount struct {
	ID      int64 `json:"id"`
	Balance int64 `json:"balance"`
	Counted bool  `json:"counted" doc:"Whether its money is there to spend"`
}

// Forecast is what is expected for the days ahead (spec §7.7).
type Forecast struct {
	Today    string            `json:"today" format:"date"`
	Payday   string            `json:"payday,omitempty" format:"date" doc:"The next payday; missing: nobody said which income it is, or there is none"`
	Until    string            `json:"until" format:"date" doc:"The last day that the free money has to last"`
	Start    int64             `json:"start" doc:"Cents in the counted accounts now"`
	Free     int64             `json:"free" doc:"Cents left of it after what is expected until that day"`
	Events   []ForecastEvent   `json:"events" nullable:"false" doc:"As far as people can look ahead, by date"`
	Accounts []ForecastAccount `json:"accounts" nullable:"false"`
}

func toForecast(f *forecast.Forecast) *Forecast {
	if f == nil {
		return nil
	}
	out := &Forecast{
		Today: f.Today, Payday: f.Payday, Until: f.Until, Start: f.Start, Free: f.Free,
		Events: make([]ForecastEvent, len(f.Events)), Accounts: make([]ForecastAccount, len(f.Accounts)),
	}
	for i, e := range f.Events {
		out.Events[i] = ForecastEvent{
			Key: e.Key, Series: e.Series, Debt: e.Debt, Name: e.Name, Kind: e.Kind, Category: e.Category, Account: e.Account,
			To: e.To, Date: e.Date, Late: e.Late, Amount: e.Amount, About: e.About, Payday: e.Payday,
		}
	}
	for i, a := range f.Accounts {
		out.Accounts[i] = ForecastAccount{ID: a.ID, Balance: a.Balance, Counted: a.Counted}
	}
	return out
}

// Attention is something that needs people. Which fields count depends on the kind.
type Attention struct {
	Kind       string `json:"kind" enum:"late,balance,old,unsorted,transfers,cash,loan,price,stopped,savings,recurring,rules,backup,bank_ends,bank_failed"`
	Count      int    `json:"count,omitempty" doc:"Unsorted, transfers, cash, price, stopped, savings, recurring and rules: how many"`
	Name       string `json:"name,omitempty" doc:"Late: the recurring payment or the debt"`
	Date       string `json:"date,omitempty" format:"date" doc:"Late: the day it was due. Old: the day of the newest payment"`
	Series     int64  `json:"series,omitempty"`
	Debt       int64  `json:"debt,omitempty"`
	Account    int64  `json:"account,omitempty" doc:"Balance: the account"`
	Difference int64  `json:"difference,omitempty" doc:"Balance: cents that the bank has more than Moneta"`
	Reference  string `json:"reference,omitempty" doc:"Loan: the number of the contract"`
	Lender     string `json:"lender,omitempty"`
	Problem    string `json:"problem,omitempty" enum:"folder,late" doc:"Backup: what is wrong with the backups"`
}

// Dashboard is what the first page shows that no other page has.
type Dashboard struct {
	Today     string      `json:"today" format:"date"`
	Forecast  *Forecast   `json:"forecast,omitempty" doc:"Missing: there are no recurring payments, so nobody knows what comes"`
	Attention []Attention `json:"attention" nullable:"false" doc:"What needs people; the page puts them in order"`
}

type ForecastAccountPath struct {
	ID int64 `path:"id"`
}

func registerDashboard(a huma.API, d Deps) {
	tags := []string{"dashboard"}

	huma.Register(a, huma.Operation{
		OperationID: "get-dashboard",
		Method:      http.MethodGet,
		Path:        "/api/dashboard",
		Summary:     "What is free until payday, what is expected, and what needs attention",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*struct{ Body Dashboard }, error) {
		v, err := d.Dashboard.Overview(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := Dashboard{Today: v.Today, Forecast: toForecast(v.Forecast), Attention: make([]Attention, len(v.Attention))}
		for i, x := range v.Attention {
			out.Attention[i] = Attention(x)
		}
		return &struct{ Body Dashboard }{Body: out}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "set-account-in-forecast",
		Method:        http.MethodPut,
		Path:          "/api/accounts/{id}/forecast",
		Summary:       "Say whether the money of an account is there to spend",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		ForecastAccountPath
		Body struct {
			Counted bool `json:"counted"`
		}
	},
	) (*struct{}, error) {
		return nil, d.Dashboard.SetInForecast(ctx, mustUser(ctx), in.ID, in.Body.Counted)
	})
}

// RuleSuggestion is a rule that would do what people do by hand again and again.
type RuleSuggestion struct {
	Key      string  `json:"key" doc:"Tells it from others; a dismissed one is never offered again"`
	Words    string  `json:"words" doc:"What the rule would look for"`
	Payment  int64   `json:"payment" doc:"The newest of the payments it is made from"`
	Category int64   `json:"category,omitempty"`
	Debt     *DebtTo `json:"debt,omitempty"`
	ByHand   int     `json:"byHand" doc:"How many payments were chosen by hand"`
	Changes  int     `json:"changes" doc:"How many other payments would get the same now"`
}

// RuleSuggestions is the list of them.
type RuleSuggestions struct {
	Suggestions []RuleSuggestion `json:"suggestions" nullable:"false"`
}

func registerRuleSuggestions(a huma.API, d Deps) {
	tags := []string{"rules"}

	huma.Register(a, huma.Operation{
		OperationID: "list-rule-suggestions",
		Method:      http.MethodGet,
		Path:        "/api/rules/suggestions",
		Summary:     "Rules that would do what people do by hand again and again",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*struct{ Body RuleSuggestions }, error) {
		list, err := d.Rules.Suggestions(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := RuleSuggestions{Suggestions: make([]RuleSuggestion, len(list))}
		for i, s := range list {
			x := RuleSuggestion{Key: s.Key, Words: s.Words, Payment: s.Payment, Category: s.Draft.Category, ByHand: s.ByHand, Changes: s.Changes}
			if debt := s.Draft.Debt; debt != nil {
				x.Debt = &DebtTo{Debt: debt.ID, Part: debt.Part}
			}
			out.Suggestions[i] = x
		}
		return &struct{ Body RuleSuggestions }{Body: out}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "dismiss-rule-suggestion",
		Method:      http.MethodPost,
		Path:        "/api/rules/suggestions/dismiss",
		Summary:     "Say that a suggestion is not wanted: it is never offered again",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		Body struct {
			Key string `json:"key" minLength:"1" maxLength:"300"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Rules.DismissSuggestion(ctx, mustUser(ctx), in.Body.Key))
	})
}
