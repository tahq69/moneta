package server

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

type formatBody struct {
	ID       int64
	Name     string
	Bank     string
	Kind     string
	Changed  bool
	Newer    bool
	LastUsed string
	Headers  []string
	Settings obj
}

type lineBody struct {
	Line    int
	Status  string
	Date    string
	Amount  *int64
	Fee     int64
	Problem string
	Column  *int
}

type readingBody struct {
	FileName string
	Format   *formatBody
	Fits     []formatBody
	Settings obj
	Cells    [][]string
	Lines    []lineBody
	From, To string
	Opening  *int64
	Closing  *int64
	Account  *struct {
		ID  int64
		Why string
	}
	First bool
}

type batchBody struct {
	ID       int64
	FileName string
	Format   string
	Account  int64
	From, To string
	Added    int64
	Known    int64
	Skipped  int64
	At       string
	Balance  *struct{ Statement, Moneta int64 }
}

type knownAccountBody struct {
	accountBody
	NoStatements bool
	KnownAs      []struct {
		ID   int64
		Text string
		From string
	}
}

// statement is a body with an invented statement from testdata/statements.
func statement(t *testing.T, name string) obj {
	t.Helper()
	content, err := os.ReadFile(filepath.Join("..", "..", "testdata", "statements", name))
	if err != nil {
		t.Fatal(err)
	}
	return obj{"fileName": name, "content": content}
}

func with(body, extra obj) obj {
	out := obj{}
	for k, v := range body {
		out[k] = v
	}
	for k, v := range extra {
		out[k] = v
	}
	return out
}

func (c *client) read(body obj) readingBody {
	c.app.t.Helper()
	var r readingBody
	c.do(http.MethodPost, "/api/imports/read", body).want(http.StatusOK).decode(&r)
	return r
}

func (c *client) formats() []formatBody {
	c.app.t.Helper()
	var formats []formatBody
	c.do(http.MethodGet, "/api/formats", nil).want(http.StatusOK).decode(&formats)
	return formats
}

func (c *client) format(name string) formatBody {
	c.app.t.Helper()
	formats := c.formats()
	i := slices.IndexFunc(formats, func(f formatBody) bool { return f.Name == name })
	if i < 0 {
		c.app.t.Fatalf("no format %q", name)
	}
	return formats[i]
}

func (c *client) account(id int64) knownAccountBody {
	c.app.t.Helper()
	var accounts []knownAccountBody
	c.do(http.MethodGet, "/api/accounts", nil).want(http.StatusOK).decode(&accounts)
	for _, a := range accounts {
		if a.ID == id {
			return a
		}
	}
	c.app.t.Fatalf("no account %d", id)
	return knownAccountBody{}
}

func (c *client) addAccount(body obj) int64 {
	c.app.t.Helper()
	var a accountBody
	c.do(http.MethodPost, "/api/accounts", body).want(http.StatusCreated).decode(&a)
	return a.ID
}

func (c *client) history() []batchBody {
	c.app.t.Helper()
	var batches []batchBody
	c.do(http.MethodGet, "/api/imports", nil).want(http.StatusOK).decode(&batches)
	return batches
}

func count(lines []lineBody, status string) int {
	n := 0
	for _, l := range lines {
		if l.Status == status {
			n++
		}
	}
	return n
}

func formatPath(id int64) string { return fmt.Sprintf("/api/formats/%d", id) }

func batchPath(id int64) string { return fmt.Sprintf("/api/imports/%d", id) }

func TestReadyMadeFormats(t *testing.T) {
	c := newTestApp(t).setUp()
	var names []string
	for _, f := range c.formats() {
		if f.Kind != "ready" || f.Changed || f.Newer || f.LastUsed != "" || len(f.Headers) == 0 {
			t.Errorf("format %+v, want a ready one never used", f)
		}
		names = append(names, f.Name)
	}
	slices.Sort(names)
	if !slices.Equal(names, []string{"Revolut", "Swedbank"}) {
		t.Fatalf("formats %v, want Revolut and Swedbank", names)
	}
	if got := len(c.formats()); got != 2 {
		t.Fatalf("%d formats after listing again, want 2", got)
	}
}

func TestImportSwedbank(t *testing.T) {
	c := newTestApp(t).setUp()
	typed := newAccount(c.person("Anna").ID, "Swedbank", "checking", "")
	typed["openingBalance"] = 100_00
	checking := c.addAccount(typed)
	file := statement(t, "swedbank.csv")

	// The format is found by its columns; Moneta has no idea yet which account it is.
	r := c.read(file)
	if r.Format == nil || r.Format.Name != "Swedbank" || len(r.Fits) != 1 || r.Account != nil {
		t.Fatalf("reading %+v, want the Swedbank format and no account", r)
	}
	if count(r.Lines, "new") != 7 || count(r.Lines, "skipped") != 2 || r.From != "2026-11-02" || r.To != "2026-11-12" {
		t.Fatalf("lines %+v from %s to %s", r.Lines, r.From, r.To)
	}
	if r.Opening == nil || *r.Opening != 1240_55 || r.Closing == nil || *r.Closing != 2427_78 {
		t.Fatalf("balances %v %v", r.Opening, r.Closing)
	}

	// Compared with the account: it has no payments, so it takes the opening balance.
	if r = c.read(with(file, obj{"account": checking})); !r.First {
		t.Fatal("an account without payments must take the opening balance")
	}
	var batch batchBody
	c.do(http.MethodPost, "/api/imports", with(file, obj{"format": r.Format.ID, "account": checking})).
		want(http.StatusCreated).decode(&batch)
	if batch.Added != 7 || batch.Known != 0 || batch.Skipped != 2 || batch.Format != "Swedbank" ||
		batch.FileName != "swedbank.csv" || batch.From != "2026-11-02" || batch.To != "2026-11-12" {
		t.Fatalf("batch %+v", batch)
	}
	if batch.Balance == nil || batch.Balance.Statement != 2427_78 || batch.Balance.Moneta != 2427_78 {
		t.Fatalf("balance %+v, want 2427.78 in both", batch.Balance)
	}
	account := c.account(checking)
	if account.Balance != 2427_78 || account.OpeningBalance != 1240_55 || !account.HasPayments || account.NoStatements {
		t.Fatalf("account after the import %+v", account)
	}
	if len(account.KnownAs) != 1 || account.KnownAs[0].Text != "LV00TEST0000000001234" || account.KnownAs[0].From != "statement" {
		t.Fatalf("known as %+v, want the account number of the statement", account.KnownAs)
	}

	// The next time the account is known by its number, and every payment is there already.
	r = c.read(file)
	if r.Account == nil || r.Account.ID != checking || r.Account.Why != "key" || r.First {
		t.Fatalf("account %+v first %v, want the account by its number", r.Account, r.First)
	}
	if count(r.Lines, "known") != 7 || count(r.Lines, "new") != 0 {
		t.Fatalf("lines %+v, want all known", r.Lines)
	}
	c.do(http.MethodPost, "/api/imports", with(file, obj{"format": r.Format.ID, "account": checking})).
		wantError(http.StatusUnprocessableEntity, "error.nothing_to_import")

	c.do(http.MethodDelete, accountPath(checking), nil).wantError(http.StatusConflict, "error.account_has_payments")
	if h := c.history(); len(h) != 1 || h[0].ID != batch.ID || h[0].Account != checking {
		t.Fatalf("history %+v", h)
	}
	if c.format("Swedbank").LastUsed == "" {
		t.Fatal("the format does not know it was used")
	}

	// Undo takes the payments away and puts back the opening balance that was typed.
	c.do(http.MethodDelete, batchPath(batch.ID), nil).want(http.StatusNoContent)
	c.do(http.MethodDelete, batchPath(batch.ID), nil).want(http.StatusNotFound)
	account = c.account(checking)
	if account.Balance != 100_00 || account.OpeningBalance != 100_00 || account.HasPayments || !account.NoStatements {
		t.Fatalf("account after undo %+v", account)
	}
	if h := c.history(); len(h) != 0 {
		t.Fatalf("history after undo %+v", h)
	}

	// Forgetting the number: the last account of the format is offered instead.
	c.do(http.MethodDelete, fmt.Sprintf("%s/known/%d", accountPath(checking), account.KnownAs[0].ID), nil).
		want(http.StatusNoContent)
	if r = c.read(file); r.Account == nil || r.Account.Why != "last" {
		t.Fatalf("account %+v, want the last account of the format", r.Account)
	}
	c.do(http.MethodDelete, accountPath(checking), nil).want(http.StatusNoContent)
	if r = c.read(file); r.Account != nil {
		t.Fatalf("account %+v after it was deleted", r.Account)
	}
}

func TestImportRevolut(t *testing.T) {
	c := newTestApp(t).setUp()
	card := c.addAccount(newAccount(nil, "Revolut", "card", ""))
	file := statement(t, "revolut.csv")

	r := c.read(with(file, obj{"account": card}))
	if r.Format == nil || r.Format.Name != "Revolut" || count(r.Lines, "new") != 5 || count(r.Lines, "skipped") != 2 {
		t.Fatalf("reading %+v", r)
	}
	var batch batchBody
	c.do(http.MethodPost, "/api/imports", with(file, obj{"format": r.Format.ID, "account": card})).
		want(http.StatusCreated).decode(&batch)
	// The fee of the cash machine is in the balance.
	if batch.Balance == nil || batch.Balance.Statement != 409_50 || batch.Balance.Moneta != 409_50 {
		t.Fatalf("balance %+v, want 409.50 in both", batch.Balance)
	}
	if got := c.account(card).Balance; got != 409_50 {
		t.Fatalf("account balance %d, want 409.50", got)
	}
	// No account number in the file: the last account of the format is offered.
	if r = c.read(file); r.Account == nil || r.Account.ID != card || r.Account.Why != "last" {
		t.Fatalf("account %+v", r.Account)
	}
}

// When a statement before this one is missing, the balances differ and the batch says so.
func TestImportShowsDifference(t *testing.T) {
	c := newTestApp(t).setUp()
	card := c.addAccount(newAccount(nil, "Revolut", "card", ""))
	revolut := c.format("Revolut")

	// One payment from October, so the November statement is not the first import.
	october := []byte("Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n" +
		"CARD_PAYMENT,Current,2026-10-20 10:00:00,2026-10-21 10:00:00,Shop,-45.00,0.00,EUR,COMPLETED,\n")
	c.do(http.MethodPost, "/api/imports", obj{"fileName": "", "content": october, "format": revolut.ID, "account": card}).
		want(http.StatusCreated)

	var batch batchBody
	c.do(http.MethodPost, "/api/imports", with(statement(t, "revolut.csv"), obj{"format": revolut.ID, "account": card})).
		want(http.StatusCreated).decode(&batch)
	if batch.Balance == nil || batch.Balance.Statement != 409_50 || batch.Balance.Moneta != 409_50-318_90-45_00 {
		t.Fatalf("balance %+v", batch.Balance)
	}
}

func TestImportOfAnUnknownBank(t *testing.T) {
	c := newTestApp(t).setUp()
	checking := c.addAccount(newAccount(nil, "Harbour Bank", "checking", ""))
	file := statement(t, "debit-credit.csv")

	// No format fits: the settings are a guess.
	r := c.read(file)
	if r.Format != nil || len(r.Fits) != 0 {
		t.Fatalf("format %+v fits %+v, want none", r.Format, r.Fits)
	}
	settings := r.Settings
	if settings["separator"] != ";" || settings["decimal"] != "," || settings["firstLine"] != float64(3) {
		t.Fatalf("guessed settings %+v", settings)
	}
	if got, want := fmt.Sprint(settings["columns"]), "[date who description out in balance]"; got != want {
		t.Fatalf("guessed columns %s, want %s", got, want)
	}

	// Lines that cannot be read say why, in the language of the request.
	c.header.Set("Accept-Language", "lv")
	r = c.read(with(file, obj{"settings": settings, "account": checking}))
	c.header.Del("Accept-Language")
	if count(r.Lines, "new") != 4 || count(r.Lines, "problem") != 3 {
		t.Fatalf("lines %+v", r.Lines)
	}
	problem := r.Lines[slices.IndexFunc(r.Lines, func(l lineBody) bool { return l.Status == "problem" })]
	if problem.Problem != "“9 nov” nav datums." || problem.Column == nil || *problem.Column != 0 {
		t.Fatalf("problem %+v", problem)
	}

	// Settings without an amount are not a format.
	c.do(http.MethodPost, "/api/formats", obj{"name": "Harbour Bank", "headers": []string{}, "settings": with(settings, obj{"columns": []string{"date"}})}).
		wantError(http.StatusUnprocessableEntity, "error.format_incomplete")
	var format formatBody
	// The page sends the line above the first payment as the names of the columns.
	headers := r.Cells[int(settings["firstLine"].(float64))-2]
	c.do(http.MethodPost, "/api/formats", obj{"name": "  Harbour Bank ", "headers": headers, "settings": settings}).
		want(http.StatusCreated).decode(&format)
	if format.Name != "Harbour Bank" || format.Kind != "own" {
		t.Fatalf("format %+v", format)
	}
	// The next file of this bank is read with it.
	if r = c.read(file); r.Format == nil || r.Format.ID != format.ID {
		t.Fatalf("format %+v, want the new one", r.Format)
	}
	var batch batchBody
	c.do(http.MethodPost, "/api/imports", with(file, obj{"format": format.ID, "account": checking})).
		want(http.StatusCreated).decode(&batch)
	if batch.Added != 4 || batch.Skipped != 3 || batch.Balance == nil || batch.Balance.Statement != 2111_30 {
		t.Fatalf("batch %+v", batch)
	}

	// Own formats can be renamed and deleted; the history keeps the name they had.
	c.do(http.MethodPut, formatPath(format.ID)+"/name", obj{"name": "Harbour"}).want(http.StatusOK)
	c.do(http.MethodDelete, formatPath(format.ID), nil).want(http.StatusNoContent)
	if h := c.history(); len(h) != 1 || h[0].Format != "Harbour Bank" {
		t.Fatalf("history %+v", h)
	}
}

func TestChangingAReadyMadeFormat(t *testing.T) {
	c := newTestApp(t).setUp()
	revolut := c.format("Revolut")

	var saved formatBody
	c.do(http.MethodPut, formatPath(revolut.ID), obj{"name": "Revolut", "headers": revolut.Headers, "settings": with(revolut.Settings, obj{"payments": nil})}).
		want(http.StatusOK).decode(&saved)
	if !saved.Changed || saved.Kind != "ready" || saved.Settings["payments"] != nil {
		t.Fatalf("changed format %+v", saved)
	}
	// Ready-made formats are not deleted; they are put back as they came.
	c.do(http.MethodDelete, formatPath(revolut.ID), nil).want(http.StatusNotFound)
	var reset formatBody
	c.do(http.MethodPost, formatPath(revolut.ID)+"/reset", nil).want(http.StatusOK).decode(&reset)
	if reset.Changed || reset.Settings["payments"] == nil {
		t.Fatalf("reset format %+v", reset)
	}
}

func TestStatementsThatCannotBeRead(t *testing.T) {
	c := newTestApp(t).setUp()
	for name, content := range map[string][]byte{
		"empty":   {},
		"picture": {0x89, 'P', 'N', 'G', 0, 0, 0, 0},
		"spaces":  []byte(" \n\n "),
	} {
		t.Log(name)
		c.do(http.MethodPost, "/api/imports/read", obj{"fileName": name, "content": content}).
			wantError(http.StatusUnprocessableEntity, "error.not_a_statement")
	}
	bad := obj{"separator": "|", "firstLine": 1, "decimal": ",", "dates": "DD.MM.YYYY", "columns": []string{}, "outValue": ""}
	c.do(http.MethodPost, "/api/imports/read", with(statement(t, "revolut.csv"), obj{"settings": bad})).
		want(http.StatusUnprocessableEntity)
}

func TestImportsOfAnotherHousehold(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	checking := c.addAccount(newAccount(nil, "Swedbank", "checking", ""))
	file := statement(t, "swedbank.csv")
	swedbank := c.format("Swedbank")
	var batch batchBody
	c.do(http.MethodPost, "/api/imports", with(file, obj{"format": swedbank.ID, "account": checking})).
		want(http.StatusCreated).decode(&batch)
	keyID := c.account(checking).KnownAs[0].ID

	other := app.otherHousehold()
	if slices.ContainsFunc(other.formats(), func(f formatBody) bool { return f.ID == swedbank.ID }) {
		t.Fatal("the other household sees a format of this one")
	}
	if r := other.read(file); r.Account != nil || count(r.Lines, "known") != 0 {
		t.Fatalf("the other household's reading %+v", r)
	}
	if h := other.history(); len(h) != 0 {
		t.Fatalf("the other household sees %+v", h)
	}
	otherSwedbank := other.format("Swedbank")
	other.do(http.MethodPost, "/api/imports/read", with(file, obj{"format": swedbank.ID})).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/imports/read", with(file, obj{"account": checking})).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/imports", with(file, obj{"format": otherSwedbank.ID, "account": checking})).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/imports", with(file, obj{"format": swedbank.ID, "account": checking})).want(http.StatusNotFound)
	other.do(http.MethodDelete, batchPath(batch.ID), nil).want(http.StatusNotFound)
	other.do(http.MethodDelete, fmt.Sprintf("%s/known/%d", accountPath(checking), keyID), nil).want(http.StatusNotFound)
	other.do(http.MethodPut, formatPath(swedbank.ID), obj{"name": "X", "headers": []string{}, "settings": swedbank.Settings}).want(http.StatusNotFound)
	other.do(http.MethodPut, formatPath(swedbank.ID)+"/name", obj{"name": "X"}).want(http.StatusNotFound)
	other.do(http.MethodPost, formatPath(swedbank.ID)+"/reset", nil).want(http.StatusNotFound)

	if a := c.account(checking); a.Balance != 2427_78 || len(a.KnownAs) != 1 {
		t.Fatalf("account after the other household tried %+v", a)
	}
	if h := c.history(); len(h) != 1 || c.format("Swedbank").Name != "Swedbank" {
		t.Fatalf("history %+v", h)
	}
}
