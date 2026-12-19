package api

import (
	"context"
	"net/http"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

func registerDebts(a huma.API, d Deps) {
	registerDebtPayments(a, d)
	registerDebtPages(a, d)
}

// registerDebtPayments: saying by hand that a payment pays a debt, or that it does not.
func registerDebtPayments(a huma.API, d Deps) {
	tags := []string{"transactions"}

	huma.Register(a, huma.Operation{
		OperationID: "set-debt-payment",
		Method:      http.MethodPut,
		Path:        "/api/transactions/{id}/debt",
		Summary:     "Say by hand that a payment pays a debt, and how much of it is interest",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		TransactionPath
		Body DebtLink
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Debts.MarkPayment(ctx, mustUser(ctx), in.ID, in.Body.ID, in.Body.Interest))
	})

	huma.Register(a, huma.Operation{
		OperationID: "remove-debt-payment",
		Method:      http.MethodDelete,
		Path:        "/api/transactions/{id}/debt",
		Summary:     "Say that a payment does not pay a debt; rules leave it alone then",
		Tags:        tags,
	}, func(ctx context.Context, in *TransactionPath) (*DoneOutput, error) {
		return doneOutput(d.Debts.UnmarkPayment(ctx, mustUser(ctx), in.ID))
	})
}

// registerDebtPages: the debts, the plan, one debt and its schedule.
func registerDebtPages(a huma.API, d Deps) {
	tags := []string{"debts"}
	defer scheduleEnums(a)

	huma.Register(a, huma.Operation{
		OperationID: "get-debts",
		Method:      http.MethodGet,
		Path:        "/api/debts",
		Summary:     "The debts, the plan and what it does, the progress and the unknown loans",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*struct{ Body DebtsOverview }, error) {
		o, err := d.Debts.Overview(ctx, mustUser(ctx))
		if err != nil {
			return nil, err
		}
		return &struct{ Body DebtsOverview }{Body: toDebtsOverview(o)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-debt",
		Method:        http.MethodPost,
		Path:          "/api/debts",
		Summary:       "Add a debt",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct{ Body DebtFields }) (*DebtIDOutput, error) {
		return debtIDOutput(d.Debts.Save(ctx, mustUser(ctx), 0, in.Body.fields()))
	})

	huma.Register(a, huma.Operation{
		OperationID: "preview-debt-plan",
		Method:      http.MethodPost,
		Path:        "/api/debts/preview",
		Summary:     "What a plan, and maybe one more payment, would do; nothing is saved",
		Tags:        tags,
	}, func(ctx context.Context, in *PreviewDebtPlanInput) (*struct{ Body DebtPayoff }, error) {
		var lumps map[string]int64
		if in.Body.Once != nil {
			lumps = map[string]int64{in.Body.Once.Month: in.Body.Once.Amount}
		}
		p, err := d.Debts.Preview(ctx, mustUser(ctx), in.Body.Plan.plan(), lumps)
		if err != nil {
			return nil, err
		}
		return &struct{ Body DebtPayoff }{Body: toDebtPayoff(p)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "save-debt-plan",
		Method:        http.MethodPut,
		Path:          "/api/debts/plan",
		Summary:       "Save the plan; progress is measured against it",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct{ Body DebtPlan }) (*struct{}, error) {
		return nil, d.Debts.SavePlan(ctx, mustUser(ctx), in.Body.plan())
	})

	huma.Register(a, huma.Operation{
		OperationID: "get-debt",
		Method:      http.MethodGet,
		Path:        "/api/debts/{id}",
		Summary:     "One debt: its schedule, payments, course and rules",
		Tags:        tags,
	}, func(ctx context.Context, in *DebtPath) (*struct{ Body DebtDetails }, error) {
		user := mustUser(ctx)
		details, err := d.Debts.Details(ctx, user, in.ID)
		if err != nil {
			return nil, err
		}
		rules, err := d.Debts.RulesOf(ctx, user, in.ID)
		if err != nil {
			return nil, err
		}
		return &struct{ Body DebtDetails }{Body: toDebtDetails(details, rules)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "update-debt",
		Method:        http.MethodPut,
		Path:          "/api/debts/{id}",
		Summary:       "Change a debt",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		DebtPath
		Body DebtFields
	},
	) (*struct{}, error) {
		_, err := d.Debts.Save(ctx, mustUser(ctx), in.ID, in.Body.fields())
		return nil, err
	})

	huma.Register(a, huma.Operation{
		OperationID: "set-debt-closed",
		Method:      http.MethodPut,
		Path:        "/api/debts/{id}/closed",
		Summary:     "Close a debt (it is paid off) or open it again",
		Tags:        tags,
	}, func(ctx context.Context, in *struct {
		DebtPath
		Body struct {
			Closed bool `json:"closed"`
		}
	},
	) (*DoneOutput, error) {
		return doneOutput(d.Debts.SetClosed(ctx, mustUser(ctx), in.ID, in.Body.Closed))
	})

	huma.Register(a, huma.Operation{
		OperationID: "delete-debt",
		Method:      http.MethodDelete,
		Path:        "/api/debts/{id}",
		Summary:     "Delete a debt: its payments are nothing again and its rules go; it can be undone",
		Tags:        tags,
	}, func(ctx context.Context, in *DebtPath) (*DoneOutput, error) {
		return doneOutput(d.Debts.Delete(ctx, mustUser(ctx), in.ID))
	})

	huma.Register(a, huma.Operation{
		OperationID:   "create-instalment",
		Method:        http.MethodPost,
		Path:          "/api/debts/{id}/instalments",
		Summary:       "Add an instalment to the schedule of a debt",
		Tags:          tags,
		DefaultStatus: http.StatusCreated,
	}, func(ctx context.Context, in *struct {
		DebtPath
		Body InstalmentFields
	},
	) (*DebtIDOutput, error) {
		return debtIDOutput(d.Debts.SaveInstalment(ctx, mustUser(ctx), in.ID, 0, in.Body.fields()))
	})

	huma.Register(a, huma.Operation{
		OperationID:   "update-instalment",
		Method:        http.MethodPut,
		Path:          "/api/debts/{id}/instalments/{instalment}",
		Summary:       "Change an instalment",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *struct {
		InstalmentPath
		Body InstalmentFields
	},
	) (*struct{}, error) {
		_, err := d.Debts.SaveInstalment(ctx, mustUser(ctx), in.ID, in.Instalment, in.Body.fields())
		return nil, err
	})

	huma.Register(a, huma.Operation{
		OperationID: "delete-instalment",
		Method:      http.MethodDelete,
		Path:        "/api/debts/{id}/instalments/{instalment}",
		Summary:     "Delete an instalment; it can be undone",
		Tags:        tags,
	}, func(ctx context.Context, in *InstalmentPath) (*DoneOutput, error) {
		if in.Instalment == 0 {
			return nil, service.ErrNotFound
		}
		return doneOutput(d.Debts.DeleteInstalment(ctx, mustUser(ctx), in.ID, in.Instalment))
	})

	huma.Register(a, huma.Operation{
		OperationID: "clear-debt-schedule",
		Method:      http.MethodDelete,
		Path:        "/api/debts/{id}/instalments",
		Summary:     "Delete the whole schedule of a debt; it can be undone",
		Tags:        tags,
	}, func(ctx context.Context, in *DebtPath) (*DoneOutput, error) {
		return doneOutput(d.Debts.DeleteInstalment(ctx, mustUser(ctx), in.ID, 0))
	})

	huma.Register(a, huma.Operation{
		OperationID:  "read-debt-schedule",
		Method:       http.MethodPost,
		Path:         "/api/debts/{id}/schedule/read",
		Summary:      "What a schedule of the lender means; nothing is saved",
		Tags:         tags,
		MaxBodyBytes: maxStatementBytes,
	}, func(ctx context.Context, in *ReadScheduleInput) (*struct{ Body ScheduleReading }, error) {
		r, err := d.Debts.ReadSchedule(ctx, mustUser(ctx), in.ID, in.Body.File, in.Body.Settings)
		if err != nil {
			return nil, err
		}
		return &struct{ Body ScheduleReading }{Body: toScheduleReading(ctx, r)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "save-debt-schedule",
		Method:        http.MethodPut,
		Path:          "/api/debts/{id}/schedule",
		Summary:       "Put the instalments of a schedule in the place of the schedule of the debt",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
		MaxBodyBytes:  maxStatementBytes,
	}, func(ctx context.Context, in *SaveScheduleInput) (*struct{}, error) {
		return nil, d.Debts.SaveSchedule(ctx, mustUser(ctx), in.ID, in.Body.File, in.Body.Settings)
	})
}
