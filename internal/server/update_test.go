package server

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"testing"

	"moneta/internal/i18n"
	"moneta/internal/update"
)

type updateBody struct {
	Enabled   bool
	CheckedAt string
	Available *struct {
		Version string
		Notes   []string
	}
}

func TestUpdateStatus(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	get := func() updateBody {
		var body updateBody
		c.do(http.MethodGet, "/api/update", nil).want(http.StatusOK).decode(&body)
		return body
	}
	if b := get(); b.Enabled || b.Available != nil || b.CheckedAt != "" {
		t.Fatalf("developer build: %+v", b)
	}

	app.updates.Source.Repository = "test/moneta"
	latest := &update.Release{Version: "1.3.0", Notes: map[string][]string{"en": {"Faster"}, "lv": {"Ātrāk"}}}
	if err := app.updates.Save(update.State{Latest: latest}); err != nil {
		t.Fatal(err)
	}
	for lang, want := range map[string]string{"en": "Faster", "lv": "Ātrāk", "ru": "Faster"} { // no Russian: English
		c.header.Set("Accept-Language", lang)
		b := get()
		if !b.Enabled || b.Available == nil || b.Available.Version != "1.3.0" || !reflect.DeepEqual(b.Available.Notes, []string{want}) {
			t.Errorf("%s: %+v", lang, b)
		}
	}
}

func TestUpdateProblemsAreExplained(t *testing.T) {
	app := newTestApp(t)
	c := app.setUp()
	t.Setenv("TMP", t.TempDir()) // the download folder
	offline := httptest.NewServer(http.NotFoundHandler())
	offline.Close()
	app.updates.Source = update.GitHub{Repository: "test/moneta", API: offline.URL, Downloads: offline.URL}

	expect := func(path string, status int, key string) {
		t.Helper()
		if got := c.do(http.MethodPost, path, nil).want(status).detail(); got != i18n.T("en", key) {
			t.Errorf("%s: %q", path, got)
		}
	}
	expect("/api/update/check", http.StatusServiceUnavailable, "error.update_check_failed")
	expect("/api/update/install", http.StatusConflict, "error.no_update")
	if err := app.updates.Save(update.State{Latest: &update.Release{Version: "9.0.0"}}); err != nil {
		t.Fatal(err)
	}
	expect("/api/update/install", http.StatusServiceUnavailable, "error.update_failed")
}
