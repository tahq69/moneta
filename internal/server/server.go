// Package server wires the HTTP routes: the Huma API under /api and the
// embedded React UI for every other path (with index.html as the SPA fallback).
package server

import (
	"encoding/json"
	"io/fs"
	"net"
	"net/http"
	"path"
	"strings"

	"moneta/internal/api"
	"moneta/internal/i18n"
	"moneta/web"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"
)

type Config struct {
	api.Deps
	// UI overrides the embedded web/dist files (tests). Nil means embedded.
	UI fs.FS
}

// New returns the app's root handler.
func New(cfg Config) http.Handler {
	apiMux := http.NewServeMux()
	api.Register(newAPI(apiMux, cfg.Version), cfg.Deps)
	apiMux.HandleFunc("/api/", notFound)

	ui := cfg.UI
	if ui == nil {
		ui = web.Dist()
	}
	mux := http.NewServeMux()
	mux.Handle("/api/", withLanguage(cfg.Sessions.Middleware(apiMux)))
	mux.Handle("/", spa(ui))
	return onlyDirectHosts(http.NewCrossOriginProtection().Handler(mux))
}

// OpenAPI returns the API description without starting a server.
func OpenAPI(version string) *huma.OpenAPI {
	a := newAPI(http.NewServeMux(), version)
	api.Register(a, api.Deps{Version: version})
	return a.OpenAPI()
}

func newAPI(mux *http.ServeMux, version string) huma.API {
	cfg := huma.DefaultConfig("Moneta API", version)
	cfg.OpenAPIPath = "/api/openapi"
	cfg.DocsPath = "/api/docs"
	cfg.SchemasPath = "/api/schemas"
	return humago.New(mux, cfg)
}

func notFound(w http.ResponseWriter, r *http.Request) {
	body, err := json.Marshal(huma.ErrorModel{
		Status: http.StatusNotFound,
		Title:  http.StatusText(http.StatusNotFound),
		Detail: i18n.T(i18n.Language(r.Context()), "error.not_found"),
	})
	if err != nil {
		panic(err) // a fixed struct always encodes
	}
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(http.StatusNotFound)
	_, _ = w.Write(body)
}

// withLanguage picks the language for error messages from Accept-Language, which the
// UI sets to the language the user chose.
func withLanguage(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lang := i18n.Match(r.Header.Get("Accept-Language"))
		next.ServeHTTP(w, r.WithContext(i18n.WithLanguage(r.Context(), lang)))
	})
}

// onlyDirectHosts refuses requests that reached the app through somebody's domain
// name (DNS rebinding). The app is only ever opened as localhost or by IP address.
func onlyDirectHosts(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if host != "localhost" && net.ParseIP(strings.Trim(host, "[]")) == nil {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// spa serves static files and falls back to index.html for client-side routes.
func spa(ui fs.FS) http.Handler {
	files := http.FileServerFS(ui)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name != "" {
			if st, err := fs.Stat(ui, name); err == nil && !st.IsDir() {
				if strings.HasPrefix(name, "assets/") {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				}
				files.ServeHTTP(w, r)
				return
			}
		}
		index, err := fs.ReadFile(ui, "index.html")
		if err != nil {
			http.Error(w, "The UI is not built. Run `task build` (or use `task dev`).", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(index)
	})
}
