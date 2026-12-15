package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"moneta/internal/i18n"
	"moneta/internal/service"
	"moneta/internal/update"

	"github.com/danielgtaylor/huma/v2"
)

type AvailableUpdate struct {
	Version string   `json:"version" example:"1.2.4"`
	Notes   []string `json:"notes" nullable:"false" doc:"What is new, in the user's language; can be empty"`
}

type UpdateOutput struct {
	Body struct {
		Enabled   bool             `json:"enabled" doc:"False for developer builds, which do not update"`
		CheckedAt *time.Time       `json:"checkedAt,omitempty" doc:"The last successful check"`
		Available *AvailableUpdate `json:"available,omitempty" doc:"The newer version, if there is one"`
	}
}

func registerUpdate(a huma.API, d Deps) {
	tags := []string{"update"}

	huma.Register(a, huma.Operation{
		OperationID: "get-update",
		Method:      http.MethodGet,
		Path:        "/api/update",
		Summary:     "Whether a newer version is known, without asking the internet",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*UpdateOutput, error) {
		return updateOutput(ctx, d.Updates), nil
	})

	huma.Register(a, huma.Operation{
		OperationID: "check-for-update",
		Method:      http.MethodPost,
		Path:        "/api/update/check",
		Summary:     "Look for a newer version now",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*UpdateOutput, error) {
		if err := d.Updates.Check(ctx); err != nil {
			slog.WarnContext(ctx, "the update check failed", "err", err)
			return nil, service.ErrUpdateCheckFailed
		}
		return updateOutput(ctx, d.Updates), nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "install-update",
		Method:        http.MethodPost,
		Path:          "/api/update/install",
		Summary:       "Download the newer version and install it; the app then quits and starts again",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, _ *struct{}) (*struct{}, error) {
		err := d.Updates.InstallLatest(ctx)
		switch {
		case err == nil:
			return nil, nil
		case errors.Is(err, update.ErrBusy):
			return nil, service.ErrUpdateRunning
		case errors.Is(err, update.ErrNothingNew):
			return nil, service.ErrNoUpdate
		default:
			slog.ErrorContext(ctx, "the update failed", "err", err)
			return nil, service.ErrUpdateFailed
		}
	})
}

func updateOutput(ctx context.Context, u *update.Updater) *UpdateOutput {
	out := &UpdateOutput{}
	out.Body.Enabled = u.Enabled()
	if checked := u.Load().CheckedAt; !checked.IsZero() {
		out.Body.CheckedAt = &checked
	}
	if r := u.Available(); r != nil {
		notes := r.Notes[i18n.Language(ctx)]
		if len(notes) == 0 {
			notes = r.Notes[i18n.Default]
		}
		out.Body.Available = &AvailableUpdate{Version: r.Version, Notes: append([]string{}, notes...)}
	}
	return out
}
