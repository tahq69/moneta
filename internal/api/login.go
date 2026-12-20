package api

import (
	"context"
	"errors"
	"net"
	"net/http"

	"moneta/internal/service"
	"moneta/internal/store/db"

	"github.com/danielgtaylor/huma/v2"
)

type (
	userKey struct{}
	pcKey   struct{}
)

// requireLogin loads the logged-in user and stops requests without one, unless the
// operation is public. It also notes whether the request comes from this computer.
func requireLogin(a huma.API, d Deps) func(huma.Context, func(huma.Context)) {
	return func(ctx huma.Context, next func(huma.Context)) {
		ctx = huma.WithValue(ctx, pcKey{}, fromThisPc(ctx.RemoteAddr()))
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

// fromThisPc is true when the request was made by the computer the app runs on: through the
// loopback address, or through one of its own addresses on the home network.
func fromThisPc(remote string) bool {
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return false
	}
	if ip.IsLoopback() {
		return true
	}
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return false
	}
	for _, addr := range addrs {
		if own, ok := addr.(*net.IPNet); ok && own.IP.Equal(ip) {
			return true
		}
	}
	return false
}

// onlyOnPc stops what belongs to the computer (folders, phone access, start with Windows) when a
// phone asks for it. The screens leave these out on a phone; this is the guard behind them.
func onlyOnPc(ctx context.Context) error {
	if pc, _ := ctx.Value(pcKey{}).(bool); !pc {
		return service.ErrOnlyOnPc
	}
	return nil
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
