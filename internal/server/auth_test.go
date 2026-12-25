package server

import (
	"database/sql"
	"net/http"
	"strings"
	"testing"

	"moneta/internal/api"
	"moneta/internal/i18n"
	"moneta/internal/store/db"

	"github.com/danielgtaylor/huma/v2"
)

type obj = map[string]any

const testPassword = "parole-пароль"

func validSetup() obj {
	return obj{
		"language": "lv", "householdName": "Test home",
		"people":   []obj{{"name": "Anna", "login": true, "username": "Анна", "password": testPassword}},
		"accounts": []obj{},
	}
}

// me is the first person of a setup body, the one setting it up.
func me(body obj) obj { return body["people"].([]obj)[0] }

type sessionBody struct {
	SetupRequired   bool
	DefaultLanguage string
	User            *struct {
		Username, DisplayName, Language, Theme string
		RecentCategories                       int
	}
}

func (c *client) session() sessionBody {
	c.app.t.Helper()
	var body sessionBody
	c.do(http.MethodGet, "/api/session", nil).want(http.StatusOK).decode(&body)
	return body
}

func (c *client) login(username, password string) *response {
	c.app.t.Helper()
	return c.do(http.MethodPost, "/api/session", obj{"username": username, "password": password})
}

// setUp runs the first-run step and returns the browser that did it.
func (a *testApp) setUp() *client {
	a.t.Helper()
	c := a.client()
	c.do(http.MethodPost, "/api/setup", validSetup()).want(http.StatusOK)
	return c
}

func TestFirstRun(t *testing.T) {
	app := newTestApp(t)
	c := app.client()
	if s := c.session(); !s.SetupRequired || s.User != nil || s.DefaultLanguage != "" {
		t.Fatalf("before setup: %+v", s)
	}

	c = app.setUp()
	s := c.session()
	if s.SetupRequired || s.User == nil || s.User.DisplayName != "Anna" || s.User.Language != "lv" || s.DefaultLanguage != "lv" {
		t.Fatalf("after setup: %+v", s)
	}
	user, err := app.store.GetUserByUsername(t.Context(), sql.NullString{String: "анна", Valid: true})
	if err != nil {
		t.Fatal(err)
	}
	if user.LastSeenVersion != testVersion {
		t.Errorf("last seen version = %q, want %q", user.LastSeenVersion, testVersion)
	}

	// Only once, whoever asks.
	app.client().do(http.MethodPost, "/api/setup", validSetup()).want(http.StatusConflict)
}

func TestSetupRejectsBadInput(t *testing.T) {
	tests := []struct {
		name    string
		change  func(body obj)
		wantKey string
	}{
		{"no household name", func(b obj) { b["householdName"] = "  " }, "error.name_required"},
		{"no name", func(b obj) { me(b)["name"] = "" }, "error.name_required"},
		{"no username", func(b obj) { me(b)["username"] = " " }, "error.username_required"},
		{"space in username", func(b obj) { me(b)["username"] = "anna b" }, "error.username_required"},
		{"first person without a login", func(b obj) { me(b)["login"] = false; me(b)["password"] = "" }, "error.password_too_short"},
		{"short password", func(b obj) { me(b)["password"] = "короткі" }, "error.password_too_short"}, // 7 letters, 14 bytes
		{"long password", func(b obj) { me(b)["password"] = strings.Repeat("ж", 37) }, "error.password_too_long"},
		{"other language", func(b obj) { b["language"] = "de" }, "error.invalid_input"},
		{"nobody", func(b obj) { b["people"] = []obj{} }, "error.invalid_input"},
	}
	app := newTestApp(t)
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			body := validSetup()
			tt.change(body)
			got := app.client().do(http.MethodPost, "/api/setup", body).want(http.StatusUnprocessableEntity).detail()
			if want := i18n.T("en", tt.wantKey); got != want {
				t.Fatalf("detail = %q, want %q", got, want)
			}
		})
	}
	if s := app.client().session(); !s.SetupRequired {
		t.Fatal("a rejected setup left something behind")
	}
}

func TestLoginAndLogout(t *testing.T) {
	app := newTestApp(t)
	app.setUp()

	c := app.client()
	wrongPassword := c.login("Анна", "wrong password").want(http.StatusUnauthorized).detail()
	unknownUser := c.login("nobody", testPassword).want(http.StatusUnauthorized).detail()
	if wrongPassword != unknownUser {
		t.Errorf("the answer tells which usernames exist: %q / %q", wrongPassword, unknownUser)
	}
	if c.session().User != nil {
		t.Fatal("logged in after a wrong password")
	}

	c.login(" АННА ", testPassword).want(http.StatusOK) // case and spaces do not matter
	if c.session().User == nil {
		t.Fatal("not logged in")
	}
	stolen := *c.cookies["moneta_session"]
	c.do(http.MethodDelete, "/api/session", nil).want(http.StatusNoContent)
	c.cookies["moneta_session"] = &stolen
	if c.session().User != nil {
		t.Fatal("the old cookie still works after logging out")
	}
}

func TestSessionCookieAndStorage(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	cookie := c.cookies["moneta_session"]
	if cookie == nil || !cookie.HttpOnly || cookie.SameSite != http.SameSiteLaxMode || cookie.MaxAge <= 0 {
		t.Fatalf("cookie = %+v", cookie)
	}
	// The token itself is not a key in the database.
	if _, err := app.store.GetSession(t.Context(), db.GetSessionParams{TokenHash: []byte(cookie.Value)}); err == nil {
		t.Fatal("the database stores the session token as it is")
	}
}

func TestInactiveUserIsLoggedOut(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	app.exec("UPDATE users SET active = 0")
	if c.session().User != nil {
		t.Error("the session still works")
	}
	c.login("анна", testPassword).want(http.StatusUnauthorized)
}

func TestChangePassword(t *testing.T) {
	app := newTestApp(t)
	pc := app.setUp()
	phone := app.client()
	phone.login("анна", testPassword).want(http.StatusOK)

	const next = "new password 2"
	change := func(current, next string) *response {
		return pc.do(http.MethodPut, "/api/profile/password", obj{"currentPassword": current, "newPassword": next})
	}
	change("wrong password", next).want(http.StatusUnprocessableEntity)
	change(testPassword, "short").want(http.StatusUnprocessableEntity)
	if phone.session().User == nil {
		t.Fatal("a failed change logged the other device out")
	}
	change(testPassword, next).want(http.StatusNoContent)

	if pc.session().User == nil {
		t.Error("the device that changed the password was logged out")
	}
	if phone.session().User != nil {
		t.Error("the other device is still logged in")
	}
	phone.login("анна", testPassword).want(http.StatusUnauthorized)
	phone.login("анна", next).want(http.StatusOK)
}

func TestUpdateProfile(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.do(http.MethodPatch, "/api/profile", obj{"language": "ru"}).want(http.StatusOK)
	c.do(http.MethodPatch, "/api/profile", obj{"theme": "dark", "displayName": " Anna B "}).want(http.StatusOK)
	u := c.session().User
	if u == nil || u.Language != "ru" || u.Theme != "dark" || u.DisplayName != "Anna B" {
		t.Fatalf("user = %+v", u)
	}
	c.do(http.MethodPatch, "/api/profile", obj{"theme": "pink"}).want(http.StatusUnprocessableEntity)
	c.do(http.MethodPatch, "/api/profile", obj{"displayName": " "}).want(http.StatusUnprocessableEntity)
}

func TestErrorsAreTranslated(t *testing.T) {
	app := newTestApp(t)
	for header, lang := range map[string]string{"en": "en", "lv": "lv", "ru-RU,ru;q=0.9": "ru", "de": "en", "": "en"} {
		c := app.client()
		c.header.Set("Accept-Language", header)
		for _, tt := range []struct {
			res *response
			key string
		}{
			{c.login("nobody", "nothing"), "error.wrong_login"},
			{c.do(http.MethodPost, "/api/session", obj{"username": 5}), "error.invalid_input"}, // Huma's own validation
			{c.do(http.MethodPatch, "/api/profile", obj{}), "error.login_required"},
			{c.do(http.MethodGet, "/api/nope", nil), "error.not_found"},
		} {
			if got, want := tt.res.detail(), i18n.T(lang, tt.key); got != want {
				t.Errorf("Accept-Language %q: %q, want %q", header, got, want)
			}
		}
	}
}

func TestInternalErrorsHideDetails(t *testing.T) {
	app := newTestApp(t)
	app.exec("DROP TABLE users")
	res := app.client().login("anna", testPassword).want(http.StatusInternalServerError)
	if strings.Contains(res.Body.String(), "users") || res.detail() != i18n.T("en", "error.internal") {
		t.Fatalf("body = %s", res.Body.String())
	}
}

// Every operation needs a login unless it is on this list. New operations are covered
// without touching the test.
func TestOperationsNeedLogin(t *testing.T) {
	wantPublic := map[string]bool{"get-health": true, "get-session": true, "set-up": true, "restore-first-run": true, "list-setup-rule-packs": true, "log-in": true, "log-out": true}
	app := newTestApp(t)
	app.setUp()
	stranger := app.client()
	for path, item := range OpenAPI("dev").Paths {
		for method, op := range map[string]*huma.Operation{
			"GET": item.Get, "POST": item.Post, "PUT": item.Put, "PATCH": item.Patch, "DELETE": item.Delete,
		} {
			if op == nil {
				continue
			}
			if api.IsPublic(op) != wantPublic[op.OperationID] {
				t.Errorf("%s: public = %v, want %v", op.OperationID, api.IsPublic(op), wantPublic[op.OperationID])
			}
			if !wantPublic[op.OperationID] {
				if res := stranger.do(method, path, nil); res.Code != http.StatusUnauthorized {
					t.Errorf("%s %s without login: %d, want 401", method, path, res.Code)
				}
			}
		}
	}
}

// A session is tied to its household: the same user id in another household is nobody.
func TestSessionIsTiedToHousehold(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	other, err := app.store.CreateHousehold(t.Context(), db.CreateHouseholdParams{Name: "Other home", Language: "en"})
	if err != nil {
		t.Fatal(err)
	}
	app.exec("UPDATE users SET household_id = ?", other.ID)
	c.do(http.MethodPatch, "/api/profile", obj{"theme": "dark"}).want(http.StatusUnauthorized)
}
