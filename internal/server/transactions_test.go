package server

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"
)

type categoryBody struct {
	ID       int64
	Names    struct{ En, Lv, Ru string }
	Kind     string
	Parent   int64
	Icon     string
	Color    int64
	Tax      string
	Payments int64
}

type categoriesBody struct {
	Categories []categoryBody
	Recent     []int64
}

type rawCell struct{ Name, Value string }

type transactionBody struct {
	ID          int64
	Account     int64
	Date        string
	Who         string
	Description string
	Amount      int64
	Category    int64
	By          string
	Rule        int64
	Own         bool
	Note        string
	File        string
	Raw         []rawCell
	Tags        []tagLinkBody
}

type partBody struct {
	Category int64
	Amount   int64
	Inside   []partBody
}

type pageBody struct {
	Transactions []transactionBody
	Count        int64
	Sum          int64
	Month        string
	Months       []string
	Summary      struct {
		Income, Spent, Unsorted int64
		Parts                   []partBody
	}
}

func (c *client) categories() categoriesBody {
	c.app.t.Helper()
	var out categoriesBody
	c.do(http.MethodGet, "/api/categories", nil).want(http.StatusOK).decode(&out)
	return out
}

// category returns the category with this English name.
func (c *client) category(en string) categoryBody {
	c.app.t.Helper()
	all := c.categories().Categories
	i := slices.IndexFunc(all, func(x categoryBody) bool { return x.Names.En == en })
	if i < 0 {
		c.app.t.Fatalf("no category %q", en)
	}
	return all[i]
}

func (c *client) transactions(query string) pageBody {
	c.app.t.Helper()
	var page pageBody
	c.do(http.MethodGet, "/api/transactions"+query, nil).want(http.StatusOK).decode(&page)
	return page
}

func categoryPath(id int64) string    { return fmt.Sprintf("/api/categories/%d", id) }
func transactionPath(id int64) string { return fmt.Sprintf("/api/transactions/%d", id) }
func cashPath(id int64) string        { return fmt.Sprintf("/api/cash/%d", id) }

// imported sets up a household with the invented Swedbank statement of November 2026 imported:
// one salary of 1480.00 and six payments out, 292.77 together.
func imported(t *testing.T) (*testApp, *client, int64) {
	t.Helper()
	app := newTestApp(t)
	c := app.setUp()
	checking := c.addAccount(newAccount(c.person("Anna").ID, "Swedbank", "checking", ""))
	file := statement(t, "swedbank.csv")
	r := c.read(file)
	c.do(http.MethodPost, "/api/imports", with(file, obj{"format": r.Format.ID, "account": checking})).want(http.StatusCreated)
	return app, c, checking
}

// byWho returns the first payment of the page to or from who.
func byWho(page pageBody, who string) transactionBody {
	for _, x := range page.Transactions {
		if x.Who == who {
			return x
		}
	}
	return transactionBody{}
}

func TestReadyMadeCategories(t *testing.T) {
	c := newTestApp(t).setUp()
	all := c.categories()
	if len(all.Categories) != 36 || len(all.Recent) != 0 {
		t.Fatalf("got %d categories and recent %v, want the 36 of spec §10.4", len(all.Categories), all.Recent)
	}
	housing, utilities := c.category("Housing"), c.category("Utilities")
	if utilities.Parent != housing.ID || utilities.Color != housing.Color || utilities.Names.Lv != "Komunālie maksājumi" ||
		utilities.Names.Ru != "Коммунальные услуги" || utilities.Kind != "spending" {
		t.Fatalf("utilities %+v under %+v", utilities, housing)
	}
	if c.category("Doctors").Tax != "health" || c.category("Children").Tax != "ask" || c.category("Pharmacy").Tax != "" {
		t.Fatal("ready-made tax rules differ from spec §7.11")
	}
	if c.category("Salary").Kind != "income" {
		t.Fatal("Salary must be income")
	}

	// A deleted ready-made category does not come back.
	c.do(http.MethodDelete, categoryPath(c.category("Gifts").ID), nil).want(http.StatusNoContent)
	if got := len(c.categories().Categories); got != 35 {
		t.Fatalf("after deleting one: %d", got)
	}
}

func TestCategories(t *testing.T) {
	c := newTestApp(t).setUp()
	fishing := obj{"names": obj{"lv": "Makšķerēšana"}, "kind": "spending", "icon": "shapes", "color": 7}
	var made categoryBody
	c.do(http.MethodPost, "/api/categories", fishing).want(http.StatusCreated).decode(&made)
	if made.Names.Lv != "Makšķerēšana" || made.Names.En != "" || made.Color != 7 || made.Parent != 0 {
		t.Fatalf("made %+v", made)
	}

	// One name is needed; the same name in the same place is refused, whatever the letter case.
	c.do(http.MethodPost, "/api/categories", obj{"names": obj{"en": "  "}, "kind": "spending", "icon": "shapes", "color": 1}).
		wantError(http.StatusUnprocessableEntity, "error.name_required")
	c.do(http.MethodPost, "/api/categories", with(fishing, obj{"names": obj{"lv": "MAKŠĶERĒŠANA"}})).
		wantError(http.StatusConflict, "error.category_name_taken")

	// Inside another one it takes the parent's colour, whatever was sent.
	transport := c.category("Transport")
	var taxi categoryBody
	c.do(http.MethodPost, "/api/categories", obj{"names": obj{"en": "Taxi"}, "kind": "spending", "icon": "car", "color": 1, "parent": transport.ID}).
		want(http.StatusCreated).decode(&taxi)
	if taxi.Color != transport.Color {
		t.Fatalf("taxi colour %d, want the parent's %d", taxi.Color, transport.Color)
	}
	// Two levels only, and the same kind only.
	c.do(http.MethodPost, "/api/categories", obj{"names": obj{"en": "Night"}, "kind": "spending", "icon": "car", "color": 1, "parent": taxi.ID}).
		want(http.StatusUnprocessableEntity)
	c.do(http.MethodPost, "/api/categories", obj{"names": obj{"en": "Tips"}, "kind": "income", "icon": "coins", "color": 1, "parent": transport.ID}).
		want(http.StatusUnprocessableEntity)
	// Income has nothing to do with the tax refund.
	c.do(http.MethodPost, "/api/categories", obj{"names": obj{"en": "Gifts in"}, "kind": "income", "icon": "gift", "color": 1, "tax": "health"}).
		want(http.StatusUnprocessableEntity)

	// A new colour of the parent goes to the ones inside.
	changed := obj{"names": obj{"en": "Transport"}, "kind": "spending", "icon": "car", "color": 2}
	c.do(http.MethodPut, categoryPath(transport.ID), changed).want(http.StatusOK)
	if c.category("Taxi").Color != 2 || c.category("Fuel").Color != 2 {
		t.Fatal("children must follow the colour of their parent")
	}
	// The kind is chosen once.
	c.do(http.MethodPut, categoryPath(transport.ID), with(changed, obj{"kind": "income"})).want(http.StatusUnprocessableEntity)

	// One with others inside cannot be deleted.
	c.do(http.MethodDelete, categoryPath(transport.ID), nil).wantError(http.StatusConflict, "error.category_has_children")
	c.do(http.MethodDelete, categoryPath(taxi.ID), nil).want(http.StatusNoContent)
	c.do(http.MethodDelete, categoryPath(taxi.ID), nil).want(http.StatusNotFound)
}

// names are the English names of the categories of one kind inside one category (0: the main
// ones), in the order of the lists.
func (c *client) names(kind string, parent int64) []string {
	c.app.t.Helper()
	var out []string
	for _, x := range c.categories().Categories {
		if x.Kind == kind && x.Parent == parent {
			out = append(out, x.Names.En)
		}
	}
	return out
}

func movePath(id int64) string { return categoryPath(id) + "/position" }

func TestCategoryOrder(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	mains := c.names("spending", 0)
	income := c.names("income", 0)
	transport := c.category("Transport")
	inside := c.names("spending", transport.ID)

	// A main category moves among the main ones of its kind.
	last := c.category(mains[len(mains)-1])
	c.do(http.MethodPut, movePath(last.ID), obj{"position": 0}).want(http.StatusNoContent)
	want := append([]string{last.Names.En}, mains[:len(mains)-1]...)
	if got := c.names("spending", 0); !slices.Equal(got, want) {
		t.Fatalf("main ones %v, want %v", got, want)
	}
	// One inside moves inside its parent; a place past the end is the last one.
	c.do(http.MethodPut, movePath(c.category(inside[0]).ID), obj{"position": 99}).want(http.StatusNoContent)
	wantInside := append(slices.Clone(inside[1:]), inside[0])
	if got := c.names("spending", transport.ID); !slices.Equal(got, wantInside) {
		t.Fatalf("inside %v, want %v", got, wantInside)
	}
	if got := c.names("income", 0); !slices.Equal(got, income) {
		t.Fatalf("income moved too: %v", got)
	}

	// New ones go to the end, and so does one that moves into another category.
	var made categoryBody
	fishing := obj{"names": obj{"en": "Fishing"}, "kind": "spending", "icon": "shapes", "color": 1}
	c.do(http.MethodPost, "/api/categories", fishing).want(http.StatusCreated).decode(&made)
	if got := c.names("spending", 0); got[len(got)-1] != "Fishing" {
		t.Fatalf("a new one is at %v", got)
	}
	c.do(http.MethodPut, categoryPath(made.ID), with(fishing, obj{"parent": transport.ID})).want(http.StatusOK)
	if got := c.names("spending", transport.ID); !slices.Equal(got, append(wantInside, "Fishing")) {
		t.Fatalf("moved into Transport: %v", got)
	}
	// Changing anything else does not move it.
	c.do(http.MethodPut, categoryPath(last.ID), obj{"names": obj{"en": "Renamed"}, "kind": "spending", "icon": "shapes", "color": 2}).
		want(http.StatusOK)
	if got := c.names("spending", 0); got[0] != "Renamed" {
		t.Fatalf("renaming moved it: %v", got)
	}

	c.do(http.MethodPut, movePath(999999), obj{"position": 0}).want(http.StatusNotFound)
	c.do(http.MethodPut, movePath(made.ID), obj{"position": -1}).want(http.StatusUnprocessableEntity)

	// Another household can neither move these nor sees its own order change.
	other := app.otherHousehold()
	if theirs := other.names("spending", 0); !slices.Equal(theirs, mains) {
		t.Fatalf("their order %v, want the ready-made %v", theirs, mains)
	}
	before := c.names("spending", 0)
	other.do(http.MethodPut, movePath(last.ID), obj{"position": 3}).want(http.StatusNotFound)
	if got := c.names("spending", 0); !slices.Equal(got, before) {
		t.Fatalf("another household moved it: %v", got)
	}
}

func TestTransactions(t *testing.T) {
	_, c, checking := imported(t)
	page := c.transactions("")
	if page.Month != "2026-11" || !slices.Equal(page.Months, []string{"2026-11"}) || page.Count != 7 || len(page.Transactions) != 7 {
		t.Fatalf("page %+v", page)
	}
	if page.Sum != 1480_00-292_77 {
		t.Fatalf("sum %d", page.Sum)
	}
	// The newest first.
	if page.Transactions[0].Date != "2026-11-12" || page.Transactions[6].Date != "2026-11-02" {
		t.Fatalf("order %s … %s", page.Transactions[0].Date, page.Transactions[6].Date)
	}
	shop := byWho(page, "Corner Shop")
	if shop.Amount != -18_40 || shop.Account != checking || shop.Own || shop.File != "swedbank.csv" || shop.Category != 0 || shop.By != "" {
		t.Fatalf("shop %+v", shop)
	}
	// The line of the statement, by the names of its columns.
	i := slices.IndexFunc(shop.Raw, func(r rawCell) bool { return r.Name == "Saņēmējs/Maksātājs" })
	if i < 0 || shop.Raw[i].Value != "Corner Shop" {
		t.Fatalf("raw %+v", shop.Raw)
	}

	// Without categories everything was spent or came in by its sign.
	s := page.Summary
	if s.Income != 1480_00 || s.Spent != 292_77 || s.Unsorted != 7 || len(s.Parts) != 1 || s.Parts[0].Category != 0 {
		t.Fatalf("summary %+v", s)
	}

	// Filters: money in, money out, search without the marks over letters, another month.
	if got := c.transactions("?kind=in"); got.Count != 1 || got.Transactions[0].Who != "Northwind Ltd" {
		t.Fatalf("money in %+v", got)
	}
	if got := c.transactions("?kind=out"); got.Count != 6 || got.Sum != -292_77 {
		t.Fatalf("money out %+v", got)
	}
	if got := c.transactions("?search=janis%20berzins"); got.Count != 1 {
		t.Fatalf("search found %d", got.Count)
	}
	if got := c.transactions("?search=kr00-0001"); got.Count != 2 {
		t.Fatalf("search in the reference found %d", got.Count)
	}
	if got := c.transactions("?month=2026-10"); got.Count != 0 || got.Summary.Spent != 0 {
		t.Fatalf("October %+v", got)
	}
	if got := c.transactions(fmt.Sprintf("?month=all&account=%d", checking)); got.Count != 7 {
		t.Fatalf("all months of the account: %d", got.Count)
	}
	if got := c.transactions("?kind=transfer"); got.Count != 0 {
		t.Fatalf("transfers come with M5, got %d", got.Count)
	}
	if got := c.transactions("?offset=5"); len(got.Transactions) != 2 || got.Count != 7 {
		t.Fatalf("second page %d of %d", len(got.Transactions), got.Count)
	}
	c.do(http.MethodGet, "/api/transactions?month=2026-13", nil).want(http.StatusUnprocessableEntity)
}

// The size counts, not the direction, and both ends are included.
func TestFilteringByAmount(t *testing.T) {
	app, c, _ := imported(t)
	for query, want := range map[string]struct{ count, sum int64 }{
		"?amountFrom=460&amountTo=1840":         {3, -27_60},  // the ends
		"?amountFrom=1841":                      {4, 1214_83}, // money in and out
		"?amountTo=459":                         {0, 0},
		"?amountFrom=2000&amountTo=1000":        {0, 0}, // from above to
		"?kind=out&amountFrom=1841":             {3, -265_17},
		"?search=bakery&amountTo=460&month=all": {2, -9_20},
		"?amountFrom=0&amountTo=0":              {7, 1480_00 - 292_77}, // neither is set
	} {
		got := c.transactions(query)
		if got.Count != want.count || got.Sum != want.sum {
			t.Errorf("%s: %d payments, %d cents, want %d and %d", query, got.Count, got.Sum, want.count, want.sum)
		}
		if got.Summary.Spent != 292_77 {
			t.Errorf("%s changed the summary: %+v", query, got.Summary)
		}
	}
	c.do(http.MethodGet, "/api/transactions?amountFrom=-1", nil).want(http.StatusUnprocessableEntity)
	if got := app.otherHousehold().transactions("?month=all&amountFrom=1"); got.Count != 0 {
		t.Fatalf("the other household finds %d", got.Count)
	}
}

func TestChoosingACategory(t *testing.T) {
	app, c, _ := imported(t)
	groceries, fuel, salary := c.category("Groceries"), c.category("Fuel"), c.category("Salary")
	transport := c.category("Transport")
	page := c.transactions("")
	shop, bakery, wages := byWho(page, "Corner Shop"), byWho(page, "Bakery on the Square"), byWho(page, "Northwind Ltd")

	// Chosen by hand: manual and locked, so rules (M4) leave it alone.
	c.do(http.MethodPut, transactionPath(shop.ID), obj{"category": groceries.ID, "note": ""}).want(http.StatusNoContent)
	c.do(http.MethodPut, transactionPath(bakery.ID), obj{"category": fuel.ID, "note": " for the trip "}).want(http.StatusNoContent)
	c.do(http.MethodPut, transactionPath(wages.ID), obj{"category": salary.ID, "note": ""}).want(http.StatusNoContent)
	if app.queryInt("SELECT locked FROM transactions WHERE id = ?", shop.ID) != 1 {
		t.Fatal("a category chosen by hand must be locked")
	}

	page = c.transactions("")
	if got := byWho(page, "Corner Shop"); got.Category != groceries.ID || got.By != "manual" {
		t.Fatalf("shop %+v", got)
	}
	notes := 0
	for _, x := range page.Transactions {
		if x.Note == "for the trip" {
			notes++
		}
	}
	if notes != 1 {
		t.Fatal("the note must be saved trimmed, on that payment only")
	}

	// The summary: income by its category, spending by top category with the ones inside.
	s := page.Summary
	if s.Income != 1480_00 || s.Spent != 292_77 || s.Unsorted != 4 {
		t.Fatalf("summary %+v", s)
	}
	want := []partBody{
		{Category: 0, Amount: 269_77},
		{Category: groceries.ID, Amount: 18_40},
		{Category: transport.ID, Amount: 4_60, Inside: []partBody{{Category: fuel.ID, Amount: 4_60}}},
	}
	if fmt.Sprint(s.Parts) != fmt.Sprint(want) {
		t.Fatalf("parts %+v, want %+v", s.Parts, want)
	}
	// The other filters do not change it; a category finds the ones inside it.
	if got := c.transactions(fmt.Sprintf("?category=%d", transport.ID)); got.Count != 1 || fmt.Sprint(got.Summary.Parts) != fmt.Sprint(want) {
		t.Fatalf("by transport %+v", got)
	}
	if got := c.transactions("?category=none"); got.Count != 4 {
		t.Fatalf("without a category: %d", got.Count)
	}
	if c.category("Groceries").Payments != 1 {
		t.Fatal("a category must count its payments")
	}

	// The categories chosen last come first.
	app.exec("UPDATE transactions SET classified_at = '2026-12-01T10:00:00.001Z' WHERE id = ?", wages.ID)
	app.exec("UPDATE transactions SET classified_at = '2026-12-01T10:00:00.002Z' WHERE id = ?", shop.ID)
	app.exec("UPDATE transactions SET classified_at = '2026-12-01T10:00:00.003Z' WHERE id = ?", bakery.ID)
	if got := c.categories(); !slices.Equal(got.Recent, []int64{fuel.ID, groceries.ID, salary.ID}) {
		t.Fatalf("recent %v", got.Recent)
	}

	// Without a category it has none again, and is no longer locked.
	c.do(http.MethodPut, transactionPath(shop.ID), obj{"note": ""}).want(http.StatusNoContent)
	if got := byWho(c.transactions(""), "Corner Shop"); got.Category != 0 || got.By != "" {
		t.Fatalf("cleared %+v", got)
	}
	if app.queryInt("SELECT locked FROM transactions WHERE id = ?", shop.ID) != 0 {
		t.Fatal("a payment without a category must not be locked")
	}

	// Deleting a used category asks where its payments go.
	c.do(http.MethodDelete, categoryPath(fuel.ID), nil).wantError(http.StatusConflict, "error.category_in_use")
	c.do(http.MethodDelete, categoryPath(fuel.ID)+fmt.Sprintf("?to=%d", groceries.ID), nil).want(http.StatusNoContent)
	if app.queryInt("SELECT category_id FROM transactions WHERE id = ?", bakery.ID) != groceries.ID {
		t.Fatal("the payments of a deleted category must go to the chosen one")
	}

	// An unknown category or payment is not found.
	c.do(http.MethodPut, transactionPath(shop.ID), obj{"category": 99999, "note": ""}).want(http.StatusNotFound)
	c.do(http.MethodPut, transactionPath(99999), obj{"note": ""}).want(http.StatusNotFound)
}

func TestCashPayments(t *testing.T) {
	_, c, checking := imported(t)
	wallet := newAccount(c.person("Anna").ID, "", "cash", "")
	wallet["openingBalance"] = 50_00
	wallet["since"] = "2026-11-01"
	cash := c.addAccount(wallet)
	groceries := c.category("Groceries")

	var made struct{ ID int64 }
	c.do(http.MethodPost, "/api/cash", obj{"account": cash, "date": "2026-11-20", "amount": -12_30, "category": groceries.ID, "who": " Market "}).
		want(http.StatusCreated).decode(&made)
	got := byWho(c.transactions("?month=2026-11"), "Market")
	if got.ID != made.ID || !got.Own || got.Amount != -12_30 || got.Category != groceries.ID || got.By != "manual" || got.File != "" {
		t.Fatalf("cash payment %+v", got)
	}
	if c.account(cash).Balance != 50_00-12_30 {
		t.Fatalf("wallet balance %d", c.account(cash).Balance)
	}

	// Only in cash accounts, never later than today, never before the wallet starts, never zero.
	payment := obj{"account": checking, "date": "2026-11-20", "amount": -1_00}
	c.do(http.MethodPost, "/api/cash", payment).wantError(http.StatusUnprocessableEntity, "error.not_cash")
	c.do(http.MethodPost, "/api/cash", with(payment, obj{"account": cash, "date": "2026-10-31"})).
		wantError(http.StatusUnprocessableEntity, "error.date_before_start")
	c.do(http.MethodPost, "/api/cash", with(payment, obj{"account": cash, "date": time.Now().AddDate(0, 0, 2).Format(time.DateOnly)})).
		wantError(http.StatusUnprocessableEntity, "error.date_in_future")
	c.do(http.MethodPost, "/api/cash", with(payment, obj{"account": cash, "amount": 0})).
		wantError(http.StatusUnprocessableEntity, "error.amount_required")
	c.do(http.MethodPost, "/api/cash", with(payment, obj{"account": cash, "date": time.Now().Format(time.DateOnly)})).
		want(http.StatusCreated)

	// Everything about it can be changed; a row from a bank never can.
	c.do(http.MethodPut, cashPath(made.ID), obj{"account": cash, "date": "2026-11-21", "amount": 5_00, "who": "Grandma"}).want(http.StatusOK)
	got = byWho(c.transactions("?month=2026-11"), "Grandma")
	if got.Amount != 5_00 || got.Date != "2026-11-21" || got.Category != 0 {
		t.Fatalf("changed %+v", got)
	}
	shop := byWho(c.transactions("?month=2026-11"), "Corner Shop")
	c.do(http.MethodPut, cashPath(shop.ID), with(payment, obj{"account": cash})).want(http.StatusNotFound)
	c.do(http.MethodDelete, cashPath(shop.ID), nil).want(http.StatusNotFound)

	c.do(http.MethodDelete, cashPath(made.ID), nil).want(http.StatusNoContent)
	c.do(http.MethodDelete, cashPath(made.ID), nil).want(http.StatusNotFound)

	// No statement goes into a cash account: it would bring the same cash twice.
	file := statement(t, "swedbank.csv")
	r := c.read(file)
	c.do(http.MethodPost, "/api/imports", with(file, obj{"format": r.Format.ID, "account": cash})).
		wantError(http.StatusUnprocessableEntity, "error.statement_into_cash")
}

func TestTransactionsOfAnotherHousehold(t *testing.T) {
	app, c, _ := imported(t)
	shop := byWho(c.transactions(""), "Corner Shop")
	groceries := c.category("Groceries")
	wallet := newAccount(c.person("Anna").ID, "", "cash", "")
	wallet["since"] = "2026-11-01"
	cash := c.addAccount(wallet)
	var own struct{ ID int64 }
	c.do(http.MethodPost, "/api/cash", obj{"account": cash, "date": "2026-11-20", "amount": -1_00}).want(http.StatusCreated).decode(&own)

	other := app.otherHousehold()
	if got := other.transactions(""); got.Count != 0 || len(got.Months) != 0 {
		t.Fatalf("the other household sees %+v", got)
	}
	if got := other.transactions(fmt.Sprintf("?month=all&category=%d", groceries.ID)); got.Count != 0 {
		t.Fatalf("the other household finds %d", got.Count)
	}
	theirs := other.categories().Categories
	if len(theirs) != 36 || slices.ContainsFunc(theirs, func(x categoryBody) bool { return x.ID == groceries.ID }) {
		t.Fatal("each household has categories of its own")
	}
	mine := obj{"names": obj{"en": "Groceries"}, "kind": "spending", "icon": "basket", "color": 3}
	other.do(http.MethodPut, categoryPath(groceries.ID), mine).want(http.StatusNotFound)
	other.do(http.MethodDelete, categoryPath(groceries.ID), nil).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/categories", with(mine, obj{"names": obj{"en": "Mine"}, "parent": groceries.ID})).want(http.StatusNotFound)
	other.do(http.MethodPut, transactionPath(shop.ID), obj{"note": "x"}).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/cash", obj{"account": cash, "date": "2026-11-20", "amount": -1_00}).want(http.StatusNotFound)
	other.do(http.MethodPut, cashPath(own.ID), obj{"account": cash, "date": "2026-11-20", "amount": -1_00}).want(http.StatusNotFound)
	other.do(http.MethodDelete, cashPath(own.ID), nil).want(http.StatusNotFound)

	// Their categories cannot go on our payments, and ours are no place for theirs.
	their := theirs[0].ID
	c.do(http.MethodPut, transactionPath(shop.ID), obj{"category": their, "note": ""}).want(http.StatusNotFound)
	other.do(http.MethodDelete, categoryPath(their)+fmt.Sprintf("?to=%d", groceries.ID), nil).want(http.StatusNotFound)
	if got := byWho(c.transactions(""), "Corner Shop"); got.Note != "" || got.Category != 0 {
		t.Fatalf("our payment changed: %+v", got)
	}
}

func TestTransactionsOfAWholeYear(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	wallet := newAccount(c.person("Anna").ID, "", "cash", "")
	wallet["since"] = "2023-01-01"
	cash := c.addAccount(wallet)
	for day, amount := range map[string]int{
		"2023-06-15": -1_00, "2025-01-01": -2_00, "2025-12-31": -4_00, "2026-01-01": -8_00,
	} {
		c.do(http.MethodPost, "/api/cash", obj{"account": cash, "date": day, "amount": amount}).want(http.StatusCreated)
	}

	// The first and the last day belong to the year, the days beside it do not.
	got := c.transactions("?month=2025")
	if got.Month != "2025" || got.Count != 2 || got.Sum != -6_00 || got.Summary.Spent != 6_00 || got.Summary.Unsorted != 2 {
		t.Fatalf("2025: %+v", got)
	}
	if got.Transactions[0].Date != "2025-12-31" || got.Transactions[1].Date != "2025-01-01" {
		t.Fatalf("days %+v", got.Transactions)
	}
	if got := c.transactions("?month=2025&search=nothing"); got.Count != 0 || got.Summary.Spent != 6_00 {
		t.Fatalf("filters leave the summary of the year alone: %+v", got)
	}
	if got := c.transactions("?month=2024"); got.Count != 0 || got.Month != "2024" || got.Summary.Spent != 0 {
		t.Fatalf("a year without payments: %+v", got)
	}
	for _, wrong := range []string{"25", "20255", "2025-", "2025-13", "year"} {
		c.do(http.MethodGet, "/api/transactions?month="+wrong, nil).want(http.StatusUnprocessableEntity)
	}

	if got := app.otherHousehold().transactions("?month=2025"); got.Count != 0 || got.Summary.Spent != 0 {
		t.Fatalf("the other household sees %+v", got)
	}
}
