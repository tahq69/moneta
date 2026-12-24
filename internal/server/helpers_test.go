package server

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"

	"moneta/internal/api"
	"moneta/internal/datadir"
	"moneta/internal/service"
	"moneta/internal/session"
	"moneta/internal/sqlitedb"
	"moneta/internal/store"
	"moneta/internal/store/db"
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
	dir     *datadir.Dir
	host    *fakeHost
	phone   *fakePhone
	backups *service.Backups
	bank    *fakeBank
	banks   *service.Banks
}

// fakeHost stands in for Windows: its folders, start with Windows and the network.
type fakeHost struct {
	places    []service.Place
	picked    string // what the folder window returns
	autostart bool
	problem   string
	opened    []string
}

func (h *fakeHost) Places() []service.Place { return h.places }
func (h *fakeHost) KindOf(path string) string {
	for _, p := range h.places {
		if p.Path == path {
			return p.Kind
		}
	}
	return "other"
}
func (h *fakeHost) OpenFolder(path string) error { h.opened = append(h.opened, path); return nil }
func (h *fakeHost) PickFolder(context.Context) (string, error) {
	return h.picked, nil
}
func (h *fakeHost) Autostart() (bool, error) { return h.autostart, nil }
func (h *fakeHost) SetAutostart(on bool) error {
	h.autostart = on
	return nil
}
func (h *fakeHost) NetworkProblem(context.Context, []string) string { return h.problem }

// fakePhone stands in for the sockets on the home network.
type fakePhone struct {
	on        bool
	addresses []string
}

func (p *fakePhone) Set(on bool) error { p.on = on; return nil }
func (p *fakePhone) Addresses() []string {
	if !p.on {
		return nil
	}
	return p.addresses
}
func (p *fakePhone) Port() int { return 47800 }

func newTestApp(t *testing.T) *testApp {
	t.Helper()
	dir, err := datadir.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	file := dir.Database()
	s, err := store.Open(t.Context(), file, dir.Backups())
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
	host, phone := &fakeHost{}, &fakePhone{addresses: []string{"192.168.1.24"}}
	backups := service.NewBackups(s, dir, host)
	computer := service.NewComputer(s, dir, host, phone, testVersion)
	transactions, debts, series, transfers, rules := service.NewTransactions(s), service.NewDebts(s), service.NewSeries(s), service.NewTransfers(s), service.NewRules(s)
	bank := newFakeBank(t)
	banks := service.NewBanks(s, bank.keys, bank.url)
	handler := New(Config{
		UI: ui,
		Deps: api.Deps{
			Version: testVersion, Auth: auth, Accounts: service.NewAccounts(s), Imports: service.NewImports(s), Categories: service.NewCategories(s), Transactions: transactions, Rules: rules, Transfers: transfers, Debts: debts, Series: series, Tags: service.NewTags(s), Dashboard: service.NewDashboard(s, transactions, debts, series, transfers, rules, backups), Updates: updates,
			Backups: backups, Computer: computer, Banks: banks,
			Sessions: session.New(s.Queries, []byte("test secret")),
		},
	})
	return &testApp{t: t, handler: handler, store: s, file: file, updates: updates, dir: dir, host: host, phone: phone, backups: backups, bank: bank, banks: banks}
}

// backedUp makes the backup that a running app has after its first minute.
func (a *testApp) backedUp() {
	a.t.Helper()
	if err := a.backups.Create(a.t.Context()); err != nil {
		a.t.Fatal(err)
	}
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

// queryInt reads one number with raw SQL, for what the API does not show.
func (a *testApp) queryInt(query string, args ...any) int64 {
	a.t.Helper()
	conn, err := sqlitedb.Open(a.file)
	if err != nil {
		a.t.Fatal(err)
	}
	defer func() { _ = conn.Close() }()
	var n int64
	if err := conn.QueryRowContext(a.t.Context(), query, args...).Scan(&n); err != nil {
		a.t.Fatal(err)
	}
	return n
}

// otherHousehold makes a second household with one user, for isolation tests (the
// first-run setup works only once), and returns a browser logged in as that user.
func (a *testApp) otherHousehold() *client {
	a.t.Helper()
	ctx := a.t.Context()
	household, err := a.store.CreateHousehold(ctx, db.CreateHouseholdParams{Name: "Other home", Language: "en"})
	if err != nil {
		a.t.Fatal(err)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(testPassword), bcrypt.MinCost)
	if err != nil {
		a.t.Fatal(err)
	}
	_, err = a.store.CreateUser(ctx, db.CreateUserParams{
		HouseholdID: household.ID, DisplayName: "Other", Language: "en", Active: true,
		Username:     sql.NullString{String: "other", Valid: true},
		PasswordHash: sql.NullString{String: string(hash), Valid: true},
	})
	if err != nil {
		a.t.Fatal(err)
	}
	c := a.client()
	c.login("other", testPassword).want(http.StatusOK)
	return c
}

// client is one browser: it keeps its cookies.
type client struct {
	app     *testApp
	header  http.Header
	cookies map[string]*http.Cookie
	remote  string // where it connects from; this computer unless a test says otherwise
}

func (a *testApp) client() *client {
	return &client{app: a, header: http.Header{}, cookies: map[string]*http.Cookie{}, remote: "127.0.0.1:50000"}
}

// phoneClient is a browser on a phone in the home network.
func (a *testApp) phoneClient() *client {
	c := a.client()
	c.remote = "192.0.2.77:50000" // an address that is none of this computer's
	return c
}

type response struct {
	*httptest.ResponseRecorder
	t *testing.T
}

// do sends a request. A body of []byte is sent as a file, anything else as JSON.
func (c *client) do(method, path string, body any) *response {
	c.app.t.Helper()
	var buf bytes.Buffer
	contentType := "application/json"
	if raw, ok := body.([]byte); ok {
		buf.Write(raw)
		contentType = "application/octet-stream"
	} else if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			c.app.t.Fatal(err)
		}
	}
	req := httptest.NewRequestWithContext(c.app.t.Context(), method, "http://127.0.0.1:47800"+path, &buf)
	req.RemoteAddr = c.remote
	req.Header = c.header.Clone()
	if body != nil {
		req.Header.Set("Content-Type", contentType)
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
