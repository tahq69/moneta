package server

import (
	"fmt"
	"net/http"
	"testing"

	"moneta/internal/i18n"
)

type personBody struct {
	ID       int64
	Name     string
	Username string
	Active   bool
	You      bool
	Accounts int64
}

func (c *client) people() []personBody {
	c.app.t.Helper()
	var people []personBody
	c.do(http.MethodGet, "/api/people", nil).want(http.StatusOK).decode(&people)
	return people
}

// person finds someone by name in the household's list.
func (c *client) person(name string) personBody {
	c.app.t.Helper()
	for _, p := range c.people() {
		if p.Name == name {
			return p
		}
	}
	c.app.t.Fatalf("no person %q", name)
	return personBody{}
}

func personPath(id int64) string { return fmt.Sprintf("/api/people/%d", id) }

// wantError checks the status and that the message is the translated text of key.
func (r *response) wantError(status int, key string) {
	r.t.Helper()
	if got, want := r.want(status).detail(), i18n.T("en", key); got != want {
		r.t.Fatalf("detail = %q, want %q", got, want)
	}
}

func TestPeople(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()

	if got := c.people(); len(got) != 1 || got[0].Name != "Anna" || got[0].Username != "анна" || !got[0].Active || !got[0].You {
		t.Fatalf("after setup: %+v", got)
	}

	// A child without a login, and a second adult who logs in.
	c.do(http.MethodPost, "/api/people", obj{"name": " Mia ", "login": false, "username": "", "password": ""}).
		want(http.StatusNoContent)
	c.do(http.MethodPost, "/api/people", obj{"name": "Jānis", "login": true, "username": "Janis", "password": testPassword}).
		want(http.StatusNoContent)
	if mia := c.person("Mia"); mia.Username != "" || mia.Active || mia.You {
		t.Fatalf("Mia = %+v, want no login", mia)
	}
	janis := app.client()
	janis.login("janis", testPassword).want(http.StatusOK)

	// Usernames are unique in any letter case, also across households.
	c.do(http.MethodPost, "/api/people", obj{"name": "J", "login": true, "username": "JANIS", "password": testPassword}).
		wantError(http.StatusConflict, "error.username_taken")
	// A new login needs a password.
	c.do(http.MethodPost, "/api/people", obj{"name": "K", "login": true, "username": "k", "password": ""}).
		wantError(http.StatusUnprocessableEntity, "error.password_too_short")

	// Switching a login off ends its sessions; switching it on again keeps the password.
	id := c.person("Jānis").ID
	c.do(http.MethodPut, personPath(id), obj{"name": "Jānis", "login": false, "username": "janis", "password": ""}).
		want(http.StatusNoContent)
	janis.do(http.MethodGet, "/api/people", nil).want(http.StatusUnauthorized)
	app.client().login("janis", testPassword).want(http.StatusUnauthorized)
	if p := c.person("Jānis"); p.Active || p.Username != "janis" {
		t.Fatalf("switched off: %+v, want the username kept", p)
	}
	c.do(http.MethodPut, personPath(id), obj{"name": "Jānis", "login": true, "username": "janis", "password": ""}).
		want(http.StatusNoContent)
	app.client().login("janis", testPassword).want(http.StatusOK)

	// A new password from Members ends the old sessions.
	janis = app.client()
	janis.login("janis", testPassword).want(http.StatusOK)
	c.do(http.MethodPut, personPath(id), obj{"name": "Jānis", "login": true, "username": "janis", "password": "jauna parole"}).
		want(http.StatusNoContent)
	janis.do(http.MethodGet, "/api/people", nil).want(http.StatusUnauthorized)
	app.client().login("janis", "jauna parole").want(http.StatusOK)

	// Nobody switches off or removes their own login here; changing the own name is fine.
	me := c.person("Anna").ID
	c.do(http.MethodPut, personPath(me), obj{"name": "Anna", "login": false, "username": "", "password": ""}).
		wantError(http.StatusUnprocessableEntity, "error.own_login")
	c.do(http.MethodDelete, personPath(me), nil).wantError(http.StatusUnprocessableEntity, "error.own_login")
	c.do(http.MethodPut, personPath(me), obj{"name": "Anna B", "login": true, "username": "анна", "password": ""}).
		want(http.StatusNoContent)
	if s := c.session(); s.User == nil || s.User.DisplayName != "Anna B" {
		t.Fatalf("session after renaming: %+v", s.User)
	}

	// Someone who owns an account stays until the account has another owner or is gone.
	mia := c.person("Mia").ID
	var account accountBody
	c.do(http.MethodPost, "/api/accounts", obj{"owner": mia, "bank": "Swedbank", "type": "savings", "label": "", "openingBalance": 0}).
		want(http.StatusCreated).decode(&account)
	if got := c.person("Mia").Accounts; got != 1 {
		t.Fatalf("Mia owns %d accounts, want 1", got)
	}
	c.do(http.MethodDelete, personPath(mia), nil).wantError(http.StatusConflict, "error.person_has_accounts")
	c.do(http.MethodDelete, accountPath(account.ID), nil).want(http.StatusNoContent)
	c.do(http.MethodDelete, personPath(mia), nil).want(http.StatusNoContent)
	c.do(http.MethodDelete, personPath(mia), nil).want(http.StatusNotFound)
}

func TestPeopleOfAnotherHousehold(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.do(http.MethodPost, "/api/people", obj{"name": "Mia", "login": false, "username": "", "password": ""}).
		want(http.StatusNoContent)
	mia := c.person("Mia").ID

	other := app.otherHousehold()
	if got := other.people(); len(got) != 1 || got[0].Name != "Other" {
		t.Fatalf("the other household sees %+v", got)
	}
	other.do(http.MethodPut, personPath(mia), obj{"name": "X", "login": false, "username": "", "password": ""}).
		want(http.StatusNotFound)
	other.do(http.MethodDelete, personPath(mia), nil).want(http.StatusNotFound)
	if c.person("Mia").Name != "Mia" {
		t.Fatal("another household changed Mia")
	}
}
