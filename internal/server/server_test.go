package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func newTestServer() http.Handler {
	ui := fstest.MapFS{
		"index.html":    {Data: []byte("<html>moneta</html>")},
		"assets/app.js": {Data: []byte("console.log(1)")},
	}
	return New(Config{Version: "1.2.3", UI: ui})
}

func get(t *testing.T, h http.Handler, url string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, url, nil))
	return rec
}

func TestHealth(t *testing.T) {
	rec := get(t, newTestServer(), "/api/health")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var body struct{ Status, Version string }
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Status != "ok" || body.Version != "1.2.3" {
		t.Fatalf("body = %+v", body)
	}
}

func TestRouting(t *testing.T) {
	h := newTestServer()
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
			rec := get(t, h, tt.url)
			if rec.Code != tt.wantCode || !strings.Contains(rec.Body.String(), tt.wantBody) {
				t.Fatalf("got %d %q, want %d containing %q", rec.Code, rec.Body.String(), tt.wantCode, tt.wantBody)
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
