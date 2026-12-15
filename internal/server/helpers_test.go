package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"testing/fstest"

	"moneta/internal/api"
	"moneta/internal/service"
	"moneta/internal/session"
	"moneta/internal/sqlitedb"
	"moneta/internal/store"
	"moneta/internal/update"

	"golang.org/x/crypto/bcrypt"
)

const testVersion = "1.2.3"

// testApp is the whole app on a temporary database with the real migrations.
type testApp struct {
	t       *testing.T
	handler http.Handler
	store   *store.Store
	file    string
	updates *update.Updater
}

func newTestApp(t *testing.T) *testApp {
	t.Helper()
	dir := t.TempDir()
	file := filepath.Join(dir, "moneta.db")
	s, err := store.Open(t.Context(), file, dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := s.Close(); err != nil {
			t.Error(err)
		}
	})
	auth, err := service.NewAuth(s, testVersion, bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	ui := fstest.MapFS{
		"index.html":    {Data: []byte("<html>moneta</html>")},
		"assets/app.js": {Data: []byte("console.log(1)")},
	}
	var updateState update.State
	updates := &update.Updater{
		Version: testVersion,
		Load:    func() update.State { return updateState },
		Save:    func(s update.State) error { updateState = s; return nil },
	}
	handler := New(Config{
		UI: ui,
		Deps: api.Deps{
			Version: testVersion, Auth: auth, Updates: updates,
			Sessions: session.New(s.Queries, []byte("test secret")),
		},
	})
	return &testApp{t: t, handler: handler, store: s, file: file, updates: updates}
}

// exec runs raw SQL, for states the app's own queries cannot reach.
func (a *testApp) exec(query string, args ...any) {
	a.t.Helper()
	conn, err := sqlitedb.Open(a.file)
	if err != nil {
		a.t.Fatal(err)
	}
	defer func() { _ = conn.Close() }()
	if _, err := conn.ExecContext(a.t.Context(), query, args...); err != nil {
		a.t.Fatal(err)
	}
}

// client is one browser: it keeps its cookies.
type client struct {
	app     *testApp
	header  http.Header
	cookies map[string]*http.Cookie
}

func (a *testApp) client() *client {
	return &client{app: a, header: http.Header{}, cookies: map[string]*http.Cookie{}}
}

type response struct {
	*httptest.ResponseRecorder
	t *testing.T
}

func (c *client) do(method, path string, body any) *response {
	c.app.t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			c.app.t.Fatal(err)
		}
	}
	req := httptest.NewRequestWithContext(c.app.t.Context(), method, "http://127.0.0.1:47800"+path, &buf)
	req.Header = c.header.Clone()
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for _, cookie := range c.cookies {
		req.AddCookie(cookie)
	}
	rec := httptest.NewRecorder()
	c.app.handler.ServeHTTP(rec, req)
	res := rec.Result()
	defer func() { _ = res.Body.Close() }()
	for _, cookie := range res.Cookies() {
		if cookie.MaxAge < 0 {
			delete(c.cookies, cookie.Name)
		} else {
			c.cookies[cookie.Name] = cookie
		}
	}
	return &response{rec, c.app.t}
}

func (r *response) want(status int) *response {
	r.t.Helper()
	if r.Code != status {
		r.t.Fatalf("status = %d, want %d; body %s", r.Code, status, r.Body.String())
	}
	return r
}

func (r *response) decode(v any) {
	r.t.Helper()
	if err := json.Unmarshal(r.Body.Bytes(), v); err != nil {
		r.t.Fatalf("decoding %q: %v", r.Body.String(), err)
	}
}

// detail returns the message an error response shows to the user.
func (r *response) detail() string {
	r.t.Helper()
	var body struct{ Detail string }
	r.decode(&body)
	return body.Detail
}
