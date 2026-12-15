package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHealth(t *testing.T) {
	app := newTestApp(t)
	var body struct{ Status, Version string }
	app.client().do(http.MethodGet, "/api/health", nil).want(http.StatusOK).decode(&body)
	if body.Status != "ok" || body.Version != testVersion {
		t.Fatalf("body = %+v", body)
	}
}

func TestRouting(t *testing.T) {
	c := newTestApp(t).client()
	tests := []struct {
		url      string
		wantCode int
		wantBody string
	}{
		{"/", 200, "moneta"},
		{"/debts/42", 200, "moneta"}, // client-side route → index.html
		{"/assets/app.js", 200, "console.log"},
		{"/api/nope", 404, "Not Found"}, // unknown API path never falls back to the UI
	}
	for _, tt := range tests {
		t.Run(tt.url, func(t *testing.T) {
			res := c.do(http.MethodGet, tt.url, nil)
			if res.Code != tt.wantCode || !strings.Contains(res.Body.String(), tt.wantBody) {
				t.Fatalf("got %d %q, want %d containing %q", res.Code, res.Body.String(), tt.wantCode, tt.wantBody)
			}
		})
	}
}

func TestOpenAPIHasHealth(t *testing.T) {
	doc := OpenAPI("dev")
	if _, ok := doc.Paths["/api/health"]; !ok {
		t.Fatal("OpenAPI document has no /api/health")
	}
}

func TestOnlyDirectHostsAreServed(t *testing.T) {
	app := newTestApp(t)
	tests := map[string]int{
		"127.0.0.1:47800":    200,
		"localhost:5173":     200,
		"192.168.1.20:47800": 200,
		"[::1]:47800":        200,
		"evil.example:47800": 403, // DNS rebinding
	}
	for host, want := range tests {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/health", nil)
		req.Host = host
		rec := httptest.NewRecorder()
		app.handler.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("Host %s: status %d, want %d", host, rec.Code, want)
		}
	}
}

func TestOtherSitesCannotChangeAnything(t *testing.T) {
	app := newTestApp(t)
	c := app.client()
	c.header.Set("Sec-Fetch-Site", "cross-site")
	c.do(http.MethodPost, "/api/setup", validSetup()).want(http.StatusForbidden)
	if n, err := app.store.CountHouseholds(t.Context()); err != nil || n != 0 {
		t.Fatalf("households = %d (err %v), want 0", n, err)
	}
}
