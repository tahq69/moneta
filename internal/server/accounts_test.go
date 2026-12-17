package server

import (
	"fmt"
	"net/http"
	"testing"
)

type accountBody struct {
	ID             int64
	Owner          *int64
	Bank           string
	Type           string
	Label          string
	OpeningBalance int64
	Tax            string
	Since          string
	Balance        int64
	Archived       bool
	HasPayments    bool
}

func (c *client) accounts() []accountBody {
	c.app.t.Helper()
	var accounts []accountBody
	c.do(http.MethodGet, "/api/accounts", nil).want(http.StatusOK).decode(&accounts)
	return accounts
}

func accountPath(id int64) string { return fmt.Sprintf("/api/accounts/%d", id) }

// newAccount is a body for the account form; owner nil means shared.
func newAccount(owner any, bank, typ, label string) obj {
	body := obj{"bank": bank, "type": typ, "label": label, "openingBalance": 0}
	if owner != nil {
		body["owner"] = owner
	}
	return body
}

func TestAccounts(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	anna := c.person("Anna").ID

	var checking accountBody
	body := newAccount(anna, " Swedbank ", "checking", "")
	body["openingBalance"] = 310_55
	c.do(http.MethodPost, "/api/accounts", body).want(http.StatusCreated).decode(&checking)
	if checking.Owner == nil || *checking.Owner != anna || checking.Bank != "Swedbank" || checking.Balance != 310_55 ||
		checking.Archived || checking.HasPayments {
		t.Fatalf("created %+v", checking)
	}

	// The same name needs a label (spec §4.2); letter case makes no difference, in any alphabet.
	c.do(http.MethodPost, "/api/accounts", newAccount(anna, "swedbank", "checking", "")).
		wantError(http.StatusConflict, "error.account_name_taken")
	c.do(http.MethodPost, "/api/accounts", newAccount(anna, "Swedbank", "checking", "Māja")).want(http.StatusCreated)
	c.do(http.MethodPost, "/api/accounts", newAccount(anna, "Swedbank", "checking", "MĀJA")).
		wantError(http.StatusConflict, "error.account_name_taken")
	// Another owner, or the household, may have the same bank and type.
	c.do(http.MethodPost, "/api/accounts", newAccount(nil, "Swedbank", "checking", "")).want(http.StatusCreated)
	c.do(http.MethodPost, "/api/accounts", newAccount(nil, "Swedbank", "checking", "")).
		wantError(http.StatusConflict, "error.account_name_taken")
	// An account keeps its own name when it is changed.
	c.do(http.MethodPut, accountPath(checking.ID), newAccount(anna, "Swedbank", "checking", "")).want(http.StatusOK)

	// What the form sends for each type.
	cash := newAccount(anna, "Swedbank", "cash", "")
	cash["since"] = "2026-11-01"
	var wallet accountBody
	c.do(http.MethodPost, "/api/accounts", cash).want(http.StatusCreated).decode(&wallet)
	if wallet.Bank != "" || wallet.Since != "2026-11-01" {
		t.Fatalf("cash account %+v, want no bank and its day", wallet)
	}
	pension := newAccount(anna, "Swedbank", "investment", "")
	pension["tax"] = "pension"
	c.do(http.MethodPost, "/api/accounts", pension).want(http.StatusCreated)

	noSince := newAccount(anna, "", "cash", "second")
	taxOnChecking := newAccount(anna, "SEB", "checking", "")
	taxOnChecking["tax"] = "life"
	sinceOnChecking := newAccount(anna, "SEB", "checking", "")
	sinceOnChecking["since"] = "2026-11-01"
	badDay := newAccount(anna, "", "cash", "third")
	badDay["since"] = "2026-02-30"
	for name, tt := range map[string]struct {
		body   obj
		status int
		key    string
	}{
		"no bank":            {newAccount(anna, " ", "checking", "x"), http.StatusUnprocessableEntity, "error.bank_required"},
		"cash without a day": {noSince, http.StatusUnprocessableEntity, "error.date_invalid"},
		"no such day":        {badDay, http.StatusUnprocessableEntity, "error.invalid_input"},
		"tax on checking":    {taxOnChecking, http.StatusUnprocessableEntity, "error.invalid_input"},
		"day on checking":    {sinceOnChecking, http.StatusUnprocessableEntity, "error.invalid_input"},
		"unknown type":       {newAccount(anna, "SEB", "crypto", ""), http.StatusUnprocessableEntity, "error.invalid_input"},
		"unknown owner":      {newAccount(9999, "SEB", "checking", ""), http.StatusNotFound, "error.not_found"},
	} {
		t.Log(name)
		c.do(http.MethodPost, "/api/accounts", tt.body).wantError(tt.status, tt.key)
	}

	// Archived accounts stay in the list, marked.
	var archived accountBody
	c.do(http.MethodPut, accountPath(checking.ID)+"/archived", obj{"archived": true}).want(http.StatusOK).decode(&archived)
	if !archived.Archived {
		t.Fatal("not archived")
	}
	c.do(http.MethodPut, accountPath(checking.ID)+"/archived", obj{"archived": false}).want(http.StatusOK)

	c.do(http.MethodDelete, accountPath(checking.ID), nil).want(http.StatusNoContent)
	c.do(http.MethodDelete, accountPath(checking.ID), nil).want(http.StatusNotFound)
	if got := len(c.accounts()); got != 4 {
		t.Fatalf("%d accounts left, want 4", got)
	}
}

func TestAccountsOfAnotherHousehold(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	anna := c.person("Anna").ID
	var account accountBody
	c.do(http.MethodPost, "/api/accounts", newAccount(anna, "Swedbank", "checking", "")).
		want(http.StatusCreated).decode(&account)

	other := app.otherHousehold()
	if got := other.accounts(); len(got) != 0 {
		t.Fatalf("the other household sees %+v", got)
	}
	other.do(http.MethodPut, accountPath(account.ID), newAccount(nil, "SEB", "card", "")).want(http.StatusNotFound)
	other.do(http.MethodPut, accountPath(account.ID)+"/archived", obj{"archived": true}).want(http.StatusNotFound)
	other.do(http.MethodDelete, accountPath(account.ID), nil).want(http.StatusNotFound)
	// Nor can it give an account to someone of this household.
	other.do(http.MethodPost, "/api/accounts", newAccount(anna, "SEB", "card", "")).want(http.StatusNotFound)
	// Names only collide inside one household.
	other.do(http.MethodPost, "/api/accounts", newAccount(nil, "Swedbank", "checking", "")).want(http.StatusCreated)

	if got := c.accounts(); len(got) != 1 || got[0].Bank != "Swedbank" || got[0].Archived {
		t.Fatalf("after the other household tried: %+v", got)
	}
}

// The wizard's answers are saved in one go (spec §3.1): everything, or nothing.
func TestSetupWithPeopleAndAccounts(t *testing.T) {
	wizard := func() obj {
		body := validSetup()
		body["people"] = []obj{
			me(body),
			{"name": "Jānis", "login": true, "username": "janis", "password": testPassword},
			{"name": "Mia", "login": false, "username": "", "password": ""},
		}
		life := newAccount(2, "Swedbank Life", "investment", "")
		life["tax"] = "life"
		body["accounts"] = []obj{
			newAccount(0, "Swedbank", "checking", ""),
			newAccount(1, "SEB", "checking", ""),
			newAccount(nil, "Revolut", "card", ""),
			life,
		}
		return body
	}

	t.Run("saved", func(t *testing.T) {
		app := newTestApp(t)
		c := app.client()
		c.do(http.MethodPost, "/api/setup", wizard()).want(http.StatusOK)
		if s := c.session(); s.User == nil || s.User.DisplayName != "Anna" {
			t.Fatalf("logged in as %+v", s.User)
		}
		app.client().login("janis", testPassword).want(http.StatusOK)

		owners := map[string]*int64{}
		for _, a := range c.accounts() {
			owners[a.Bank] = a.Owner
		}
		for bank, name := range map[string]string{"Swedbank": "Anna", "SEB": "Jānis", "Swedbank Life": "Mia"} {
			if id := c.person(name).ID; owners[bank] == nil || *owners[bank] != id {
				t.Errorf("%s belongs to %v, want %s (%d)", bank, owners[bank], name, id)
			}
		}
		if owners["Revolut"] != nil {
			t.Errorf("Revolut belongs to %d, want the household", *owners["Revolut"])
		}
	})

	for name, tt := range map[string]struct {
		change func(obj)
		status int
	}{
		"two accounts with one name": {func(b obj) {
			b["accounts"] = append(b["accounts"].([]obj), newAccount(0, "swedbank", "checking", ""))
		}, http.StatusConflict},
		"two people with one username": {func(b obj) {
			b["people"].([]obj)[1]["username"] = "АННА"
		}, http.StatusConflict},
		"an owner who is not there": {func(b obj) {
			b["accounts"] = append(b["accounts"].([]obj), newAccount(3, "SEB", "card", ""))
		}, http.StatusUnprocessableEntity},
	} {
		t.Run(name, func(t *testing.T) {
			app := newTestApp(t)
			body := wizard()
			tt.change(body)
			app.client().do(http.MethodPost, "/api/setup", body).want(tt.status)
			if s := app.client().session(); !s.SetupRequired {
				t.Fatal("a rejected setup left something behind")
			}
		})
	}
}
