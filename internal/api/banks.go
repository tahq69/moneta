package api

import (
	"context"
	"net/http"

	"moneta/internal/i18n"
	"moneta/internal/importer"
	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// BankAccount is an account at a bank.
type BankAccount struct {
	ID       int64  `json:"id"`
	Name     string `json:"name,omitempty" doc:"What the bank calls it"`
	Iban     string `json:"iban,omitempty"`
	Currency string `json:"currency" doc:"XXX: no single currency"`
	Account  int64  `json:"account,omitempty" doc:"The account in Moneta it is read into"`
	// The account in Moneta that has this account number.
	Suggested int64  `json:"suggested,omitempty"`
	Started   bool   `json:"started" doc:"The first reading was added"`
	Auto      bool   `json:"auto" doc:"Updated once a day"`
	Paused    bool   `json:"paused" doc:"An update was undone, so the daily ones stopped"`
	UpdatedAt string `json:"updatedAt,omitempty" format:"date-time"`
	Problem   string `json:"problem,omitempty" enum:"ended,limit,key,failed" doc:"Why the last update failed"`
}

// BankConnection is an agreed login of a person at a bank.
type BankConnection struct {
	ID         int64         `json:"id"`
	Bank       string        `json:"bank"`
	Person     string        `json:"person"`
	Own        bool          `json:"own" doc:"Of the person who asks: only they change it"`
	ValidUntil string        `json:"validUntil" format:"date-time"`
	DaysLeft   int           `json:"daysLeft"`
	Ended      bool          `json:"ended"`
	Accounts   []BankAccount `json:"accounts" nullable:"false"`
}

// HeldPayment is a payment of a bank that looks like one in Moneta.
type HeldPayment struct {
	ID          int64  `json:"id"`
	BankAccount int64  `json:"bankAccount"`
	Date        string `json:"date" format:"date"`
	Amount      int64  `json:"amount" doc:"Cents; negative = money out"`
	Who         string `json:"who,omitempty"`
	Description string `json:"description,omitempty"`
}

// BankOverview is the state of the bank connections.
type BankOverview struct {
	AppID       string           `json:"appId,omitempty" doc:"The application of the person who asks"`
	KeyLost     bool             `json:"keyLost" doc:"The key has to be added again"`
	ReturnPage  string           `json:"returnPage" doc:"The address to register at Enable Banking"`
	Connections []BankConnection `json:"connections" nullable:"false"`
	Held        []HeldPayment    `json:"held" nullable:"false"`
}

// Bank is a bank that can be connected.
type Bank struct {
	Name    string `json:"name"`
	Logo    string `json:"logo,omitempty"`
	Untried bool   `json:"untried" doc:"Nobody has tried it with Moneta"`
}

// BankLine is one payment of a reading.
type BankLine struct {
	ID          string `json:"id"`
	Status      string `json:"status" enum:"new,known,similar,skipped"`
	Date        string `json:"date" format:"date"`
	Who         string `json:"who,omitempty"`
	Description string `json:"description,omitempty"`
	Amount      int64  `json:"amount" doc:"Cents; negative = money out"`
	Problem     string `json:"problem,omitempty" doc:"Why it is left out"`
}

// BankReading is what a reading brought, or would bring.
type BankReading struct {
	Lines   []BankLine `json:"lines" nullable:"false"`
	From    string     `json:"from,omitempty" format:"date"`
	To      string     `json:"to,omitempty" format:"date"`
	Opening *int64     `json:"opening,omitempty" doc:"Cents: the balance before the first payment, for an account without payments"`
	Closing *int64     `json:"closing,omitempty" doc:"Cents: what the bank says is there"`
	Added   int        `json:"added"`
	Similar int        `json:"similar" doc:"Payments that are asked about"`
	Batch   int64      `json:"batch,omitempty" doc:"The import that was made, to undo it"`
}

type BankPath struct {
	ID int64 `path:"id"`
}

type bankOutput[T any] struct{ Body T }

func toBankOverview(o service.BankOverview) BankOverview {
	out := BankOverview{
		AppID: o.AppID, KeyLost: o.KeyLost, ReturnPage: o.ReturnPage,
		Connections: make([]BankConnection, len(o.Connections)), Held: make([]HeldPayment, len(o.Held)),
	}
	for i, c := range o.Connections {
		view := BankConnection{
			ID: c.ID, Bank: c.Bank, Person: c.Person, Own: c.Own, ValidUntil: c.ValidUntil,
			DaysLeft: c.DaysLeft, Ended: c.Ended, Accounts: make([]BankAccount, len(c.Accounts)),
		}
		for j, a := range c.Accounts {
			view.Accounts[j] = BankAccount{
				ID: a.ID, Name: a.Name, Iban: a.Iban, Currency: a.Currency, Account: a.AccountID.Int64,
				Suggested: a.Suggested, Started: a.Started, Auto: a.Auto, Paused: a.Paused,
				UpdatedAt: a.UpdatedAt.String, Problem: a.Problem,
			}
		}
		out.Connections[i] = view
	}
	for i, h := range o.Held {
		out.Held[i] = HeldPayment{
			ID: h.ID, BankAccount: h.BankAccountID, Date: h.BookedOn, Amount: h.Amount,
			Who: h.Counterparty, Description: h.Description,
		}
	}
	return out
}

func toBankReading(ctx context.Context, r service.BankReading) BankReading {
	out := BankReading{
		Lines: make([]BankLine, len(r.Result.Lines)), From: r.Result.From, To: r.Result.To,
		Opening: r.Result.Opening, Closing: r.Result.Closing, Batch: r.Batch,
	}
	for i, l := range r.Result.Lines {
		line := BankLine{
			ID: l.ID, Status: l.Status, Date: l.Date, Who: l.Who, Description: l.Description, Amount: l.Amount,
		}
		if l.Status == importer.StatusSkipped && l.Problem != "" {
			line.Problem = i18n.T(i18n.Language(ctx), l.Problem, l.Value)
		}
		switch l.Status {
		case importer.StatusNew:
			out.Added++
		case importer.StatusSimilar:
			out.Similar++
		}
		out.Lines[i] = line
	}
	return out
}

func registerBanks(a huma.API, d Deps) {
	tags := []string{"banks"}
	op := func(id, method, path, summary string, status int) huma.Operation {
		return huma.Operation{OperationID: id, Method: method, Path: path, Summary: summary, Tags: tags, DefaultStatus: status}
	}
	overview := func(ctx context.Context) (*bankOutput[BankOverview], error) {
		o, err := d.Banks.Overview(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		return &bankOutput[BankOverview]{Body: toBankOverview(o)}, nil
	}
	reading := func(ctx context.Context, r service.BankReading, err error) (*bankOutput[BankReading], error) {
		if err != nil {
			return nil, err
		}
		return &bankOutput[BankReading]{Body: toBankReading(ctx, r)}, nil
	}

	huma.Register(a, op("get-bank-connections", http.MethodGet, "/api/banks", "The bank connections of the household", 0),
		func(ctx context.Context, _ *struct{}) (*bankOutput[BankOverview], error) { return overview(ctx) })

	// Keys and logins at banks belong to the computer: a phone cannot add them.
	save := op("save-bank-key", http.MethodPut, "/api/banks/key", "Add your application of Enable Banking", http.StatusNoContent)
	save.MaxBodyBytes = 2 * service.MaxKeyBytes
	huma.Register(a, save, func(ctx context.Context, in *struct {
		Body struct {
			AppID    string `json:"appId,omitempty" maxLength:"64" doc:"Without it, the name of the file"`
			FileName string `json:"fileName" maxLength:"255"`
			Content  []byte `json:"content" doc:"The key file, base64"`
		}
	},
	) (*struct{}, error) {
		if err := onlyOnPc(ctx); err != nil {
			return nil, err
		}
		return nil, d.Banks.SaveKey(ctx, mustUser(ctx), in.Body.AppID, in.Body.FileName, in.Body.Content)
	})

	huma.Register(a, op("delete-bank-key", http.MethodDelete, "/api/banks/key", "Forget your key and end your connections", http.StatusNoContent),
		func(ctx context.Context, _ *struct{}) (*struct{}, error) {
			return nil, d.Banks.DeleteKey(ctx, mustUser(ctx))
		})

	huma.Register(a, op("list-banks", http.MethodGet, "/api/banks/available", "The banks that can be connected", 0),
		func(ctx context.Context, _ *struct{}) (*struct {
			Body []Bank `nullable:"false"`
		}, error,
		) {
			banks, err := d.Banks.List(ctx, mustUser(ctx))
			if err != nil {
				return nil, err
			}
			out := &struct {
				Body []Bank `nullable:"false"`
			}{Body: make([]Bank, len(banks))}
			for i, b := range banks {
				out.Body[i] = Bank(b)
			}
			return out, nil
		})

	huma.Register(a, op("start-bank-login", http.MethodPost, "/api/banks/logins", "Go to a bank to agree", 0),
		func(ctx context.Context, in *struct {
			Body struct {
				Bank string `json:"bank" maxLength:"100"`
				From string `json:"from" maxLength:"64" doc:"The address Moneta is open at, to come back to"`
			}
		},
		) (*bankOutput[struct {
			URL string `json:"url"`
		}], error,
		) {
			if err := onlyOnPc(ctx); err != nil {
				return nil, err
			}
			address, err := d.Banks.StartLogin(ctx, mustUser(ctx), in.Body.Bank, in.Body.From, i18n.Language(ctx))
			if err != nil {
				return nil, err
			}
			out := &bankOutput[struct {
				URL string `json:"url"`
			}]{}
			out.Body.URL = address
			return out, nil
		})

	huma.Register(a, op("finish-bank-login", http.MethodPost, "/api/banks/logins/finish", "Connect with what the bank sent back", 0),
		func(ctx context.Context, in *struct {
			Body struct {
				State string `json:"state" maxLength:"128"`
				Code  string `json:"code" maxLength:"2048"`
			}
		},
		) (*bankOutput[BankOverview], error) {
			if err := onlyOnPc(ctx); err != nil {
				return nil, err
			}
			if _, err := d.Banks.FinishLogin(ctx, mustUser(ctx), in.Body.State, in.Body.Code); err != nil {
				return nil, err
			}
			return overview(ctx)
		})

	huma.Register(a, op("disconnect-bank", http.MethodDelete, "/api/banks/connections/{id}", "End a connection; the payments stay", http.StatusNoContent),
		func(ctx context.Context, in *BankPath) (*struct{}, error) {
			return nil, d.Banks.Disconnect(ctx, mustUser(ctx), in.ID)
		})

	huma.Register(a, op("match-bank-account", http.MethodPut, "/api/banks/accounts/{id}/match", "Choose the account a bank account is read into", http.StatusNoContent),
		func(ctx context.Context, in *struct {
			BankPath
			Body struct {
				Account int64 `json:"account" doc:"0: this one is not read"`
			}
		},
		) (*struct{}, error) {
			return nil, d.Banks.Match(ctx, mustUser(ctx), in.ID, in.Body.Account)
		})

	huma.Register(a, op("set-bank-auto", http.MethodPut, "/api/banks/accounts/{id}/auto", "Switch the daily update", http.StatusNoContent),
		func(ctx context.Context, in *struct {
			BankPath
			Body struct {
				Auto bool `json:"auto"`
			}
		},
		) (*struct{}, error) {
			return nil, d.Banks.SetAuto(ctx, mustUser(ctx), in.ID, in.Body.Auto)
		})

	huma.Register(a, op("preview-bank-reading", http.MethodPost, "/api/banks/accounts/{id}/preview", "What a reading would bring; nothing is saved", 0),
		func(ctx context.Context, in *BankPath) (*bankOutput[BankReading], error) {
			r, err := d.Banks.Preview(ctx, mustUser(ctx), in.ID)
			return reading(ctx, r, err)
		})

	huma.Register(a, op("update-bank-account", http.MethodPost, "/api/banks/accounts/{id}/update", "Read an account now", 0),
		func(ctx context.Context, in *struct {
			BankPath
			Body struct {
				Take []string `json:"take,omitempty" maxItems:"500" doc:"Similar payments of the first reading that are other ones"`
			}
		},
		) (*bankOutput[BankReading], error) {
			r, err := d.Banks.Update(ctx, mustUser(ctx), in.ID, in.Body.Take)
			return reading(ctx, r, err)
		})

	huma.Register(a, op("add-held-payment", http.MethodPost, "/api/banks/held/{id}/add", "It is another payment: add it", http.StatusNoContent),
		func(ctx context.Context, in *BankPath) (*struct{}, error) {
			return nil, d.Banks.AddHeld(ctx, mustUser(ctx), in.ID)
		})

	huma.Register(a, op("leave-out-held-payment", http.MethodPost, "/api/banks/held/{id}/leave-out", "It is in Moneta already", http.StatusNoContent),
		func(ctx context.Context, in *BankPath) (*struct{}, error) {
			return nil, d.Banks.LeaveOutHeld(ctx, mustUser(ctx), in.ID)
		})
}
