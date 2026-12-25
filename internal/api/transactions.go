package api

import (
	"cmp"
	"context"
	"net/http"
	"strconv"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// Transaction is a payment as the list shows it.
type Transaction struct {
	ID          int64         `json:"id"`
	Account     int64         `json:"account"`
	Date        string        `json:"date" format:"date" doc:"The day the bank booked it"`
	Time        string        `json:"time,omitempty" doc:"When it was paid, in the bank's local time, if the statement says"`
	Who         string        `json:"who,omitempty"`
	Description string        `json:"description,omitempty"`
	Reference   string        `json:"reference,omitempty"`
	Amount      int64         `json:"amount" doc:"Cents; negative is money out"`
	Fee         int64         `json:"fee,omitempty" doc:"Cents the bank took on top"`
	Category    int64         `json:"category,omitempty"`
	Transfer    *TransferSide `json:"transfer,omitempty" doc:"It went to or came from an own account, so it has no category"`
	Debt        *DebtLink     `json:"debt,omitempty" doc:"It pays a debt, so it has no category"`
	Series      int64         `json:"series,omitempty" doc:"The recurring payment it is one of; that says nothing about its category"`
	SeriesBy    string        `json:"seriesBy,omitempty" enum:"manual,rule" doc:"Who joined it to its recurring payment"`
	SeriesRule  int64         `json:"seriesRule,omitempty" doc:"The rule that joined it"`
	By          string        `json:"by,omitempty" enum:"manual,rule,auto_match,import" doc:"Who chose the category or the transfer"`
	Rule        int64         `json:"rule,omitempty" doc:"The rule that chose it"`
	Own         bool          `json:"own,omitempty" doc:"People wrote it down themselves: it was paid in cash"`
	Mirror      bool          `json:"mirror,omitempty" doc:"Moneta added it as the other side of a transfer: its account has no statements"`
	Counted     *int64        `json:"counted,omitempty" doc:"It is what a count of the cash found, and this is what was counted (cents)"`
	Note        string        `json:"note,omitempty"`
	File        string        `json:"file,omitempty" doc:"The statement it came with"`
	Raw         []RawCell     `json:"raw,omitempty" nullable:"false" doc:"The line of the statement"`
	Tags        []TagLink     `json:"tags,omitempty" nullable:"false" doc:"What the payment is tagged with, and who put each tag there"`
}

// TransferSide is the other side of a transfer.
type TransferSide struct {
	Account int64 `json:"account,omitempty" doc:"The account on the other side; missing: an own account that is not in Moneta"`
	Other   int64 `json:"other,omitempty" doc:"The payment there; missing: its statement is not here yet, or never comes"`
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
		Own: !t.BatchID.Valid && !t.Mirror, Mirror: t.Mirror, Note: t.Note, File: t.FileName,
	}
	if t.TransferID.Valid {
		// Money out went to the account on the other side, money in came from it; the same for a
		// mirror, whose other side is the payment it mirrors.
		other := t.TransferTo.Int64
		if t.Amount > 0 {
			other = t.TransferFrom.Int64
		}
		out.Transfer = &TransferSide{Account: other, Other: cmp.Or(t.OtherID, t.MirrorID)}
	}
	if t.DebtID.Valid && !t.TransferID.Valid {
		out.Debt = &DebtLink{ID: t.DebtID.Int64, Interest: t.DebtInterest}
	}
	if t.SeriesID.Valid {
		out.Series, out.SeriesBy, out.SeriesRule = t.SeriesID.Int64, t.SeriesSource.String, t.SeriesRuleID.Int64
	}
	if t.Counted.Valid {
		out.Counted = &t.Counted.Int64
	}
	if len(t.Tags) > 0 {
		out.Tags = toTagLinks(t.Tags)
	}
	for _, cell := range t.Raw {
		out.Raw = append(out.Raw, RawCell{Name: cell[0], Value: cell[1]})
	}
	return out
}

// Part is a part of what was spent in a month.
type Part struct {
	Category int64  `json:"category,omitempty" doc:"Missing: payments without a category, or of debts"`
	Debts    bool   `json:"debts,omitempty" doc:"The payments of debts: interest and what was paid back"`
	Amount   int64  `json:"amount" doc:"Cents, positive"`
	Inside   []Part `json:"inside,omitempty" nullable:"false" doc:"The categories inside it"`
}

func toParts(parts []service.Part) []Part {
	out := make([]Part, len(parts))
	for i, p := range parts {
		out[i] = Part{Category: p.Category, Debts: p.Debts, Amount: p.Amount}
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
	Month    string  `query:"month" pattern:"^(all|[0-9]{4}(-(0[1-9]|1[0-2]))?)$" doc:"A month, a whole year (2025) or all. Missing: the newest month that has payments"`
	Account  []int64 `query:"account,explode" doc:"Only payments of these accounts; missing: all"`
	Category string  `query:"category" pattern:"^(none|[1-9][0-9]*)$" doc:"A category with the ones inside it, or none"`
	Rule     int64   `query:"rule" doc:"Only payments this rule sorted"`
	Debt     int64   `query:"debt" doc:"Only payments of this debt"`
	Series   int64   `query:"series" doc:"Only payments of this recurring payment"`
	Tag      int64   `query:"tag" doc:"Only payments with this tag"`
	Kind     string  `query:"kind" enum:"out,in,transfer,debt"`
	Search   string  `query:"search" maxLength:"100"`
	Offset   int     `query:"offset" minimum:"0"`

	AmountFrom int64 `query:"amountFrom" minimum:"0" doc:"Cents: the smallest size, of money in or out"`
	AmountTo   int64 `query:"amountTo" minimum:"0" doc:"Cents: the largest size, of money in or out"`
}

type TransactionsOutput struct {
	Body struct {
		Transactions []Transaction `json:"transactions" nullable:"false" doc:"The newest first, 100 at a time"`
		Count        int64         `json:"count" doc:"How many fit the filters, also those not on this page"`
		Sum          int64         `json:"sum" doc:"Cents: of all that fit the filters"`
		Month        string        `json:"month" doc:"The month or year that is shown, or all"`
		Months       []string      `json:"months" nullable:"false" doc:"Every month that has payments, the oldest first"`
		Summary      MonthSummary  `json:"summary" doc:"Of the month or year; the other filters do not change it"`
		Checks       []PairCheck   `json:"checks" nullable:"false" doc:"Payments of the month or year that may be transfers: Moneta is not sure"`
		Withdrawals  []Transaction `json:"withdrawals" nullable:"false" doc:"Cash taken out in this month or year when it is not clear whose wallet it went to"`
	}
}

// PairCheck is a payment that may be a transfer, and the payments that may be its other side.
type PairCheck struct {
	ID         int64         `json:"id" doc:"The id of the payment"`
	Payment    Transaction   `json:"payment"`
	Candidates []Transaction `json:"candidates" nullable:"false"`
}

func toTransactions(list []service.Transaction) []Transaction {
	out := make([]Transaction, len(list))
	for i, t := range list {
		out[i] = toTransaction(t)
	}
	return out
}

// TransferFields says where a payment went: an own account (missing: one that is not in
// Moneta), and the payment there when people chose one.
type TransferFields struct {
	Account int64 `json:"account,omitempty" doc:"Missing: an own account that is not in Moneta"`
	Other   int64 `json:"other,omitempty" doc:"The payment on the other side; missing: Moneta finds it, adds it, or waits for it"`
}

type SidesOutput struct {
	Body struct {
		Transactions []Transaction `json:"transactions" nullable:"false" doc:"The nearest day first"`
	}
}

// CashCountFields is what people counted in a wallet.
type CashCountFields struct {
	Account  int64  `json:"account" doc:"A cash account"`
	Date     string `json:"date" format:"date" doc:"Today or before: what was there at the end of that day"`
	Amount   int64  `json:"amount" minimum:"0" doc:"Cents"`
	Category int64  `json:"category,omitempty" doc:"What the difference was; missing: Moneta decides (cash not recorded, or money from an own account)"`
}

type CashCountOutput struct {
	Body struct {
		ID       int64            `json:"id"`
		Replaced *CashCountFields `json:"replaced,omitempty" doc:"The count of the same day that this one took the place of"`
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
		f := service.Filters{
			Month: in.Month, Accounts: in.Account, Rule: in.Rule, Debt: in.Debt, Series: in.Series, Tag: in.Tag, Kind: in.Kind, Search: in.Search, Offset: in.Offset,
			AmountFrom: in.AmountFrom, AmountTo: in.AmountTo,
		}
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
		out.Body.Transactions = toTransactions(page.Transactions)
		out.Body.Withdrawals = toTransactions(page.Withdrawals)
		out.Body.Checks = make([]PairCheck, len(page.Checks))
		for i, c := range page.Checks {
			out.Body.Checks[i] = PairCheck{ID: c.Payment.ID, Payment: toTransaction(c.Payment), Candidates: toTransactions(c.Sides)}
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
		OperationID: "categorize-payments",
		Method:      http.MethodPut,
		Path:        "/api/category-payments",
		Summary:     "Choose one category for several payments by hand; transfers and payments of debts stay what they are",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		Body struct {
			Category int64   `json:"category" minimum:"1"`
			Payments []int64 `json:"payments" nullable:"false" minItems:"1" maxItems:"100000"`
		}
	},
	) (*CategorizedOutput, error) {
		done, err := d.Transactions.Categorize(ctx, mustUser(ctx), in.Body.Payments, in.Body.Category)
		if err != nil {
			return nil, err
		}
		return &CategorizedOutput{Body: CategorizedBody{Payments: done.Payments, Left: done.Left, Undo: done.Undo}}, nil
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

	huma.Register(a, huma.Operation{
		OperationID: "list-transfer-sides",
		Method:      http.MethodGet,
		Path:        "/api/transactions/{id}/sides",
		Summary:     "Payments in other accounts that can be the other side of this one",
		Tags:        tags,
	}, func(ctx context.Context, in *TransactionPath) (*SidesOutput, error) {
		list, err := d.Transfers.Sides(ctx, mustUser(ctx), in.ID)
		if err != nil {
			return nil, err
		}
		out := &SidesOutput{}
		out.Body.Transactions = toTransactions(list)
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "set-transfer",
		Method:      http.MethodPut,
		Path:        "/api/transactions/{id}/transfer",
		Summary:     "Make a payment a transfer to an own account, chosen by hand",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		TransactionPath
		Body TransferFields
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Transfers.Mark(ctx, mustUser(ctx), in.ID, in.Body.Account, in.Body.Other))
	})

	huma.Register(a, huma.Operation{
		OperationID: "remove-transfer",
		Method:      http.MethodDelete,
		Path:        "/api/transactions/{id}/transfer",
		Summary:     "Say that a payment is no transfer: both sides go back to the rules",
		Tags:        tags,
	}, func(ctx context.Context, in *TransactionPath) (*DoneOutput, error) {
		return doneOutput(d.Transfers.Unmark(ctx, mustUser(ctx), in.ID))
	})

	huma.Register(a, huma.Operation{
		OperationID: "answer-transfer-check",
		Method:      http.MethodPost,
		Path:        "/api/transactions/{id}/transfer-answer",
		Summary:     "Answer whether a payment is a transfer; no is remembered",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		TransactionPath
		Body struct {
			Other int64 `json:"other,omitempty" doc:"The payment on the other side; missing: it is no transfer"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Transfers.Answer(ctx, mustUser(ctx), in.ID, in.Body.Other))
	})

	huma.Register(a, huma.Operation{
		OperationID: "set-withdrawal-wallet",
		Method:      http.MethodPut,
		Path:        "/api/transactions/{id}/wallet",
		Summary:     "Say whose wallet cash that was taken out went to",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		TransactionPath
		Body struct {
			Wallet int64 `json:"wallet,omitempty" doc:"A cash account; missing: nobody follows that cash, and it keeps its category"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Transfers.Withdrawal(ctx, mustUser(ctx), in.ID, in.Body.Wallet))
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-cash-count",
		Method:        http.MethodPost,
		Path:          "/api/cash-counts",
		Summary:       "Say how much cash there really is; the difference becomes one payment",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct{ Body CashCountFields }) (*CashCountOutput, error) {
		f := in.Body
		id, replaced, err := d.Transfers.Count(ctx, mustUser(ctx), service.CashCount{
			Account: f.Account, Date: f.Date, Amount: f.Amount, Category: f.Category,
		})
		if err != nil {
			return nil, err
		}
		out := &CashCountOutput{}
		out.Body.ID = id
		if replaced != nil {
			out.Body.Replaced = &CashCountFields{
				Account: replaced.Account, Date: replaced.Date, Amount: replaced.Amount, Category: replaced.Category,
			}
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "delete-cash-count",
		Method:        http.MethodDelete,
		Path:          "/api/cash-counts/{id}",
		Summary:       "Delete a count of the cash, with the payment it made",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		ID int64 `path:"id"`
	},
	) (*struct{}, error) {
		return nil, d.Transfers.DeleteCount(ctx, mustUser(ctx), in.ID)
	})
}

// CategorizedBody is what choosing a category for several payments did.
type CategorizedBody struct {
	Payments int   `json:"payments" doc:"How many payments have the category now"`
	Left     int   `json:"left" doc:"Transfers and payments of debts, left as they were"`
	Undo     int64 `json:"undo" doc:"Undoes it, while nothing else was changed; 0: nothing changed"`
}

// CategorizedOutput answers categorize-payments.
type CategorizedOutput struct {
	Body CategorizedBody
}

func cashOutput(id int64, err error) (*CashOutput, error) {
	if err != nil {
		return nil, err
	}
	out := &CashOutput{}
	out.Body.ID = id
	return out, nil
}
