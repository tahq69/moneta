package api

import (
	"context"
	"net/http"
	"strconv"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// Transaction is a payment as the list shows it.
type Transaction struct {
	ID          int64     `json:"id"`
	Account     int64     `json:"account"`
	Date        string    `json:"date" format:"date" doc:"The day the bank booked it"`
	Time        string    `json:"time,omitempty" doc:"When it was paid, in the bank's local time, if the statement says"`
	Who         string    `json:"who,omitempty"`
	Description string    `json:"description,omitempty"`
	Reference   string    `json:"reference,omitempty"`
	Amount      int64     `json:"amount" doc:"Cents; negative is money out"`
	Fee         int64     `json:"fee,omitempty" doc:"Cents the bank took on top"`
	Category    int64     `json:"category,omitempty"`
	By          string    `json:"by,omitempty" enum:"manual,rule,auto_match,import" doc:"Who chose the category"`
	Rule        int64     `json:"rule,omitempty" doc:"The rule that chose it"`
	Own         bool      `json:"own,omitempty" doc:"People wrote it down themselves: it was paid in cash"`
	Note        string    `json:"note,omitempty"`
	File        string    `json:"file,omitempty" doc:"The statement it came with"`
	Raw         []RawCell `json:"raw,omitempty" nullable:"false" doc:"The line of the statement"`
}

// RawCell is a cell of a statement line and the name of its column.
type RawCell struct {
	Name  string `json:"name"`
	Value string `json:"value"`
}

func toTransaction(t service.Transaction) Transaction {
	out := Transaction{
		ID: t.ID, Account: t.AccountID, Date: t.BookedOn, Time: t.OccurredAt.String,
		Who: t.Counterparty, Description: t.Description, Reference: t.Reference,
		Amount: t.Amount, Fee: t.Fee, Category: t.CategoryID.Int64, By: t.Source.String, Rule: t.ClassifiedByRuleID.Int64,
		Own: !t.BatchID.Valid, Note: t.Note, File: t.FileName,
	}
	for _, cell := range t.Raw {
		out.Raw = append(out.Raw, RawCell{Name: cell[0], Value: cell[1]})
	}
	return out
}

// Part is a part of what was spent in a month.
type Part struct {
	Category int64  `json:"category,omitempty" doc:"Missing: payments without a category"`
	Amount   int64  `json:"amount" doc:"Cents, positive"`
	Inside   []Part `json:"inside,omitempty" nullable:"false" doc:"The categories inside it"`
}

func toParts(parts []service.Part) []Part {
	out := make([]Part, len(parts))
	for i, p := range parts {
		out[i] = Part{Category: p.Category, Amount: p.Amount}
		if len(p.Inside) > 0 {
			out[i].Inside = toParts(p.Inside)
		}
	}
	return out
}

type MonthSummary struct {
	Income   int64  `json:"income"`
	Spent    int64  `json:"spent" doc:"Positive"`
	Unsorted int64  `json:"unsorted" doc:"How many payments have no category yet, in or out"`
	Parts    []Part `json:"parts" nullable:"false" doc:"By category, the largest first"`
}

type TransactionsInput struct {
	Month    string `query:"month" pattern:"^(all|[0-9]{4}-(0[1-9]|1[0-2]))$" doc:"Missing: the newest month that has payments"`
	Account  int64  `query:"account"`
	Category string `query:"category" pattern:"^(none|[1-9][0-9]*)$" doc:"A category with the ones inside it, or none"`
	Rule     int64  `query:"rule" doc:"Only payments this rule sorted"`
	Kind     string `query:"kind" enum:"out,in,transfer,debt"`
	Search   string `query:"search" maxLength:"100"`
	Offset   int    `query:"offset" minimum:"0"`
}

type TransactionsOutput struct {
	Body struct {
		Transactions []Transaction `json:"transactions" nullable:"false" doc:"The newest first, 100 at a time"`
		Count        int64         `json:"count" doc:"How many fit the filters, also those not on this page"`
		Sum          int64         `json:"sum" doc:"Cents: of all that fit the filters"`
		Month        string        `json:"month" doc:"The month that is shown, or all"`
		Months       []string      `json:"months" nullable:"false" doc:"Every month that has payments, the oldest first"`
		Summary      MonthSummary  `json:"summary" doc:"Of the month; the other filters do not change it"`
	}
}

// TransactionFields is what the detail of a payment saves.
type TransactionFields struct {
	Category int64  `json:"category,omitempty" doc:"Missing: no category. A new one is chosen by hand, so rules leave it alone"`
	Note     string `json:"note" maxLength:"500"`
}

// CashFields is a payment in cash as people write it down.
type CashFields struct {
	Account  int64  `json:"account" doc:"A cash account"`
	Date     string `json:"date" format:"date" doc:"Today or before, never before the account starts"`
	Amount   int64  `json:"amount" doc:"Cents; negative is money out"`
	Category int64  `json:"category,omitempty"`
	Who      string `json:"who,omitempty" maxLength:"100" doc:"Where it was paid, or from whom it came"`
}

func cashInput(f CashFields) service.CashInput {
	return service.CashInput{Account: f.Account, Date: f.Date, Amount: f.Amount, Category: f.Category, Who: f.Who}
}

type CashOutput struct {
	Body struct {
		ID int64 `json:"id"`
	}
}

type TransactionPath struct {
	ID int64 `path:"id"`
}

func registerTransactions(a huma.API, d Deps) {
	tags := []string{"transactions"}

	huma.Register(a, huma.Operation{
		OperationID: "list-transactions",
		Method:      http.MethodGet,
		Path:        "/api/transactions",
		Summary:     "Payments that fit the filters, and the summary of their month",
		Tags:        tags,
	}, func(ctx context.Context, in *TransactionsInput) (*TransactionsOutput, error) {
		f := service.Filters{Month: in.Month, Account: in.Account, Rule: in.Rule, Kind: in.Kind, Search: in.Search, Offset: in.Offset}
		if in.Category == "none" {
			f.None = true
		} else if in.Category != "" {
			f.Category, _ = strconv.ParseInt(in.Category, 10, 64) // the pattern lets only numbers through
		}
		page, err := d.Transactions.List(ctx, mustUser(ctx), f)
		if err != nil {
			return nil, err
		}
		out := &TransactionsOutput{}
		out.Body.Transactions = make([]Transaction, len(page.Transactions))
		for i, t := range page.Transactions {
			out.Body.Transactions[i] = toTransaction(t)
		}
		out.Body.Count, out.Body.Sum, out.Body.Month = page.Count, page.Sum, page.Month
		out.Body.Months = append([]string{}, page.Months...)
		s := page.Summary
		out.Body.Summary = MonthSummary{Income: s.Income, Spent: s.Spent, Unsorted: s.Unsorted, Parts: toParts(s.Parts)}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "get-transaction",
		Method:      http.MethodGet,
		Path:        "/api/transactions/{id}",
		Summary:     "One payment, with the line of its statement",
		Tags:        tags,
	}, func(ctx context.Context, in *TransactionPath) (*struct{ Body Transaction }, error) {
		t, err := d.Transactions.Get(ctx, mustUser(ctx), in.ID)
		if err != nil {
			return nil, err
		}
		return &struct{ Body Transaction }{Body: toTransaction(t)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "update-transaction",
		Method:        http.MethodPut,
		Path:          "/api/transactions/{id}",
		Summary:       "Change the category and the note of a payment",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		TransactionPath
		Body TransactionFields
	},
	) (*struct{}, error) {
		return nil, d.Transactions.Update(ctx, mustUser(ctx), in.ID, in.Body.Category, in.Body.Note)
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-cash-payment",
		Method:        http.MethodPost,
		Path:          "/api/cash",
		Summary:       "Write down a payment in cash",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct{ Body CashFields }) (*CashOutput, error) {
		return cashOutput(d.Transactions.SaveCash(ctx, mustUser(ctx), 0, cashInput(in.Body)))
	})

	huma.Register(a, huma.Operation{
		OperationID: "update-cash-payment",
		Method:      http.MethodPut,
		Path:        "/api/cash/{id}",
		Summary:     "Change a payment in cash",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		TransactionPath
		Body CashFields
	},
	) (*CashOutput, error) {
		return cashOutput(d.Transactions.SaveCash(ctx, mustUser(ctx), in.ID, cashInput(in.Body)))
	})

	huma.Register(a, huma.Operation{
		OperationID:   "delete-cash-payment",
		Method:        http.MethodDelete,
		Path:          "/api/cash/{id}",
		Summary:       "Delete a payment in cash",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *TransactionPath) (*struct{}, error) {
		return nil, d.Transactions.DeleteCash(ctx, mustUser(ctx), in.ID)
	})
}

func cashOutput(id int64, err error) (*CashOutput, error) {
	if err != nil {
		return nil, err
	}
	out := &CashOutput{}
	out.Body.ID = id
	return out, nil
}
