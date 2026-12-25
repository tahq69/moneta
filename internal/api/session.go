package api

import (
	"bytes"
	"context"
	"net/http"

	"moneta/internal/service"
	"moneta/internal/store/db"

	"github.com/danielgtaylor/huma/v2"
)

type User struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"displayName"`
	Language    string `json:"language" enum:"en,lv,ru"`
	Theme       string `json:"theme" enum:"light,dark,system"`

	RecentCategories int64 `json:"recentCategories" doc:"How many categories Used lately shows; 0 leaves it out"`
}

func toUser(u db.User) User {
	return User{ID: u.ID, Username: u.Username.String, DisplayName: u.DisplayName, Language: u.Language, Theme: u.Theme, RecentCategories: u.RecentCategories}
}

type UserOutput struct{ Body User }

type SessionOutput struct {
	Body struct {
		SetupRequired   bool   `json:"setupRequired" doc:"True on the first run: nothing is set up yet"`
		DefaultLanguage string `json:"defaultLanguage,omitempty" enum:"en,lv,ru" doc:"The household's language, for the login page"`
		User            *User  `json:"user,omitempty" doc:"The logged-in user; missing when nobody is logged in"`
		Version         string `json:"version" doc:"The running app version"`
	}
}

type SetupInput struct {
	Body struct {
		Language      string          `json:"language" enum:"en,lv,ru"`
		HouseholdName string          `json:"householdName" maxLength:"100"`
		People        []PersonFields  `json:"people" nullable:"false" minItems:"1" maxItems:"20" doc:"Everyone in the household; the first is the person setting it up, who always gets a login"`
		Accounts      []AccountFields `json:"accounts" nullable:"false" maxItems:"100" doc:"owner is the index of the person in people here, not an id"`
		Rules         []string        `json:"rules,omitempty" nullable:"false" maxItems:"500" doc:"Ready-made rules to start with, by their keys (pack/rule)"`
	}
}

// A household's database is a few megabytes; this leaves room for many years.
const maxBackupBytes = 200 << 20

type RestoreInput struct {
	RawBody []byte `contentType:"application/octet-stream" doc:"The backup file (moneta-….db)"`
}

type LoginInput struct {
	Body struct {
		Username string `json:"username" maxLength:"100"`
		Password string `json:"password" maxLength:"200"`
	}
}

func registerSession(a huma.API, d Deps) {
	tags := []string{"session"}

	huma.Register(a, public(huma.Operation{
		OperationID: "get-session",
		Method:      http.MethodGet,
		Path:        "/api/session",
		Summary:     "Who is logged in, and whether the app still needs its first setup",
		Tags:        tags,
	}), func(ctx context.Context, _ *struct{}) (*SessionOutput, error) {
		out := &SessionOutput{}
		out.Body.Version = d.Version
		if user, ok := currentUser(ctx); ok {
			u := toUser(user)
			out.Body.User = &u
		}
		var err error
		if out.Body.SetupRequired, err = d.Auth.SetupRequired(ctx); err != nil {
			return nil, err
		}
		if out.Body.DefaultLanguage, err = d.Auth.DefaultLanguage(ctx); err != nil {
			return nil, err
		}
		return out, nil
	})

	huma.Register(a, public(huma.Operation{
		OperationID: "set-up",
		Method:      http.MethodPost,
		Path:        "/api/setup",
		Summary:     "First run: create the household with its people and accounts, and log in",
		Tags:        tags,
	}), func(ctx context.Context, in *SetupInput) (*UserOutput, error) {
		setup := service.SetupInput{Language: in.Body.Language, HouseholdName: in.Body.HouseholdName, Rules: in.Body.Rules}
		for _, p := range in.Body.People {
			setup.People = append(setup.People, p.input())
		}
		for _, account := range in.Body.Accounts {
			setup.Accounts = append(setup.Accounts, accountInput(account))
		}
		user, err := d.Auth.Setup(ctx, setup)
		if err != nil {
			return nil, err
		}
		return startSession(ctx, d, user)
	})

	huma.Register(a, public(huma.Operation{
		OperationID:   "restore-first-run",
		Method:        http.MethodPost,
		Path:          "/api/setup/restore",
		Summary:       "First run: restore a backup file instead; everybody logs in afterwards",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
		MaxBodyBytes:  maxBackupBytes,
	}), func(ctx context.Context, in *RestoreInput) (*struct{}, error) {
		return nil, d.Auth.Restore(ctx, bytes.NewReader(in.RawBody))
	})

	huma.Register(a, public(huma.Operation{
		OperationID: "log-in",
		Method:      http.MethodPost,
		Path:        "/api/session",
		Summary:     "Log in",
		Tags:        tags,
	}), func(ctx context.Context, in *LoginInput) (*UserOutput, error) {
		user, err := d.Auth.Login(ctx, in.Body.Username, in.Body.Password)
		if err != nil {
			return nil, err
		}
		return startSession(ctx, d, user)
	})

	huma.Register(a, public(huma.Operation{
		OperationID:   "log-out",
		Method:        http.MethodDelete,
		Path:          "/api/session",
		Summary:       "Log out",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}), func(ctx context.Context, _ *struct{}) (*struct{}, error) {
		return nil, d.Sessions.End(ctx)
	})
}

func startSession(ctx context.Context, d Deps, user db.User) (*UserOutput, error) {
	if err := d.Sessions.Start(ctx, user); err != nil {
		return nil, err
	}
	return &UserOutput{Body: toUser(user)}, nil
}
