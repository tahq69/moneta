package server

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
)

type sideBody struct{ Account, Other int64 }

type flowBody struct {
	transactionBody
	Transfer *sideBody
	Mirror   bool
	Counted  *int64
}

type flowPage struct {
	Transactions []flowBody
	Count, Sum   int64
	Summary      struct{ Income, Spent, Unsorted int64 }
	Checks       []struct {
		ID         int64
		Payment    flowBody
		Candidates []flowBody
	}
	Withdrawals []flowBody
}

func (c *client) flows(query string) flowPage {
	c.app.t.Helper()
	var page flowPage
	c.do(http.MethodGet, "/api/transactions"+query, nil).want(http.StatusOK).decode(&page)
	return page
}

// flow returns the payment of the page with this amount.
func flow(t *testing.T, page flowPage, amount int64) flowBody {
	t.Helper()
	for _, x := range page.Transactions {
		if x.Amount == amount {
			return x
		}
	}
	t.Fatalf("no payment of %d among %d", amount, len(page.Transactions))
	return flowBody{}
}

// family has Anna's accounts: a Swedbank account with the statement swedbank-own.csv, a Revolut
// card without statements, a wallet and a savings account. The ready-made rule finds cash.
type family struct {
	app                             *testApp
	c                               *client
	checking, card, wallet, savings int64
	batch                           int64
}

func newFamily(t *testing.T) family { t.Helper(); return newFamilyWith(t, false) }

// newFamilyWith makes the family; with shared, the Swedbank account belongs to nobody, so it is
// not clear whose wallet its cash goes to.
func newFamilyWith(t *testing.T, shared bool) family {
	t.Helper()
	app := newTestApp(t)
	c := app.setUp()
	anna := c.person("Anna").ID
	f := family{app: app, c: c}
	var owner any = anna
	if shared {
		owner = nil
	}
	f.checking = c.addAccount(newAccount(owner, "Swedbank", "checking", ""))
	f.card = c.addAccount(newAccount(anna, "Revolut", "card", ""))
	wallet := newAccount(anna, "", "cash", "")
	wallet["since"] = "2026-11-01"
	f.wallet = c.addAccount(wallet)
	f.savings = c.addAccount(newAccount(anna, "Swedbank", "savings", ""))
	c.do(http.MethodPost, "/api/rule-packs", obj{"picks": []obj{{"key": "swedbank/cash"}}}).want(http.StatusNoContent)
	f.batch = f.importInto(t, "swedbank-own.csv", f.checking)
	return f
}

func (f family) importInto(t *testing.T, name string, account int64) int64 {
	t.Helper()
	file := statement(t, name)
	r := f.c.read(with(file, obj{"account": account}))
	var batch batchBody
	f.c.do(http.MethodPost, "/api/imports", with(file, obj{"format": r.Format.ID, "account": account})).
		want(http.StatusCreated).decode(&batch)
	return batch.ID
}

func TestWithdrawalGoesToTheWallet(t *testing.T) {
	f := newFamily(t)
	c := f.c
	atm := flow(t, c.flows("?month=2026-11"), -40_00)
	if atm.Transfer == nil || atm.Transfer.Account != f.wallet || atm.Transfer.Other == 0 || atm.By != "auto_match" || atm.Category != 0 {
		t.Fatalf("cash taken out %+v", atm)
	}
	// The wallet has no statements: Moneta adds the other side there.
	inWallet := c.flows(fmt.Sprintf("?month=2026-11&account=%d", f.wallet))
	if len(inWallet.Transactions) != 1 || !inWallet.Transactions[0].Mirror || inWallet.Transactions[0].Amount != 40_00 ||
		inWallet.Transactions[0].Transfer.Other != atm.ID || inWallet.Transactions[0].Transfer.Account != f.checking {
		t.Fatalf("wallet %+v", inWallet.Transactions)
	}
	if got := c.account(f.wallet).Balance; got != 40_00 {
		t.Fatalf("wallet balance %d", got)
	}
	// Without an account a mirror is not shown, and money between own accounts is neither income
	// nor spending.
	all := c.flows("?month=2026-11")
	if all.Count != 4 || all.Summary.Spent != 25_00+200_00+100_00 || all.Sum != -325_00 {
		t.Fatalf("all: count %d, spent %d, sum %d", all.Count, all.Summary.Spent, all.Sum)
	}
	// A side Moneta added cannot be changed by itself.
	mirror := inWallet.Transactions[0]
	c.do(http.MethodPut, transactionPath(mirror.ID), obj{"category": c.category("Groceries").ID, "note": ""}).
		wantError(http.StatusConflict, "error.added_by_moneta")

	// Undoing the import takes the mirror with it.
	c.do(http.MethodDelete, batchPath(f.batch), nil).want(http.StatusNoContent)
	if got := c.flows(fmt.Sprintf("?month=all&account=%d", f.wallet)); got.Count != 0 {
		t.Fatalf("after undo the wallet has %d", got.Count)
	}
}

func TestTransferFoundWhenTheOtherStatementComes(t *testing.T) {
	f := newFamily(t)
	c := f.c
	topUp := flow(t, c.flows("?month=2026-11"), -200_00)
	if topUp.Transfer != nil {
		t.Fatalf("top-up before the card has a statement: %+v", topUp)
	}
	f.importInto(t, "revolut.csv", f.card)

	all := c.flows("?month=2026-11")
	topUp = flow(t, all, -200_00)
	if topUp.Transfer == nil || topUp.Transfer.Account != f.card || topUp.Transfer.Other == 0 || topUp.By != "auto_match" {
		t.Fatalf("top-up %+v", topUp)
	}
	// One line without an account: the side the money left.
	if slices.ContainsFunc(all.Transactions, func(x flowBody) bool { return x.Amount == 200_00 }) {
		t.Fatal("the incoming side is shown without an account")
	}
	onCard := flow(t, c.flows(fmt.Sprintf("?month=2026-11&account=%d", f.card)), 200_00)
	if onCard.Transfer == nil || onCard.Transfer.Account != f.checking || onCard.Transfer.Other != topUp.ID {
		t.Fatalf("card side %+v", onCard)
	}
	transfers := c.flows("?month=2026-11&kind=transfer")
	if transfers.Count != 2 { // the top-up and the cash taken out
		t.Fatalf("transfers %d", transfers.Count)
	}

	// "Not a transfer" frees both sides, and Moneta does not join them again.
	var done doneBody
	c.do(http.MethodDelete, transactionPath(topUp.ID)+"/transfer", nil).want(http.StatusOK).decode(&done)
	if done.Changed != 2 {
		t.Fatalf("unmark changed %d", done.Changed)
	}
	if got := flow(t, c.flows("?month=2026-11"), -200_00); got.Transfer != nil {
		t.Fatalf("after unmark %+v", got)
	}
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
	if got := flow(t, c.flows("?month=2026-11"), -200_00); got.Transfer == nil || got.Transfer.Other != onCard.ID {
		t.Fatalf("after undo %+v", got)
	}

	// A category chosen by hand makes it a payment again. Moneta had joined the other side by
	// itself, so that one is a plain payment again too.
	c.choose(topUp.ID, c.category("Other").ID)
	if got := flow(t, c.flows(fmt.Sprintf("?month=2026-11&account=%d", f.card)), 200_00); got.Transfer != nil {
		t.Fatalf("card side after a category %+v", got)
	}

	// Joined by hand, the other side stays a transfer that waits.
	c.do(http.MethodPut, transactionPath(onCard.ID)+"/transfer", obj{"account": f.checking, "other": topUp.ID}).want(http.StatusOK)
	c.choose(topUp.ID, c.category("Other").ID)
	if got := flow(t, c.flows(fmt.Sprintf("?month=2026-11&account=%d", f.card)), 200_00); got.Transfer == nil || got.Transfer.Other != 0 || got.Transfer.Account != f.checking {
		t.Fatalf("card side joined by hand, after a category %+v", got)
	}
}

// Undoing an import takes back the transfers it made: the other side is a payment again.
func TestUndoImportFreesTheOtherSide(t *testing.T) {
	f := newFamily(t)
	c := f.c
	batch := f.importInto(t, "revolut.csv", f.card)
	if got := flow(t, c.flows("?month=2026-11"), -200_00); got.Transfer == nil {
		t.Fatalf("not joined %+v", got)
	}
	c.do(http.MethodDelete, batchPath(batch), nil).want(http.StatusNoContent)
	got := flow(t, c.flows("?month=2026-11"), -200_00)
	if got.Transfer != nil || got.By != "" {
		t.Fatalf("after undo %+v", got)
	}
	if n := f.app.queryInt("SELECT count(*) FROM transfers"); n != 1 { // the cash taken out
		t.Fatalf("transfers left %d", n)
	}
}

func TestMarkTransferByHand(t *testing.T) {
	f := newFamily(t)
	c := f.c
	toSavings := flow(t, c.flows("?month=2026-11"), -100_00)

	var done doneBody
	c.do(http.MethodPut, transactionPath(toSavings.ID)+"/transfer", obj{"account": f.savings}).want(http.StatusOK).decode(&done)
	got := flow(t, c.flows("?month=2026-11"), -100_00)
	if got.Transfer == nil || got.Transfer.Account != f.savings || got.Transfer.Other == 0 || got.By != "manual" {
		t.Fatalf("marked %+v", got)
	}
	if c.account(f.savings).Balance != 100_00 {
		t.Fatalf("savings balance %d", c.account(f.savings).Balance)
	}
	// Moneta learned the name the savings account has in the statement.
	known := c.account(f.savings).KnownAs
	if len(known) != 1 || known[0].Text != "Anna Test" || known[0].From != "transfer" {
		t.Fatalf("known as %+v", known)
	}
	c.do(http.MethodDelete, accountPath(f.savings)+fmt.Sprintf("/known/%d?from=transfer", known[0].ID), nil).want(http.StatusNoContent)
	if len(c.account(f.savings).KnownAs) != 0 {
		t.Fatal("the name was not forgotten")
	}

	// The page of savings shows the money paid in.
	var savings struct {
		Year   int
		Years  []int
		Moves  []struct{ ID, Amount, From, To int64 }
		Income []int64
	}
	c.do(http.MethodGet, "/api/savings", nil).want(http.StatusOK).decode(&savings)
	if savings.Year != 2026 || len(savings.Moves) != 1 || savings.Moves[0].Amount != 100_00 ||
		savings.Moves[0].From != f.checking || savings.Moves[0].To != f.savings || len(savings.Income) != 12 {
		t.Fatalf("savings %+v", savings)
	}
	c.do(http.MethodPut, fmt.Sprintf("/api/transfers/%d/counted", savings.Moves[0].ID), obj{"counted": false}).want(http.StatusNoContent)

	// The undo takes it back, with the side Moneta added.
	c.do(http.MethodPost, undoPath(done.Undo), nil).want(http.StatusNoContent)
	if got := flow(t, c.flows("?month=2026-11"), -100_00); got.Transfer != nil {
		t.Fatalf("after undo %+v", got)
	}
	if c.account(f.savings).Balance != 0 {
		t.Fatalf("savings balance after undo %d", c.account(f.savings).Balance)
	}

	// Not to itself, not to a loan.
	c.do(http.MethodPut, transactionPath(toSavings.ID)+"/transfer", obj{"account": f.checking}).want(http.StatusUnprocessableEntity)
	loan := c.addAccount(newAccount(c.person("Anna").ID, "Swedbank", "loan", ""))
	c.do(http.MethodPut, transactionPath(toSavings.ID)+"/transfer", obj{"account": loan}).want(http.StatusUnprocessableEntity)
	// To an own account that is not in Moneta.
	c.do(http.MethodPut, transactionPath(toSavings.ID)+"/transfer", obj{}).want(http.StatusOK)
	if got := flow(t, c.flows("?month=2026-11"), -100_00); got.Transfer == nil || got.Transfer.Account != 0 {
		t.Fatalf("to outside %+v", got)
	}
}

func TestRuleMakesTransfers(t *testing.T) {
	f := newFamily(t)
	c := f.c
	rule := obj{"conditions": []obj{who("anna test")}, "transfer": obj{"account": f.savings}}
	var preview struct {
		Matches []struct {
			Transaction transactionBody
			Group       string
			SideKind    string
		}
	}
	c.do(http.MethodPost, "/api/rules/preview", rule).want(http.StatusOK).decode(&preview)
	if len(preview.Matches) != 1 || preview.Matches[0].Group != "change" || preview.Matches[0].SideKind != "added" {
		t.Fatalf("preview %+v", preview)
	}
	c.saveRule(0, rule)
	got := flow(t, c.flows("?month=2026-11"), -100_00)
	if got.Transfer == nil || got.Transfer.Account != f.savings || got.By != "rule" {
		t.Fatalf("by rule %+v", got)
	}
	if c.account(f.savings).Balance != 100_00 {
		t.Fatalf("savings %d", c.account(f.savings).Balance)
	}
	// Loans are no place for a rule's transfers.
	loan := c.addAccount(newAccount(c.person("Anna").ID, "Swedbank", "loan", ""))
	c.do(http.MethodPost, "/api/rules", with(rule, obj{"transfer": obj{"account": loan}})).want(http.StatusUnprocessableEntity)
}

func TestCountingCash(t *testing.T) {
	f := newFamily(t) // the wallet got 40.00 from the cash machine
	c := f.c
	var count struct {
		ID       int64
		Replaced *struct{ Amount int64 }
	}
	c.do(http.MethodPost, "/api/cash-counts", obj{"account": f.wallet, "date": "2026-11-25", "amount": 30_00}).
		want(http.StatusCreated).decode(&count)
	if count.Replaced != nil {
		t.Fatalf("replaced %+v", count.Replaced)
	}
	if got := c.account(f.wallet).Balance; got != 30_00 {
		t.Fatalf("balance after the count %d", got)
	}
	missing := flow(t, c.flows(fmt.Sprintf("?month=2026-11&account=%d", f.wallet)), -10_00)
	if missing.Counted == nil || *missing.Counted != 30_00 || missing.Category != c.category("Cash, not recorded").ID {
		t.Fatalf("difference %+v", missing)
	}
	var accounts []struct {
		ID      int64
		Counted *struct {
			Date       string
			Difference int64
		}
	}
	c.do(http.MethodGet, "/api/accounts", nil).want(http.StatusOK).decode(&accounts)
	for _, a := range accounts {
		if a.ID == f.wallet && (a.Counted == nil || a.Counted.Date != "2026-11-25" || a.Counted.Difference != -10_00) {
			t.Fatalf("wallet counted %+v", a.Counted)
		}
	}
	// It cannot be changed like a payment in cash.
	c.do(http.MethodPut, cashPath(missing.ID), obj{"account": f.wallet, "date": "2026-11-25", "amount": -1_00}).
		wantError(http.StatusConflict, "error.count_row")

	// A second count of the day takes the place of the first; more cash came from somewhere.
	c.do(http.MethodPost, "/api/cash-counts", obj{"account": f.wallet, "date": "2026-11-25", "amount": 45_00}).
		want(http.StatusCreated).decode(&count)
	if count.Replaced == nil || count.Replaced.Amount != 30_00 {
		t.Fatalf("replaced %+v", count.Replaced)
	}
	more := flow(t, c.flows(fmt.Sprintf("?month=2026-11&account=%d", f.wallet)), 5_00)
	if more.Transfer == nil || more.Transfer.Account != 0 {
		t.Fatalf("more cash %+v", more)
	}
	if got := c.account(f.wallet).Balance; got != 45_00 {
		t.Fatalf("balance after the second count %d", got)
	}

	// A payment written down before the count changes what the count found.
	c.do(http.MethodPost, "/api/cash", obj{"account": f.wallet, "date": "2026-11-24", "amount": -5_00, "who": "Market"}).want(http.StatusCreated)
	if got := c.account(f.wallet).Balance; got != 45_00 {
		t.Fatalf("balance with an earlier payment %d", got)
	}
	flow(t, c.flows(fmt.Sprintf("?month=2026-11&account=%d", f.wallet)), 10_00)

	c.do(http.MethodDelete, fmt.Sprintf("/api/cash-counts/%d", count.ID), nil).want(http.StatusNoContent)
	if got := c.account(f.wallet).Balance; got != 35_00 {
		t.Fatalf("balance without the count %d", got)
	}
	c.do(http.MethodPost, "/api/cash-counts", obj{"account": f.checking, "date": "2026-11-25", "amount": 1_00}).
		wantError(http.StatusUnprocessableEntity, "error.not_cash")
}

func TestAnswers(t *testing.T) {
	f := newFamilyWith(t, true)
	c := f.c
	// Cash taken out of a shared account: whose wallet did it go to?
	page := c.flows("?month=2026-11")
	if len(page.Withdrawals) != 1 || page.Withdrawals[0].Category != c.category("Cash withdrawals").ID {
		t.Fatalf("withdrawals %+v", page.Withdrawals)
	}
	atm := page.Withdrawals[0]
	c.do(http.MethodPut, transactionPath(atm.ID)+"/wallet", obj{"wallet": f.wallet}).want(http.StatusOK)
	if got := flow(t, c.flows("?month=2026-11"), -40_00); got.Transfer == nil || got.Transfer.Account != f.wallet {
		t.Fatalf("after the answer %+v", got)
	}
	c.do(http.MethodPut, transactionPath(atm.ID)+"/wallet", obj{"wallet": f.checking}).wantError(http.StatusUnprocessableEntity, "error.not_cash")

	// "No" to a payment that may be a transfer is remembered.
	shop := flow(t, c.flows("?month=2026-11"), -25_00)
	c.do(http.MethodPost, transactionPath(shop.ID)+"/transfer-answer", obj{}).want(http.StatusOK)
	var sides struct{ Transactions []flowBody }
	c.do(http.MethodGet, transactionPath(shop.ID)+"/sides", nil).want(http.StatusOK).decode(&sides)
	if len(sides.Transactions) != 0 {
		t.Fatalf("sides %+v", sides.Transactions)
	}
}

func TestTransfersOfAnotherHousehold(t *testing.T) {
	f := newFamily(t)
	c := f.c
	f.importInto(t, "revolut.csv", f.card)
	topUp := flow(t, c.flows("?month=2026-11"), -200_00)
	shop := flow(t, c.flows("?month=2026-11"), -25_00)
	var count struct{ ID int64 }
	c.do(http.MethodPost, "/api/cash-counts", obj{"account": f.wallet, "date": "2026-11-25", "amount": 30_00}).
		want(http.StatusCreated).decode(&count)
	c.do(http.MethodPut, transactionPath(flow(t, c.flows("?month=2026-11"), -100_00).ID)+"/transfer", obj{"account": f.savings}).want(http.StatusOK)
	var savings struct{ Moves []struct{ ID int64 } }
	c.do(http.MethodGet, "/api/savings", nil).want(http.StatusOK).decode(&savings)
	c.saveRule(0, obj{"conditions": []obj{who("anna")}, "category": c.category("Other").ID})
	name := c.account(f.savings).KnownAs[0].ID

	other := f.app.otherHousehold()
	other.do(http.MethodGet, transactionPath(shop.ID)+"/sides", nil).want(http.StatusNotFound)
	other.do(http.MethodPut, transactionPath(shop.ID)+"/transfer", obj{}).want(http.StatusNotFound)
	other.do(http.MethodDelete, transactionPath(topUp.ID)+"/transfer", nil).want(http.StatusNotFound)
	other.do(http.MethodPost, transactionPath(shop.ID)+"/transfer-answer", obj{}).want(http.StatusNotFound)
	other.do(http.MethodPost, transactionPath(shop.ID)+"/transfer-answer", obj{"other": topUp.ID}).want(http.StatusNotFound)
	other.do(http.MethodPut, transactionPath(shop.ID)+"/wallet", obj{}).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/cash-counts", obj{"account": f.wallet, "date": "2026-11-25", "amount": 1_00}).want(http.StatusNotFound)
	other.do(http.MethodDelete, fmt.Sprintf("/api/cash-counts/%d", count.ID), nil).want(http.StatusNotFound)
	other.do(http.MethodPut, fmt.Sprintf("/api/transfers/%d/counted", savings.Moves[0].ID), obj{"counted": false}).want(http.StatusNotFound)
	other.do(http.MethodDelete, fmt.Sprintf("/api/transfers/%d/group", savings.Moves[0].ID), nil).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/savings/chains", obj{"out": savings.Moves[0].ID, "in": topUp.ID, "one": true}).want(http.StatusNotFound)
	other.do(http.MethodDelete, accountPath(f.savings)+fmt.Sprintf("/known/%d?from=transfer", name), nil).want(http.StatusNotFound)
	other.do(http.MethodPost, "/api/rules", obj{"conditions": []obj{who("x")}, "transfer": obj{"account": f.savings}}).want(http.StatusNotFound)

	var theirs struct {
		Moves []struct{ ID int64 }
		Years []int
	}
	other.do(http.MethodGet, "/api/savings", nil).want(http.StatusOK).decode(&theirs)
	if len(theirs.Moves) != 0 || len(theirs.Years) != 0 {
		t.Fatalf("the other household sees savings %+v", theirs)
	}
	if got := other.flows("?month=2026-11"); len(got.Checks) != 0 || len(got.Withdrawals) != 0 {
		t.Fatalf("the other household sees checks %+v", got)
	}
	if got := flow(t, c.flows("?month=2026-11"), -200_00); got.Transfer == nil {
		t.Fatal("our transfer changed")
	}
}
