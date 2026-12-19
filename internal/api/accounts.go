package api

import (
	"context"
	"net/http"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// AccountFields is what the account form sends.
type AccountFields struct {
	Owner          *int64 `json:"owner,omitempty" doc:"The person who owns it; missing when the household shares it"`
	Bank           string `json:"bank" maxLength:"40" doc:"Empty for cash"`
	Type           string `json:"type" enum:"checking,card,savings,investment,cash,loan"`
	Label          string `json:"label" maxLength:"30" doc:"Tells two accounts with the same owner, bank and type apart"`
	OpeningBalance int64  `json:"openingBalance" doc:"Cents; negative when money is owed"`
	Tax            string `json:"tax,omitempty" enum:"pension,life" doc:"Investment accounts only: what paying in may give back"`
	Since          string `json:"since,omitempty" format:"date" doc:"Cash only, and needed there: the day of the opening balance"`
}

// accountInput is a function, not a method: Huma cannot link the schema of a type that
// embeds one with methods.
func accountInput(f AccountFields) service.AccountInput {
	return service.AccountInput{
		Owner: f.Owner, Bank: f.Bank, Type: f.Type, Label: f.Label,
		OpeningBalance: f.OpeningBalance, Tax: f.Tax, Since: f.Since,
	}
}

type Account struct {
	AccountFields
	ID          int64 `json:"id"`
	Balance     int64 `json:"balance" doc:"Cents: the opening balance and every payment since"`
	Archived    bool  `json:"archived" doc:"Hidden from pickers and totals; the history stays"`
	HasPayments bool  `json:"hasPayments"`
	// No statement was ever imported into it: a transfer to it gets its other side from Moneta.
	NoStatements bool        `json:"noStatements,omitempty" doc:"No statement was ever imported into it"`
	KnownAs      []KnownName `json:"knownAs,omitempty" nullable:"false" doc:"What Moneta learned to recognise it by"`
	Counted      *Counted    `json:"counted,omitempty" doc:"Cash only: the last count"`
}

// KnownName is an account number from a statement, or a name from a transfer.
type KnownName struct {
	ID   int64  `json:"id"`
	Text string `json:"text"`
	From string `json:"from" enum:"statement,transfer"`
}

// Counted is when people last counted the cash.
type Counted struct {
	Date       string `json:"date" format:"date"`
	Difference int64  `json:"difference" doc:"Cents Moneta did not know of; negative: money was missing"`
}

func toAccount(a service.Account) Account {
	out := Account{
		ID: a.ID,
		AccountFields: AccountFields{
			Bank: a.Bank, Type: a.Type, Label: a.Label, OpeningBalance: a.OpeningBalance,
			Tax: a.Tax.String, Since: a.Since.String,
		},
		Balance: a.Balance, Archived: a.Archived, HasPayments: a.HasPayments, NoStatements: a.NoStatements,
		KnownAs: make([]KnownName, 0, len(a.Keys)+len(a.Names)),
	}
	for _, k := range a.Keys {
		out.KnownAs = append(out.KnownAs, KnownName{ID: k.ID, Text: k.Shown, From: "statement"})
	}
	for _, n := range a.Names {
		out.KnownAs = append(out.KnownAs, KnownName{ID: n.ID, Text: n.Shown, From: "transfer"})
	}
	if a.Counted != nil {
		out.Counted = &Counted{Date: a.Counted.Date, Difference: a.Counted.Difference}
	}
	if a.OwnerID.Valid {
		out.Owner = &a.OwnerID.Int64
	}
	return out
}

type AccountsOutput struct {
	Body []Account `nullable:"false"`
}

type AccountOutput struct {
	Body Account
}

type AccountInput struct {
	Body AccountFields
}

type AccountPath struct {
	ID int64 `path:"id"`
}

type UpdateAccountInput struct {
	AccountPath
	Body AccountFields
}

type ArchiveAccountInput struct {
	AccountPath
	Body struct {
		Archived bool `json:"archived"`
	}
}

func registerAccounts(a huma.API, d Deps) {
	tags := []string{"accounts"}

	huma.Register(a, huma.Operation{
		OperationID: "list-accounts",
		Method:      http.MethodGet,
		Path:        "/api/accounts",
		Summary:     "All accounts of the household, archived ones too",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*AccountsOutput, error) {
		accounts, err := d.Accounts.List(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		out := &AccountsOutput{Body: make([]Account, len(accounts))}
		for i, account := range accounts {
			out.Body[i] = toAccount(account)
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-account",
		Method:        http.MethodPost,
		Path:          "/api/accounts",
		Summary:       "Add an account",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *AccountInput) (*AccountOutput, error) {
		return accountOutput(d.Accounts.Save(ctx, mustUser(ctx), 0, accountInput(in.Body)))
	})

	huma.Register(a, huma.Operation{
		OperationID: "update-account",
		Method:      http.MethodPut,
		Path:        "/api/accounts/{id}",
		Summary:     "Change an account",
		Tags:        tags,
	}, func(ctx context.Context, in *UpdateAccountInput) (*AccountOutput, error) {
		return accountOutput(d.Accounts.Save(ctx, mustUser(ctx), in.ID, accountInput(in.Body)))
	})

	huma.Register(a, huma.Operation{
		OperationID: "archive-account",
		Method:      http.MethodPut,
		Path:        "/api/accounts/{id}/archived",
		Summary:     "Archive an account, or bring it back",
		Tags:        tags,
	}, func(ctx context.Context, in *ArchiveAccountInput) (*AccountOutput, error) {
		return accountOutput(d.Accounts.SetArchived(ctx, mustUser(ctx), in.ID, in.Body.Archived))
	})

	huma.Register(a, huma.Operation{
		OperationID:   "delete-account",
		Method:        http.MethodDelete,
		Path:          "/api/accounts/{id}",
		Summary:       "Delete an account",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *AccountPath) (*struct{}, error) {
		return nil, d.Accounts.Delete(ctx, mustUser(ctx), in.ID)
	})

	huma.Register(a, huma.Operation{
		OperationID:   "forget-account-name",
		Method:        http.MethodDelete,
		Path:          "/api/accounts/{id}/known/{known}",
		Summary:       "Forget an account number or a name Moneta learned for an account",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		AccountPath
		Known int64  `path:"known"`
		From  string `query:"from" enum:"statement,transfer" default:"statement" doc:"Where Moneta learned it"`
	},
	) (*struct{}, error) {
		if in.From == "transfer" {
			return nil, d.Transfers.ForgetName(ctx, mustUser(ctx), in.ID, in.Known)
		}
		return nil, d.Imports.ForgetKey(ctx, mustUser(ctx), in.ID, in.Known)
	})
}

func accountOutput(account service.Account, err error) (*AccountOutput, error) {
	if err != nil {
		return nil, err
	}
	return &AccountOutput{Body: toAccount(account)}, nil
}
