package server

import (
	"net/http"
	"testing"
)

type computerBody struct {
	Language         string
	StartWithWindows bool
	DataFolder       string
	Phone            struct {
		On               bool
		Address, Problem string
	}
}

func (c *client) computer() computerBody {
	c.app.t.Helper()
	var body computerBody
	c.do(http.MethodGet, "/api/computer", nil).want(http.StatusOK).decode(&body)
	return body
}

func TestPhoneAccessIsOffUntilSomebodySwitchesItOn(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	if got := c.computer(); got.Phone.On || got.Phone.Address != "" || got.DataFolder != app.dir.Path() {
		t.Fatalf("at the start: %+v", got)
	}

	c.do(http.MethodPut, "/api/computer/phone", obj{"on": true}).want(http.StatusNoContent)
	got := c.computer().Phone
	if !got.On || got.Address != "http://192.168.1.24:47800" || got.Problem != "" {
		t.Errorf("switched on: %+v", got)
	}
	if !app.dir.Settings().Phone {
		t.Error("the choice is not remembered for the next start")
	}

	c.do(http.MethodPut, "/api/computer/phone", obj{"on": false}).want(http.StatusNoContent)
	if got := c.computer().Phone; got.On || got.Address != "" {
		t.Errorf("switched off: %+v", got)
	}
	if app.dir.Settings().Phone {
		t.Error("off is not remembered")
	}
}

func TestPhoneAccessSaysWhatIsInTheWay(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	c.do(http.MethodPut, "/api/computer/phone", obj{"on": true}).want(http.StatusNoContent)

	app.host.problem = "public"
	if got := c.computer().Phone; !got.On || got.Problem != "public" {
		t.Errorf("a public network: %+v", got)
	}

	app.host.problem = ""
	app.phone.addresses = nil
	if got := c.computer().Phone; got.Problem != "offline" || got.Address != "" {
		t.Errorf("no network: %+v", got)
	}
}

// What belongs to the computer can be changed only from it. A phone may read it.
func TestComputerSettingsOnlyOnThisComputer(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	phone := app.phoneClient()
	phone.login("анна", testPassword).want(http.StatusOK)

	phone.do(http.MethodPut, "/api/computer/phone", obj{"on": true}).want(http.StatusForbidden)
	phone.do(http.MethodPatch, "/api/computer", obj{"startWithWindows": true}).want(http.StatusForbidden)
	phone.do(http.MethodPatch, "/api/computer", obj{"language": "en"}).want(http.StatusForbidden)
	if app.phone.on || app.host.autostart {
		t.Fatal("a phone changed what belongs to the computer")
	}
	phone.computer()
	if got := c.computer(); got.Language != "lv" {
		t.Errorf("language = %q", got.Language)
	}
}

func TestStartWithWindowsAndLanguageForNewMembers(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()

	c.do(http.MethodPatch, "/api/computer", obj{"startWithWindows": true}).want(http.StatusNoContent)
	if !app.host.autostart || !c.computer().StartWithWindows {
		t.Error("start with Windows was not switched on")
	}
	c.do(http.MethodPatch, "/api/computer", obj{"startWithWindows": false}).want(http.StatusNoContent)
	if app.host.autostart {
		t.Error("start with Windows was not switched off")
	}

	c.do(http.MethodPatch, "/api/computer", obj{"language": "ru"}).want(http.StatusNoContent)
	if got := c.computer().Language; got != "ru" {
		t.Errorf("language = %q", got)
	}
	if got := app.client().session().DefaultLanguage; got != "ru" {
		t.Errorf("the login page speaks %q", got)
	}
	c.do(http.MethodPatch, "/api/computer", obj{"language": "xx"}).want(http.StatusUnprocessableEntity)
}

func TestWrongPasswordsHaveToWait(t *testing.T) {
	app := newTestApp(t)
	app.setUp()
	c := app.phoneClient()
	for range 5 {
		c.login("анна", "wrong").want(http.StatusUnauthorized)
	}
	// Also the right password waits, or the wait would be no help.
	c.login("анна", testPassword).want(http.StatusTooManyRequests)
	// Another name is not held back by it.
	c.login("nobody", "wrong").want(http.StatusUnauthorized)
}

func TestRightPasswordForgetsTheWrongOnes(t *testing.T) {
	app := newTestApp(t)
	app.setUp()
	c := app.client()
	for range 4 {
		c.login("анна", "wrong").want(http.StatusUnauthorized)
	}
	c.login("анна", testPassword).want(http.StatusOK)
	for range 4 {
		c.login("анна", "wrong").want(http.StatusUnauthorized)
	}
	c.login("анна", testPassword).want(http.StatusOK)
}

func TestNewsShowsWhatPeopleHaveNotSeen(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	type news struct {
		Releases []struct {
			Version, Date string
			Notes         []struct{ Text, To string }
		}
		Unseen int
	}
	var got news
	c.do(http.MethodGet, "/api/news", nil).want(http.StatusOK).decode(&got)
	if len(got.Releases) == 0 || got.Releases[0].Date == "" || len(got.Releases[0].Notes) == 0 || got.Releases[0].Notes[0].Text == "" {
		t.Fatalf("news: %+v", got)
	}
	if got.Unseen != 0 {
		t.Errorf("%d unseen right after setting up", got.Unseen)
	}

	// Somebody who last saw an older version has the newer ones to read.
	app.exec("UPDATE users SET last_seen_version = '0.0.0'")
	c.do(http.MethodGet, "/api/news", nil).want(http.StatusOK).decode(&got)
	if got.Unseen != len(got.Releases) {
		t.Errorf("unseen = %d of %d", got.Unseen, len(got.Releases))
	}
	c.do(http.MethodPost, "/api/news/seen", nil).want(http.StatusNoContent)
	c.do(http.MethodGet, "/api/news", nil).want(http.StatusOK).decode(&got)
	if got.Unseen != 0 {
		t.Errorf("unseen = %d after reading", got.Unseen)
	}
}
