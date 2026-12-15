package api

import (
	"context"
	"errors"
	"net/http"

	"moneta/internal/service"
	"moneta/internal/store/db"

	"github.com/danielgtaylor/huma/v2"
)

type userKey struct{}

// requireLogin loads the logged-in user and stops requests without one, unless the
// operation is public.
func requireLogin(a huma.API, d Deps) func(huma.Context, func(huma.Context)) {
	return func(ctx huma.Context, next func(huma.Context)) {
		user, err := sessionUser(ctx.Context(), d)
		switch {
		case err == nil:
			next(huma.WithValue(ctx, userKey{}, user))
		case errors.Is(err, service.ErrLoginRequired) && IsPublic(ctx.Operation()):
			next(ctx)
		default:
			// newError picks the right status for a known error.
			_ = huma.WriteErr(a, ctx, http.StatusInternalServerError, "", err)
		}
	}
}

func sessionUser(ctx context.Context, d Deps) (db.User, error) {
	userID, householdID, version, ok := d.Sessions.Current(ctx)
	if !ok {
		return db.User{}, service.ErrLoginRequired
	}
	return d.Auth.SessionUser(ctx, userID, householdID, version)
}

// currentUser returns the logged-in user. Queries filter by its HouseholdID.
func currentUser(ctx context.Context) (db.User, bool) {
	user, ok := ctx.Value(userKey{}).(db.User)
	return user, ok
}

// mustUser is for operations that are not public: requireLogin guarantees the user.
func mustUser(ctx context.Context) db.User {
	user, ok := currentUser(ctx)
	if !ok {
		panic("api: mustUser in an operation without login")
	}
	return user
}
