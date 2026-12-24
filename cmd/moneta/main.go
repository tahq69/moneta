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
	"os"
	"os/signal"
	"time"

	"moneta/internal/datadir"
	"moneta/internal/desktop"
	"moneta/internal/i18n"
	"moneta/internal/logging"
	"moneta/internal/server"
	"moneta/internal/store"
)

// Set at build time with -ldflags "-X main.version=1.2.3 …" (see Taskfile.yml).
var (
	version = "dev"
	// repository is the GitHub "owner/name" to look for updates in; empty means no updates.
	repository = ""
	// updateServer replaces GitHub in the builds of the installer smoke test.
	updateServer = ""
)

// quitTimeout is how long --quit waits; the app itself needs at most a few seconds.
const quitTimeout = 30 * time.Second

type options struct {
	dev        bool
	background bool
	quit       bool
	addr       string
	dataDir    string
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "openapi" {
		exitOn(writeOpenAPI(os.Args[2:]))
		return
	}
	var opt options
	flag.BoolVar(&opt.dev, "dev", false, "developer mode: logs to the console, API on :8080 for Vite, no tray icon")
	flag.StringVar(&opt.addr, "addr", "", "listen on exactly this address (default: 127.0.0.1:47800 or a free port; 127.0.0.1:8080 with --dev)")
	flag.StringVar(&opt.dataDir, "data-dir", "", "data folder (default %LOCALAPPDATA%\\Moneta)")
	flag.BoolVar(&opt.background, "background", false, "start without opening the browser (start with Windows, after an update)")
	flag.BoolVar(&opt.quit, "quit", false, "ask the running copy to quit and wait for it (used by the installer)")
	flag.Parse()

	switch {
	case opt.quit:
		exitOn(quitRunning(opt))
		return
	case opt.dev:
		exitOn(runDev(opt))
		return
	}
	if err := runDesktop(opt); err != nil {
		slog.Error("moneta stopped", "err", err)
		// There is no console: a message box is the only way to tell the user.
		lang := desktop.Language()
		if boxErr := desktop.ShowError(i18n.T(lang, "start.failed_title"), startErrorText(lang, err)); boxErr != nil {
			slog.Error("showing the error failed", "err", boxErr)
		}
		os.Exit(1)
	}
}

func exitOn(err error) {
	if err != nil {
		slog.Error("moneta stopped", "err", err)
		os.Exit(1)
	}
}

func quitRunning(opt options) error {
	dir, err := datadir.Resolve(opt.dataDir)
	if err != nil {
		return err
	}
	return desktop.QuitRunning(dir, quitTimeout)
}

// runDev serves until Ctrl+C, with logs in the console.
func runDev(opt options) error {
	logging.ToConsole(os.Stderr)
	dir, err := datadir.Open(opt.dataDir)
	if err != nil {
		return err
	}
	if opt.addr == "" {
		opt.addr = "127.0.0.1:8080"
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	a, err := startApp(ctx, dir, opt.addr, hooks{quit: stop})
	if err != nil {
		return err
	}
	select {
	case err = <-a.failed:
	case <-ctx.Done():
	}
	return errors.Join(err, a.stop())
}

// runDesktop is the installed app: one copy, a tray icon, logs in a file.
func runDesktop(opt options) (err error) {
	dir, err := datadir.Open(opt.dataDir)
	if err != nil {
		return err
	}
	first, err := desktop.Lock(dir.Path())
	if err != nil {
		return err
	}
	if !first { // already running: just show it
		if opt.background {
			return nil
		}
		return desktop.Open(localURL(dir.Settings().Port))
	}
	quitRequests, err := desktop.QuitRequests(dir.Path())
	if err != nil {
		return err
	}
	logFile := logging.ToFile(dir.LogFile())
	defer func() { err = errors.Join(err, logFile.Close()) }()
	if err := logging.Crashes(dir.CrashFile()); err != nil {
		slog.Warn("crashes will not be recorded", "err", err)
	}

	languages := make(chan string, 1)
	tellLanguage := func(lang string) {
		select {
		case <-languages: // an older one nobody read yet
		default:
		}
		languages <- lang
	}
	start := func() (*app, error) {
		return startApp(context.Background(), dir, opt.addr, hooks{
			onSetup:    tellLanguage,
			onLanguage: tellLanguage,
			quit:       desktop.StopTray,
		})
	}
	a, err := start()
	if errors.Is(err, store.ErrDamaged) {
		slog.Error("the database cannot be opened", "err", err)
		restored, found, offerErr := offerBackup(context.Background(), dir, desktop.Language(), desktop.Ask)
		switch {
		case offerErr != nil:
			return errors.Join(err, offerErr)
		case restored:
			a, err = start()
		case found:
			return nil // the person said no: nothing was changed
		}
	}
	if err != nil {
		return err
	}
	lang := a.language
	if lang == "" {
		lang = desktop.Language()
	}
	tray := desktop.Tray{
		Language: lang, Languages: languages, URL: a.url, DataDir: dir.Path(),
		PhoneOn: dir.Settings().Phone, PhoneChanges: a.phone.changes, SetPhone: a.setPhone,
	}
	serveErr := make(chan error, 1)
	tray.Run(func() {
		go func() {
			defer close(serveErr)
			select {
			case err, ok := <-a.failed: // closed without an error when the app stops
				if !ok {
					return
				}
				serveErr <- err
			case <-quitRequests:
			}
			desktop.StopTray()
		}()
		if opt.background {
			return
		}
		if err := desktop.Open(a.url); err != nil {
			slog.Error("opening the browser failed", "err", err)
		}
	})
	stopErr := a.stop()
	return errors.Join(<-serveErr, stopErr)
}

// startErrorText explains a failed start in plain words and says what to do next.
func startErrorText(lang string, err error) string {
	var migration *store.MigrationError
	// The text goes into public reports.
	cause := logging.HideHome(err.Error())
	switch {
	case errors.Is(err, store.ErrNewerSchema):
		return i18n.T(lang, "start.newer_database")
	case errors.Is(err, store.ErrDamaged):
		return i18n.T(lang, "start.damaged_no_backup")
	case errors.As(err, &migration) && migration.RestoreErr != nil:
		return i18n.T(lang, "start.restore_failed", migration.Backup, cause)
	case errors.As(err, &migration):
		return i18n.T(lang, "start.migration_failed", cause)
	default:
		return i18n.T(lang, "start.other", cause)
	}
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
