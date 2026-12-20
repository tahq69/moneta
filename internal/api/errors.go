package api

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"moneta/internal/i18n"
	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

// Every error response goes through newError, so `detail` is always a translated text
// that can be shown to the user as it is.
func init() {
	huma.NewErrorWithContext = func(ctx huma.Context, status int, _ string, errs ...error) huma.StatusError {
		return newError(ctx.Context(), status, errs...)
	}
}

var kindStatus = map[service.Kind]int{
	service.KindInvalid:      http.StatusUnprocessableEntity,
	service.KindUnauthorized: http.StatusUnauthorized,
	service.KindNotFound:     http.StatusNotFound,
	service.KindConflict:     http.StatusConflict,
	service.KindUnavailable:  http.StatusServiceUnavailable,
	service.KindForbidden:    http.StatusForbidden,
	service.KindTooMany:      http.StatusTooManyRequests,
}

func newError(ctx context.Context, status int, errs ...error) huma.StatusError {
	key := "error.invalid_input"
	var known *service.Error
	switch err := errors.Join(errs...); {
	case errors.As(err, &known):
		key = known.Key
		status = kindStatus[known.Kind]
	case status >= http.StatusInternalServerError:
		key = "error.internal"
		slog.ErrorContext(ctx, "request failed", "err", err)
	default:
		logInvalid(ctx, status, errs)
	}
	return &huma.ErrorModel{
		Status: status,
		Title:  http.StatusText(status),
		Detail: i18n.T(i18n.Language(ctx), key),
	}
}

// logInvalid helps developers find a request that does not fit the API. It leaves the
// submitted values out: they can be personal.
func logInvalid(ctx context.Context, status int, errs []error) {
	for _, err := range errs {
		var detailer huma.ErrorDetailer
		if errors.As(err, &detailer) {
			d := detailer.ErrorDetail()
			slog.DebugContext(ctx, "invalid request", "status", status, "field", d.Location, "problem", d.Message)
		}
	}
}
