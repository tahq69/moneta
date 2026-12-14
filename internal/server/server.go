// Package server wires the HTTP routes: the Huma API under /api and the
// embedded React UI for every other path (with index.html as the SPA fallback).
package server

import (
	"io/fs"
	"net/http"
	"path"
	"strings"

	"moneta/internal/api"
	"moneta/web"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"
)

type Config struct {
	Version string
	// UI overrides the embedded web/dist files (tests). Nil means embedded.
	UI fs.FS
}

// New returns the app's root handler.
func New(cfg Config) http.Handler {
	mux := http.NewServeMux()
	a := newAPI(mux, cfg.Version)
	api.Register(a, api.Deps{Version: cfg.Version})

	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/problem+json")
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"title":"Not Found","status":404}`))
	})
	ui := cfg.UI
	if ui == nil {
		ui = web.Dist()
	}
	mux.Handle("/", spa(ui))
	return mux
}

// OpenAPI returns the API description without starting a server.
func OpenAPI(version string) *huma.OpenAPI {
	mux := http.NewServeMux()
	a := newAPI(mux, version)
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
