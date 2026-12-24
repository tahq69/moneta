package server

import (
	"bytes"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"moneta/internal/service"
)

const testAppID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"

type bankAccountBody struct {
	ID, Account, Suggested int64
	Name, Iban, Problem    string
	Started, Auto, Paused  bool
}

type bankOverviewBody struct {
	AppID       string
	KeyLost     bool
	Connections []struct {
		ID       int64
		Bank     string
		Own      bool
		Ended    bool
		DaysLeft int
		Accounts []bankAccountBody
	}
	Held []struct {
		ID, Amount int64
		Who        string
	}
}

type bankReadingBody struct {
	Lines []struct {
		ID, Status, Who string
		Amount          int64
	}
	Added, Similar          int
	Opening, Closing, Batch *int64
}

func (c *client) banks() bankOverviewBody {
	c.app.t.Helper()
	var o bankOverviewBody
	c.do(http.MethodGet, "/api/banks", nil).want(http.StatusOK).decode(&o)
	return o
}

func (c *client) bankReading(account int64, action string, body any) bankReadingBody {
	c.app.t.Helper()
	var r bankReadingBody
	c.do(http.MethodPost, fmt.Sprintf("/api/banks/accounts/%d/%s", account, action), body).want(http.StatusOK).decode(&r)
	return r
}

// connectBank adds a key and logs in at the bank, and returns the account of the bank.
func (c *client) connectBank() bankAccountBody {
	c.app.t.Helper()
	c.do(http.MethodPut, "/api/banks/key", obj{"fileName": testAppID + ".pem", "content": keyFile(c.app.t)}).want(http.StatusNoContent)
	c.do(http.MethodPost, "/api/banks/logins", obj{"bank": "Swedbank", "from": "http://127.0.0.1:47800"}).want(http.StatusOK)
	var o bankOverviewBody
	c.do(http.MethodPost, "/api/banks/logins/finish", obj{"state": c.app.bank.state, "code": "code-1"}).want(http.StatusOK).decode(&o)
	return o.Connections[0].Accounts[0]
}

func (c *client) match(bankAccount, account int64) *response {
	c.app.t.Helper()
	return c.do(http.MethodPut, fmt.Sprintf("/api/banks/accounts/%d/match", bankAccount), obj{"account": account})
}

func (c *client) newAccount() int64 {
	c.app.t.Helper()
	return c.addAccount(obj{"bank": "Swedbank", "type": "checking", "label": "Daily", "openingBalance": 0})
}

func TestBankLogin(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()

	c.do(http.MethodGet, "/api/banks/available", nil).want(http.StatusConflict)
	c.do(http.MethodPut, "/api/banks/key", obj{"fileName": testAppID + ".pem", "content": []byte("not a key")}).want(http.StatusUnprocessableEntity)
	app.phoneClient().do(http.MethodPost, "/api/banks/logins", obj{"bank": "Swedbank", "from": "http://127.0.0.1:47800"}).want(http.StatusUnauthorized)

	bank := c.connectBank()
	if !strings.HasPrefix(app.bank.state, "47800.") {
		t.Errorf("state %q does not start with the port", app.bank.state)
	}
	if bank.Iban != "LV00TEST0000000001234" || bank.Account != 0 {
		t.Errorf("account = %+v", bank)
	}
	o := c.banks()
	if o.AppID != testAppID || o.KeyLost || o.Connections[0].Bank != "Swedbank" || !o.Connections[0].Own || o.Connections[0].DaysLeft < 80 {
		t.Errorf("overview = %+v", o)
	}
	// The code goes to Enable Banking as the bank sent it.
	if !slices.Equal(app.bank.codes, []string{"code-1"}) {
		t.Errorf("codes sent = %q", app.bank.codes)
	}
	// A code is taken once, and only with the state Moneta made.
	c.do(http.MethodPost, "/api/banks/logins/finish", obj{"state": app.bank.state, "code": "code-1"}).want(http.StatusUnprocessableEntity)
	c.do(http.MethodPost, "/api/banks/logins", obj{"bank": "Swedbank", "from": "http://evil.example:80"}).want(http.StatusUnprocessableEntity)

	// Another return address in the application: the message says which one it must be.
	app.bank.fail = "REDIRECT_URI_NOT_ALLOWED"
	refused := c.do(http.MethodPost, "/api/banks/logins", obj{"bank": "Swedbank", "from": "http://127.0.0.1:47800"}).want(http.StatusConflict)
	if !strings.Contains(refused.detail(), service.BankReturnPage) {
		t.Errorf("answer = %s", refused.detail())
	}
	app.bank.fail = ""

	// A code Enable Banking does not take: the login is started again.
	c.do(http.MethodPost, "/api/banks/logins", obj{"bank": "Swedbank", "from": "http://127.0.0.1:47800"}).want(http.StatusOK)
	app.bank.fail = "WRONG_AUTHORIZATION_CODE"
	c.do(http.MethodPost, "/api/banks/logins/finish", obj{"state": app.bank.state, "code": "code-2"}).want(http.StatusUnprocessableEntity)
	app.bank.fail = ""

	// Without the key file (data moved to another computer) it has to be added again.
	clear(app.bank.keys)
	if !c.banks().KeyLost {
		t.Error("a lost key is not reported")
	}
}

func TestBankReadingAndUndo(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	app.bank.payments["uid-1"] = []obj{
		paid("e1", "2026-03-02", "-18.40", "", "PIRKUMS 1234** 02.03.2026 18.40 EUR (111111) CORNER SHOP"),
		paid("e2", "2026-03-03", "1480.00", "Northwind Ltd", "Salary"),
		paid("e3", "2026-03-04", "0.00", "Card check", ""),
	}
	app.bank.balance["uid-1"] = "1500.00"
	bank := c.connectBank()
	account := c.newAccount()
	c.match(bank.ID, account).want(http.StatusNoContent)

	preview := c.bankReading(bank.ID, "preview", nil)
	if preview.Added != 2 || preview.Batch != nil || len(c.history()) != 0 {
		t.Fatalf("preview = %+v, batches %d", preview, len(c.history()))
	}
	if preview.Lines[0].Who != "CORNER SHOP" {
		t.Errorf("name from the description = %q", preview.Lines[0].Who)
	}
	if preview.Opening == nil || *preview.Opening != 150000-148000+1840 {
		t.Errorf("opening = %v", preview.Opening)
	}

	done := c.bankReading(bank.ID, "update", obj{})
	if done.Added != 2 || done.Batch == nil {
		t.Fatalf("update = %+v", done)
	}
	if got := c.account(account).Balance; got != 150000 {
		t.Errorf("balance = %d, want the bank's", got)
	}
	// The next reading knows them.
	if again := c.bankReading(bank.ID, "update", obj{}); again.Added != 0 || again.Similar != 0 {
		t.Errorf("second update = %+v", again)
	}

	// One source for each account: a file is not imported.
	swedbank := c.format("Swedbank")
	file := statement(t, "swedbank.csv")
	file["format"], file["account"] = swedbank.ID, account
	c.do(http.MethodPost, "/api/imports", file).want(http.StatusConflict)

	// Undoing pauses the daily updates, and "Update now" brings the payments back.
	c.do(http.MethodDelete, batchPath(*done.Batch), nil).want(http.StatusNoContent)
	if a := c.banks().Connections[0].Accounts[0]; !a.Paused {
		t.Errorf("not paused after undo: %+v", a)
	}
	app.exec("UPDATE bank_accounts SET tried_at = NULL")
	app.banks.ReadDue(t.Context())
	if n := app.queryInt("SELECT count(*) FROM transactions"); n != 0 {
		t.Errorf("a paused account was updated: %d payments", n)
	}
	if back := c.bankReading(bank.ID, "update", obj{}); back.Added != 2 {
		t.Errorf("update after undo = %+v", back)
	}
}

func TestBankReadingAfterFiles(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	account := c.newAccount()
	swedbank := c.format("Swedbank")
	file := statement(t, "swedbank.csv")
	file["format"], file["account"] = swedbank.ID, account
	c.do(http.MethodPost, "/api/imports", file).want(http.StatusCreated)

	// The same salary under the bank's id, a payment with another text on a day with the
	// same money, and a new one.
	app.bank.payments["uid-1"] = []obj{
		paid("e1", "2026-11-03", "1480.00", "Northwind Ltd", "Salary, October"),
		paid("e2", "2026-11-02", "-18.40", "Somewhere Else", "Other"),
		paid("e3", "2026-11-30", "-7.00", "Kiosk", "Paper"),
	}
	app.bank.balance["uid-1"] = "100.00"
	bank := c.connectBank()
	if bank.Suggested != account {
		t.Errorf("suggested = %d, want the account with this number", bank.Suggested)
	}
	c.match(bank.ID, account).want(http.StatusNoContent)

	preview := c.bankReading(bank.ID, "preview", nil)
	status := map[string]string{}
	for _, l := range preview.Lines {
		status[l.ID] = l.Status
	}
	if status["e1"] != "known" || status["e2"] != "similar" || status["e3"] != "new" || preview.Opening != nil {
		t.Fatalf("preview = %v, opening %v", status, preview.Opening)
	}

	c.bankReading(bank.ID, "update", obj{})
	held := c.banks().Held
	if len(held) != 1 || held[0].Who != "Somewhere Else" {
		t.Fatalf("held = %+v", held)
	}
	before := app.queryInt("SELECT count(*) FROM transactions")
	c.do(http.MethodPost, fmt.Sprintf("/api/banks/held/%d/add", held[0].ID), nil).want(http.StatusNoContent)
	if after := app.queryInt("SELECT count(*) FROM transactions"); after != before+1 {
		t.Errorf("payments %d, want %d", after, before+1)
	}
	// Nothing is asked twice.
	if again := c.bankReading(bank.ID, "update", obj{}); again.Added != 0 || again.Similar != 0 || len(c.banks().Held) != 0 {
		t.Errorf("third reading = %+v", again)
	}

	// Later, a new id that looks exactly like a known payment is asked about.
	app.bank.payments["uid-1"] = append(app.bank.payments["uid-1"], paid("e4", "2026-11-30", "-7.00", "Kiosk", "Paper"))
	// Here e3 is in the reading as well, so e4 is a second payment of the same kind.
	if later := c.bankReading(bank.ID, "update", obj{}); later.Added != 1 || later.Similar != 0 {
		t.Errorf("fourth reading = %+v", later)
	}
	app.bank.payments["uid-1"] = []obj{paid("e5", "2026-11-30", "-7.00", "Kiosk", "Paper")}
	app.exec("DELETE FROM transactions WHERE external_id = 'e4'")
	// A new id in place of a known one looks exactly like it: it is asked about.
	if renamed := c.bankReading(bank.ID, "update", obj{}); renamed.Added != 0 || renamed.Similar != 1 {
		t.Errorf("reading with a new id = %+v", renamed)
	}

	// A file that goes past the connection is compared with what the bank brought.
	c.do(http.MethodDelete, fmt.Sprintf("/api/banks/connections/%d", c.banks().Connections[0].ID), nil).want(http.StatusNoContent)
	if !slices.Contains(app.bank.ended, "session-1") {
		t.Errorf("the session was not ended: %v", app.bank.ended)
	}
	csv := statement(t, "swedbank.csv")
	// The statement has the kiosk payment too, which the bank brought above.
	csv["content"] = append(csv["content"].([]byte),
		[]byte(`"LV00TEST0000000001234";"20";"30.11.2026";"Kiosk";"Paper";"7,00";"EUR";"D";"2026113000009";"CTX";"";"";`+"\r\n")...)
	csv["account"] = account
	r := c.read(csv)
	if count(r.Lines, "new") != 0 {
		t.Errorf("a file after disconnecting brings %d payments again", count(r.Lines, "new"))
	}
}

func TestBankFailures(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	bank := c.connectBank()
	account := c.newAccount()
	c.match(bank.ID, account).want(http.StatusNoContent)
	cash := c.addAccount(obj{"bank": "", "type": "cash", "label": "Wallet", "openingBalance": 0, "since": "2026-01-01"})
	c.match(bank.ID, cash).want(http.StatusUnprocessableEntity)

	// In this order: an ended permission stays ended, so it comes last.
	for _, failure := range [][2]string{{"ASPSP_RATE_LIMIT_EXCEEDED", "limit"}, {"ASPSP_ERROR", "failed"}, {"EXPIRED_SESSION", "ended"}} {
		code, want := failure[0], failure[1]
		app.bank.fail = code
		res := c.do(http.MethodPost, fmt.Sprintf("/api/banks/accounts/%d/update", bank.ID), obj{})
		if res.Code == http.StatusOK {
			t.Fatalf("%s: update succeeded", code)
		}
		if got := c.banks().Connections[0].Accounts[0].Problem; got != want {
			t.Errorf("%s: problem %q, want %q", code, got, want)
		}
	}
	if !c.banks().Connections[0].Ended {
		t.Error("the connection is not ended")
	}
	app.backedUp()
	var dashboard struct{ Attention []struct{ Kind string } }
	c.do(http.MethodGet, "/api/dashboard", nil).want(http.StatusOK).decode(&dashboard)
	if !slices.ContainsFunc(dashboard.Attention, func(a struct{ Kind string }) bool { return a.Kind == "bank_ends" }) {
		t.Errorf("attention = %+v", dashboard.Attention)
	}
}

// The key opens somebody's bank history: it is in no database or backup, and it is added,
// like a bank, only on the computer that runs Moneta.
func TestBankKeyStaysOnThisPC(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.connectBank()

	backup := app.backupOf()
	for line := range strings.SplitSeq(string(keyFile(t)), "\n") {
		if len(line) > 40 && bytes.Contains(backup, []byte(line)) {
			t.Fatal("a line of the key is in the backup")
		}
	}

	phone := app.phoneClient()
	phone.login("\u0430\u043d\u043d\u0430", testPassword).want(http.StatusOK)
	phone.do(http.MethodPut, "/api/banks/key", obj{"fileName": testAppID + ".pem", "content": keyFile(t)}).want(http.StatusForbidden)
	phone.do(http.MethodPost, "/api/banks/logins", obj{"bank": "Swedbank", "from": "http://127.0.0.1:47800"}).want(http.StatusForbidden)
	phone.do(http.MethodPost, "/api/banks/logins/finish", obj{"state": app.bank.state, "code": "code-1"}).want(http.StatusForbidden)
}

func TestBanksOfAnotherHousehold(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	bank := c.connectBank()
	account := c.newAccount()
	c.match(bank.ID, account).want(http.StatusNoContent)
	connection := c.banks().Connections[0].ID
	app.bank.payments["uid-1"] = []obj{paid("e1", "2026-03-02", "-1.00", "Kiosk", "Paper")}

	other := app.otherHousehold()
	if o := other.banks(); o.AppID != "" || len(o.Connections) != 0 || len(o.Held) != 0 {
		t.Errorf("the other household sees %+v", o)
	}
	other.match(bank.ID, 0).want(http.StatusNotFound)
	for _, path := range []string{"preview", "update"} {
		other.do(http.MethodPost, fmt.Sprintf("/api/banks/accounts/%d/%s", bank.ID, path), obj{}).want(http.StatusNotFound)
	}
	other.do(http.MethodPut, fmt.Sprintf("/api/banks/accounts/%d/auto", bank.ID), obj{"auto": false}).want(http.StatusNotFound)
	other.do(http.MethodDelete, fmt.Sprintf("/api/banks/connections/%d", connection), nil).want(http.StatusNotFound)
	app.exec("INSERT INTO bank_held (household_id, bank_account_id, external_id, booked_on, amount, currency, counterparty, description, reference, raw) VALUES (1, ?, 'h', '2026-03-02', -1, 'EUR', '', '', '', '')", bank.ID)
	held := app.queryInt("SELECT id FROM bank_held")
	for _, action := range []string{"add", "leave-out"} {
		other.do(http.MethodPost, fmt.Sprintf("/api/banks/held/%d/%s", held, action), nil).want(http.StatusNotFound)
	}
}

// Payments that a file brought first are left out of the bank's readings; when the file is
// undone they come from the bank.
func TestBankBringsBackWhatAnUndoneFileHad(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	account := c.newAccount()
	file := statement(t, "swedbank.csv")
	file["format"], file["account"] = c.format("Swedbank").ID, account
	c.do(http.MethodPost, "/api/imports", file).want(http.StatusCreated)
	imported := c.history()[0].ID

	app.bank.payments["uid-1"] = []obj{paid("e1", "2026-11-03", "1480.00", "Northwind Ltd", "Salary, October")}
	app.bank.balance["uid-1"] = "100.00"
	bank := c.connectBank()
	c.match(bank.ID, account).want(http.StatusNoContent)
	if first := c.bankReading(bank.ID, "update", obj{}); first.Added != 0 {
		t.Fatalf("first reading = %+v", first)
	}

	c.do(http.MethodDelete, batchPath(imported), nil).want(http.StatusNoContent)
	if again := c.bankReading(bank.ID, "update", obj{}); again.Added != 1 {
		t.Errorf("reading after the file is undone = %+v", again)
	}
}

// After an undo the daily updates are paused; switching them on starts them again.
func TestBankAutoSwitchEndsPause(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	app.bank.payments["uid-1"] = []obj{paid("e1", "2026-03-02", "-18.40", "Kiosk", "Paper")}
	app.bank.balance["uid-1"] = "100.00"
	bank := c.connectBank()
	c.match(bank.ID, c.newAccount()).want(http.StatusNoContent)
	done := c.bankReading(bank.ID, "update", obj{})
	c.do(http.MethodDelete, batchPath(*done.Batch), nil).want(http.StatusNoContent)

	c.do(http.MethodPut, fmt.Sprintf("/api/banks/accounts/%d/auto", bank.ID), obj{"auto": true}).want(http.StatusNoContent)
	if a := c.banks().Connections[0].Accounts[0]; a.Paused {
		t.Errorf("still paused: %+v", a)
	}
}

// Once a day the payments arrive by themselves; after a failure the next try is a day later.
func TestBankDailyUpdate(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	app.bank.payments["uid-1"] = []obj{paid("e1", "2026-03-02", "-18.40", "Kiosk", "Paper")}
	app.bank.balance["uid-1"] = "100.00"
	bank := c.connectBank()
	c.match(bank.ID, c.newAccount()).want(http.StatusNoContent)
	c.bankReading(bank.ID, "update", obj{})

	app.bank.payments["uid-1"] = append(app.bank.payments["uid-1"], paid("e2", "2026-03-03", "-2.00", "Kiosk", "Milk"))
	app.exec("UPDATE bank_accounts SET tried_at = NULL")
	app.banks.ReadDue(t.Context())
	if n := app.queryInt("SELECT count(*) FROM transactions"); n != 2 {
		t.Fatalf("payments after the daily update = %d, want 2", n)
	}

	app.bank.fail = unreadable
	app.exec("UPDATE bank_accounts SET tried_at = NULL")
	app.banks.ReadDue(t.Context())
	if got := c.banks().Connections[0].Accounts[0].Problem; got != "failed" {
		t.Errorf("problem = %q, want failed", got)
	}
	if n := app.queryInt("SELECT count(*) FROM bank_accounts WHERE tried_at IS NULL"); n != 0 {
		t.Error("the failed try is not noted, so it would be repeated every hour")
	}
}

// Another adult of the household can look at a connection and update it, never change it.
func TestBankConnectionOfSomebodyElse(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	bank := c.connectBank()
	connection := c.banks().Connections[0].ID
	c.do(http.MethodPost, "/api/people", obj{"name": "Jānis", "login": true, "username": "janis", "password": testPassword}).
		want(http.StatusNoContent)
	janis := app.client()
	janis.login("janis", testPassword).want(http.StatusOK)

	if o := janis.banks(); len(o.Connections) != 1 || o.Connections[0].Own {
		t.Fatalf("what Jānis sees = %+v", o.Connections)
	}
	janis.match(bank.ID, 0).want(http.StatusNotFound)
	janis.do(http.MethodPut, fmt.Sprintf("/api/banks/accounts/%d/auto", bank.ID), obj{"auto": false}).want(http.StatusNotFound)
	janis.do(http.MethodDelete, fmt.Sprintf("/api/banks/connections/%d", connection), nil).want(http.StatusNotFound)
}

// Removing a person takes their bank connection and their key along.
func TestBankConnectionOfARemovedPerson(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.do(http.MethodPost, "/api/people", obj{"name": "Jānis", "login": true, "username": "janis", "password": testPassword}).
		want(http.StatusNoContent)
	janis := app.client()
	janis.login("janis", testPassword).want(http.StatusOK)
	janis.connectBank()

	c.do(http.MethodDelete, personPath(c.person("Jānis").ID), nil).want(http.StatusNoContent)
	if o := c.banks(); len(o.Connections) != 0 {
		t.Errorf("connections left = %+v", o.Connections)
	}
	if len(app.bank.keys) != 0 {
		t.Errorf("%d keys left", len(app.bank.keys))
	}
}

// A backup holds no key: on another PC the connection says so and asks for it again.
func TestBankAfterRestoreOnAnotherPC(t *testing.T) {
	old := newTestApp(t)
	c := old.setUp()
	bank := c.connectBank()
	c.match(bank.ID, c.newAccount()).want(http.StatusNoContent)

	app := newTestApp(t)
	browser := app.client()
	browser.do(http.MethodPost, "/api/setup/restore", old.backupOf()).want(http.StatusNoContent)
	browser.login("анна", testPassword).want(http.StatusOK)
	if o := browser.banks(); !o.KeyLost || len(o.Connections) != 1 {
		t.Fatalf("after the restore = %+v", o)
	}
	res := browser.do(http.MethodPost, fmt.Sprintf("/api/banks/accounts/%d/update", bank.ID), obj{})
	if res.Code == http.StatusOK {
		t.Error("read a bank without the key")
	}
	if got := browser.banks().Connections[0].Accounts[0].Problem; got != "key" {
		t.Errorf("problem = %q, want key", got)
	}
}
