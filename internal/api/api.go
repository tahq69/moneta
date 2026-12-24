// Package api holds the HTTP handlers. Handlers stay thin: validate input,
// call a service, shape the response. Business logic lives in internal/service.
package api

import (
	"context"
	"net/http"

	"moneta/internal/service"
	"moneta/internal/session"
	"moneta/internal/update"

	"github.com/danielgtaylor/huma/v2"
)

// Deps are the services the handlers need. It grows as milestones add services.
type Deps struct {
	Version      string
	Auth         *service.Auth
	Accounts     *service.Accounts
	Imports      *service.Imports
	Categories   *service.Categories
	Transactions *service.Transactions
	Rules        *service.Rules
	Transfers    *service.Transfers
	Debts        *service.Debts
	Series       *service.Series
	Tags         *service.Tags
	Dashboard    *service.Dashboard
	Backups      *service.Backups
	Computer     *service.Computer
	Banks        *service.Banks
	Sessions     *session.Manager
	Updates      *update.Updater
}

// Register adds every API operation to the Huma API. Operations need a login unless
// they are wrapped in public().
func Register(a huma.API, d Deps) {
	a.UseMiddleware(requireLogin(a, d))
	registerHealth(a, d)
	registerSession(a, d)
	registerProfile(a, d)
	registerPeople(a, d)
	registerAccounts(a, d)
	registerImports(a, d)
	registerCategories(a, d)
	registerTransactions(a, d)
	registerRules(a, d)
	registerSavings(a, d)
	registerDebts(a, d)
	registerSeries(a, d)
	registerTags(a, d)
	registerDashboard(a, d)
	registerRuleSuggestions(a, d)
	registerUpdate(a, d)
	registerBackups(a, d)
	registerComputer(a, d)
	registerBanks(a, d)
}

const metaPublic = "public"

// public marks an operation that works without a login.
func public(op huma.Operation) huma.Operation {
	op.Metadata = map[string]any{metaPublic: true}
	return op
}

// IsPublic reports whether an operation works without a login.
func IsPublic(op *huma.Operation) bool { return op.Metadata[metaPublic] == true }

type HealthOutput struct {
	Body struct {
		Status  string `json:"status" example:"ok" doc:"Always \"ok\" when the server answers"`
		Version string `json:"version" example:"1.2.3" doc:"The running app version"`
	}
}

func registerHealth(a huma.API, d Deps) {
	huma.Register(a, public(huma.Operation{
		OperationID: "get-health",
		Method:      http.MethodGet,
		Path:        "/api/health",
		Summary:     "Health and version",
		Tags:        []string{"system"},
	}), func(_ context.Context, _ *struct{}) (*HealthOutput, error) {
		out := &HealthOutput{}
		out.Body.Status = "ok"
		out.Body.Version = d.Version
		return out, nil
	})
}
