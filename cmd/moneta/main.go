// Command moneta is the Moneta household budget app: one Windows program that
// serves the API and the embedded React UI on 127.0.0.1.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"time"

	"moneta/internal/server"
)

// version is set at build time: -ldflags "-X main.version=1.2.3".
var version = "dev"

func main() {
	if err := run(os.Args[1:]); err != nil {
		slog.Error("moneta stopped", "err", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) > 0 && args[0] == "openapi" {
		return writeOpenAPI(args[1:])
	}

	fs := flag.NewFlagSet("moneta", flag.ContinueOnError)
	dev := fs.Bool("dev", false, "developer mode: logs to the console, API on :8080 for Vite")
	addr := fs.String("addr", "", "listen address (default 127.0.0.1:47800, or 127.0.0.1:8080 with --dev)")
	// The data folder (§9.4) is wired up in M0; the flag exists so `task dev` is stable.
	_ = fs.String("data-dir", "", "data folder (default %LOCALAPPDATA%\\Moneta)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *addr == "" {
		*addr = "127.0.0.1:47800"
		if *dev {
			*addr = "127.0.0.1:8080"
		}
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()

	srv := &http.Server{
		Addr:              *addr,
		Handler:           server.New(server.Config{Version: version}),
		ReadHeaderTimeout: 10 * time.Second,
	}
	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()
	slog.Info("moneta started", "version", version, "addr", "http://"+*addr)

	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// writeOpenAPI writes the API's OpenAPI document, used to generate the web
// client's TypeScript types (`task gen`).
func writeOpenAPI(args []string) error {
	if len(args) != 1 {
		return fmt.Errorf("usage: moneta openapi <output.json>")
	}
	doc, err := json.MarshalIndent(server.OpenAPI(version), "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(args[0], append(doc, '\n'), 0o644)
}
