package api

import (
	"context"
	"net/http"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// Move is a transfer that touches a savings account, or two that are one move through another
// account.
type Move struct {
	ID      int64   `json:"id" doc:"The transfer; of a move through another account, the one that came in"`
	Date    string  `json:"date" format:"date"`
	Amount  int64   `json:"amount" doc:"Cents, positive"`
	From    int64   `json:"from,omitempty" doc:"Missing: an own account that is not in Moneta"`
	To      int64   `json:"to,omitempty" doc:"Missing: an own account that is not in Moneta"`
	Through int64   `json:"through,omitempty" doc:"It went through this account on the way: two transfers that are one move"`
	Counted bool    `json:"counted" doc:"False: people do not want it in the sums"`
	Parts   []int64 `json:"parts,omitempty" nullable:"false" doc:"Of a move through another account: the transfer out, then the one in"`
}

func toMove(m service.Move) Move {
	return Move{ID: m.ID, Date: m.Date, Amount: m.Amount, From: m.From, To: m.To, Through: m.Through, Counted: m.Counted, Parts: m.Parts}
}

// ChainHint is money that left savings and soon came to other savings: maybe one move.
type ChainHint struct {
	ID  int64 `json:"id" doc:"The transfer out"`
	Out Move  `json:"out"`
	In  Move  `json:"in"`
}

type SavingsOutput struct {
	Body struct {
		Year   int         `json:"year"`
		Years  []int       `json:"years" nullable:"false" doc:"All years with moves, the oldest first"`
		Moves  []Move      `json:"moves" nullable:"false" doc:"Of the year, the newest first"`
		Income []int64     `json:"income" nullable:"false" doc:"Cents that came in to the household in each month, January first"`
		Hints  []ChainHint `json:"hints" nullable:"false"`
	}
}

type TransferPath struct {
	ID int64 `path:"id"`
}

func registerSavings(a huma.API, d Deps) {
	tags := []string{"savings"}

	huma.Register(a, huma.Operation{
		OperationID: "get-savings",
		Method:      http.MethodGet,
		Path:        "/api/savings",
		Summary:     "A year of savings: what was paid in and taken out, the income, and moves that may be one",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		Year int `query:"year" minimum:"0" maximum:"9999" doc:"Missing: the newest year that has moves"`
	},
	) (*SavingsOutput, error) {
		y, err := d.Transfers.Savings(ctx, mustUser(ctx), in.Year)
		if err != nil {
			return nil, err
		}
		out := &SavingsOutput{}
		out.Body.Year, out.Body.Years, out.Body.Income = y.Year, append([]int{}, y.Years...), y.Income[:]
		out.Body.Moves = make([]Move, len(y.Moves))
		for i, m := range y.Moves {
			out.Body.Moves[i] = toMove(m)
		}
		out.Body.Hints = make([]ChainHint, len(y.Hints))
		for i, h := range y.Hints {
			out.Body.Hints[i] = ChainHint{ID: h.Out.ID, Out: toMove(h.Out), In: toMove(h.In)}
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "answer-savings-chain",
		Method:        http.MethodPost,
		Path:          "/api/savings/chains",
		Summary:       "Say whether two transfers are one move of savings through another account",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		Body struct {
			Out int64 `json:"out" doc:"The transfer that took the money out"`
			In  int64 `json:"in" doc:"The transfer that paid it in"`
			One bool  `json:"one" doc:"False: they are two moves; that is remembered"`
		}
	},
	) (*struct{}, error) {
		return nil, d.Transfers.AnswerChain(ctx, mustUser(ctx), in.Body.Out, in.Body.In, in.Body.One)
	})

	huma.Register(a, huma.Operation{
		OperationID:   "forget-savings-chain",
		Method:        http.MethodDelete,
		Path:          "/api/savings/chains",
		Summary:       "Take back the answer that two transfers are two moves",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		Out int64 `query:"out" required:"true"`
		In  int64 `query:"in" required:"true"`
	},
	) (*struct{}, error) {
		return nil, d.Transfers.ForgetChain(ctx, mustUser(ctx), in.Out, in.In)
	})

	huma.Register(a, huma.Operation{
		OperationID:   "split-move",
		Method:        http.MethodDelete,
		Path:          "/api/transfers/{id}/group",
		Summary:       "Make one move through another account two transfers again",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *TransferPath) (*struct{}, error) {
		return nil, d.Transfers.Split(ctx, mustUser(ctx), in.ID)
	})

	huma.Register(a, huma.Operation{
		OperationID:   "set-transfer-counted",
		Method:        http.MethodPut,
		Path:          "/api/transfers/{id}/counted",
		Summary:       "Put a transfer into the sums of savings, or leave it out",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		TransferPath
		Body struct {
			Counted bool `json:"counted"`
		}
	},
	) (*struct{}, error) {
		return nil, d.Transfers.SetCounted(ctx, mustUser(ctx), in.ID, in.Body.Counted)
	})
}
