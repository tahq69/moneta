package server

import (
	"fmt"
	"net/http"
	"testing"
)

// How many categories "Used lately" shows is each person's own number.
func TestRecentCategoriesNumber(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	account := c.addAccount(newAccount(c.person("Anna").ID, "Swedbank", "checking", ""))
	// Twelve categories chosen by hand.
	for i, category := range c.categories().Categories[:12] {
		id := app.pay(account, "2026-11-02", -100, "Corner Shop", "")
		app.exec("UPDATE transactions SET category_id = ?, source = 'manual', locked = 1, classified_at = ? WHERE id = ?",
			category.ID, fmt.Sprintf("2026-12-01T10:00:%02dZ", i), id)
	}
	c.do(http.MethodPost, "/api/people", obj{"name": "Janis", "login": true, "username": "janis", "password": testPassword}).
		want(http.StatusNoContent)
	janis := app.client()
	janis.login("janis", testPassword).want(http.StatusOK)

	shows := func(who *client, want int) {
		t.Helper()
		if got := who.categories().Recent; len(got) != want {
			t.Fatalf("%d categories used lately, want %d", len(got), want)
		}
		if got := who.session().User.RecentCategories; got != want {
			t.Fatalf("the number is %d, want %d", got, want)
		}
	}
	shows(c, 4)
	for _, n := range []int{0, 10} {
		c.do(http.MethodPatch, "/api/profile", obj{"recentCategories": n}).want(http.StatusOK)
		shows(c, n)
	}
	for _, n := range []int{-1, 11} {
		c.do(http.MethodPatch, "/api/profile", obj{"recentCategories": n}).want(http.StatusUnprocessableEntity)
	}
	// Changing something else keeps the number.
	c.do(http.MethodPatch, "/api/profile", obj{"theme": "dark"}).want(http.StatusOK)
	shows(c, 10)
	shows(janis, 4)

	c.do(http.MethodDelete, "/api/session", nil).want(http.StatusNoContent)
	c.login("анна", testPassword).want(http.StatusOK)
	shows(c, 10)
}
