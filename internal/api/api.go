// Package api holds the HTTP handlers. Handlers stay thin: validate input,
// call a service, shape the response. Business logic lives in internal/service.
package api

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
)

// Deps are the services the handlers need. It grows as milestones add services.
type Deps struct {
	Version string
}

// Register adds every API operation to the Huma API.
func Register(a huma.API, d Deps) {
	registerHealth(a, d)
}

type HealthOutput struct {
	Body struct {
		Status  string `json:"status" example:"ok" doc:"Always \"ok\" when the server answers"`
		Version string `json:"version" example:"1.2.3" doc:"The running app version"`
	}
}

func registerHealth(a huma.API, d Deps) {
	huma.Register(a, huma.Operation{
		OperationID: "get-health",
		Method:      http.MethodGet,
		Path:        "/api/health",
		Summary:     "Health and version",
		Tags:        []string{"system"},
	}, func(_ context.Context, _ *struct{}) (*HealthOutput, error) {
		out := &HealthOutput{}
		out.Body.Status = "ok"
		out.Body.Version = d.Version
		return out, nil
	})
}
