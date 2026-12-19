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
}

// KnownName is an account number from a statement (later also a name from a transfer).
type KnownName struct {
	ID   int64  `json:"id"`
	Text string `json:"text"`
	From string `json:"from" enum:"statement,transfer"`
}

func toAccount(a service.Account) Account {
	out := Account{
		ID: a.ID,
		AccountFields: AccountFields{
			Bank: a.Bank, Type: a.Type, Label: a.Label, OpeningBalance: a.OpeningBalance,
			Tax: a.Tax.String, Since: a.Since.String,
		},
		Balance: a.Balance, Archived: a.Archived, HasPayments: a.HasPayments, NoStatements: a.NoStatements,
		KnownAs: make([]KnownName, len(a.Keys)),
	}
	for i, k := range a.Keys {
		out.KnownAs[i] = KnownName{ID: k.ID, Text: k.Shown, From: "statement"}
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
		Summary:       "Forget an account number Moneta learned from a statement",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		AccountPath
		Known int64 `path:"known"`
	},
	) (*struct{}, error) {
		return nil, d.Imports.ForgetKey(ctx, mustUser(ctx), in.ID, in.Known)
	})
}

func accountOutput(account service.Account, err error) (*AccountOutput, error) {
	if err != nil {
		return nil, err
	}
	return &AccountOutput{Body: toAccount(account)}, nil
}
