package api

import (
	"context"
	"net/http"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

type UpdateProfileInput struct {
	Body struct {
		DisplayName *string `json:"displayName,omitempty" maxLength:"100"`
		Language    *string `json:"language,omitempty" enum:"en,lv,ru"`
		Theme       *string `json:"theme,omitempty" enum:"light,dark,system"`

		RecentCategories *int64 `json:"recentCategories,omitempty" minimum:"0" maximum:"10"`
	}
}

type ChangePasswordInput struct {
	Body struct {
		CurrentPassword string `json:"currentPassword" maxLength:"200"`
		NewPassword     string `json:"newPassword" maxLength:"200"`
	}
}

func registerProfile(a huma.API, d Deps) {
	tags := []string{"profile"}

	huma.Register(a, huma.Operation{
		OperationID: "update-profile",
		Method:      http.MethodPatch,
		Path:        "/api/profile",
		Summary:     "Change your own name, language, theme or how many categories are used lately",
		Tags:        tags,
	}, func(ctx context.Context, in *UpdateProfileInput) (*UserOutput, error) {
		user, err := d.Auth.UpdateProfile(ctx, mustUser(ctx), service.ProfileInput{
			DisplayName: in.Body.DisplayName,
			Language:    in.Body.Language,
			Theme:       in.Body.Theme,

			RecentCategories: in.Body.RecentCategories,
		})
		if err != nil {
			return nil, err
		}
		return &UserOutput{Body: toUser(user)}, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "change-password",
		Method:        http.MethodPut,
		Path:          "/api/profile/password",
		Summary:       "Change your own password; other devices have to log in again",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *ChangePasswordInput) (*struct{}, error) {
		user, err := d.Auth.ChangePassword(ctx, mustUser(ctx), in.Body.CurrentPassword, in.Body.NewPassword)
		if err != nil {
			return nil, err
		}
		return nil, d.Sessions.Start(ctx, user)
	})
}
