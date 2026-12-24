package api

import (
	"context"
	"net/http"

	"moneta/internal/service"

	"github.com/danielgtaylor/huma/v2"
)

type Person struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Username string `json:"username,omitempty" doc:"Set when the person has or had a login"`
	Active   bool   `json:"active" doc:"The login works"`
	You      bool   `json:"you" doc:"The person who is logged in"`
	Accounts int64  `json:"accounts" doc:"How many accounts they own, archived ones included"`
}

// PersonFields is what the form of a person sends.
type PersonFields struct {
	Name     string `json:"name" maxLength:"100"`
	Login    bool   `json:"login" doc:"The person can log in"`
	Username string `json:"username" maxLength:"100" doc:"Needed when login is true"`
	Password string `json:"password" maxLength:"200" doc:"Empty keeps the password; a new login needs one"`
}

func (f PersonFields) input() service.PersonInput {
	return service.PersonInput{Name: f.Name, Login: f.Login, Username: f.Username, Password: f.Password}
}

type PeopleOutput struct {
	Body []Person `nullable:"false"`
}

type PersonInput struct {
	Body PersonFields
}

type PersonPath struct {
	ID int64 `path:"id"`
}

type UpdatePersonInput struct {
	PersonPath
	Body PersonFields
}

func registerPeople(a huma.API, d Deps) {
	tags := []string{"people"}

	huma.Register(a, huma.Operation{
		OperationID: "list-people",
		Method:      http.MethodGet,
		Path:        "/api/people",
		Summary:     "Everyone in the household, with and without a login",
		Tags:        tags,
	}, func(ctx context.Context, _ *struct{}) (*PeopleOutput, error) {
		user := mustUser(ctx)
		people, err := d.Auth.People(ctx, user)
		if err != nil {
			return nil, err
		}
		out := &PeopleOutput{Body: make([]Person, len(people))}
		for i, p := range people {
			out.Body[i] = Person{
				ID: p.ID, Name: p.DisplayName, Username: p.Username.String, Active: p.Active, You: p.ID == user.ID,
				Accounts: p.Accounts,
			}
		}
		return out, nil
	})

	huma.Register(a, huma.Operation{
		OperationID:   "add-person",
		Method:        http.MethodPost,
		Path:          "/api/people",
		Summary:       "Add someone to the household",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *PersonInput) (*struct{}, error) {
		_, err := d.Auth.AddPerson(ctx, mustUser(ctx), in.Body.input())
		return nil, err
	})

	huma.Register(a, huma.Operation{
		OperationID:   "update-person",
		Method:        http.MethodPut,
		Path:          "/api/people/{id}",
		Summary:       "Change someone's name or login",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *UpdatePersonInput) (*struct{}, error) {
		_, err := d.Auth.UpdatePerson(ctx, mustUser(ctx), in.ID, in.Body.input())
		return nil, err
	})

	huma.Register(a, huma.Operation{
		OperationID:   "remove-person",
		Method:        http.MethodDelete,
		Path:          "/api/people/{id}",
		Summary:       "Remove someone who owns no accounts",
		Tags:          tags,
		DefaultStatus: http.StatusNoContent,
	}, func(ctx context.Context, in *PersonPath) (*struct{}, error) {
		if err := d.Auth.RemovePerson(ctx, mustUser(ctx), in.ID); err != nil {
			return nil, err
		}
		return nil, d.Banks.Forget(in.ID)
	})
}
