package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"strconv"
	"time"

	"moneta/internal/api"
	"moneta/internal/datadir"
	"moneta/internal/desktop"
	"moneta/internal/enablebanking"
	"moneta/internal/server"
	"moneta/internal/service"
	"moneta/internal/session"
	"moneta/internal/store"
	"moneta/internal/update"
)

const defaultPort = 47800

// app is the running server with its database.
type app struct {
	url      string
	language string       // the household's, "" before the first setup
	failed   <-chan error // gets an error if the server stops on its own; closed on stop
	store    *store.Store
	http     *http.Server
	// stopChecks ends the daily update check and the daily backup.
	stopChecks context.CancelFunc
	phone      *phone
	computer   *service.Computer
	dir        *datadir.Dir
}

// hooks connect the app to what runs around it: the tray or the terminal.
type hooks struct {
	onSetup    func(lang string) // the first-run setup was done in this language
	onLanguage func(lang string) // the household's language was changed in Settings
	quit       func()            // end the program
}

// startApp opens the database (migrating it if needed) and starts serving. An empty
// addr means the remembered port, or a free one if it is taken.
func startApp(ctx context.Context, dir *datadir.Dir, addr string, h hooks) (_ *app, err error) {
	secret, err := dir.Secret()
	if err != nil {
		return nil, err
	}
	st, err := store.Open(ctx, dir.Database(), dir.Backups())
	if err != nil {
		return nil, err
	}
	defer func() {
		if err != nil {
			err = errors.Join(err, st.Close())
		}
	}()
	auth, err := service.NewAuth(st, version, 0)
	if err != nil {
		return nil, err
	}
	checks, stopChecks := context.WithCancel(context.WithoutCancel(ctx)) // the daily jobs and the first backup
	defer func() {
		if err != nil {
			stopChecks()
		}
	}()
	var backups *service.Backups
	auth.OnSetup = func(lang string) {
		if h.onSetup != nil {
			h.onSetup(lang)
		}
		go backups.Auto(checks) // a new budget is safe from the first minute, not from the next hour
	}
	lang, err := auth.DefaultLanguage(ctx)
	if err != nil {
		return nil, err
	}
	ln, err := listen(ctx, dir, addr)
	if err != nil {
		return nil, err
	}
	updates := newUpdater(dir, h.quit)
	exe, err := os.Executable()
	if err != nil {
		return nil, fmt.Errorf("finding the program: %w", err)
	}
	host := desktop.Host{Exe: exe, DataDir: dir.Path()}
	phone := newPhone(ln.Addr().(*net.TCPAddr).Port)
	backups = service.NewBackups(st, dir, host)
	computer := service.NewComputer(st, dir, host, phone, version)
	computer.OnLanguage = h.onLanguage
	backups.OnRestore = h.onLanguage // the restored budget may be in another language
	transactions, debts, series, transfers, rules := service.NewTransactions(st), service.NewDebts(st), service.NewSeries(st), service.NewTransfers(st), service.NewRules(st)
	banks := service.NewBanks(st, desktop.Vault{Dir: dir.BankKeys()}, enablebanking.DefaultBase)
	srv := &http.Server{
		Handler: server.New(server.Config{Deps: api.Deps{
			Version: version, Auth: auth, Accounts: service.NewAccounts(st), Imports: service.NewImports(st), Categories: service.NewCategories(st), Transactions: transactions, Rules: rules, Transfers: transfers, Debts: debts, Series: series, Tags: service.NewTags(st), Dashboard: service.NewDashboard(st, transactions, debts, series, transfers, rules, backups), Backups: backups, Computer: computer, Banks: banks, Sessions: session.New(st.Queries, secret), Updates: updates,
		}}),
		ReadHeaderTimeout: 10 * time.Second,
		ErrorLog:          slog.NewLogLogger(slog.Default().Handler(), slog.LevelError),
	}
	phone.srv = srv
	if dir.Settings().Phone {
		// It was on when the app was closed; a missing network is not a reason to refuse to start.
		if err := phone.Set(true); err != nil {
			slog.Warn("phone access could not be restored", "err", err)
		}
	}
	failed := make(chan error, 1)
	go func() {
		defer close(failed)
		if err := srv.Serve(ln); !errors.Is(err, http.ErrServerClosed) {
			failed <- fmt.Errorf("serving: %w", err)
		}
	}()
	url := "http://" + ln.Addr().String()
	slog.Info("moneta started", "version", version, "url", url)
	go updates.CheckDaily(checks)
	go banks.Run(checks)
	go backups.RunDaily(checks)
	return &app{url: url, language: lang, failed: failed, store: st, http: srv, stopChecks: stopChecks, phone: phone, computer: computer, dir: dir}, nil
}

// setPhone is what the tray's "Phone access" does: the same as the switch in Settings.
func (a *app) setPhone(on bool) error {
	if err := a.phone.Set(on); err != nil {
		return err
	}
	return a.dir.UpdateSettings(func(s *datadir.Settings) { s.Phone = on })
}

func newUpdater(dir *datadir.Dir, quit func()) *update.Updater {
	return &update.Updater{
		Version: version,
		Source:  update.GitHub{Repository: repository, API: updateServer, Downloads: updateServer},
		Load:    func() update.State { return dir.Settings().Update },
		Save: func(s update.State) error {
			return dir.UpdateSettings(func(all *datadir.Settings) { all.Update = s })
		},
		Install: desktop.StartInstaller,
		Quit:    quit,
	}
}

func (a *app) stop() error {
	a.stopChecks()
	_ = a.phone.Set(false) // closes the sockets on the home network; the choice stays in settings.json
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	err := a.http.Shutdown(ctx)
	if errors.Is(err, context.DeadlineExceeded) {
		err = a.http.Close() // a browser kept a request open; do not wait for it
	}
	slog.Info("moneta stopped")
	return errors.Join(err, a.store.Close())
}

// listen opens addr, or picks the port: the remembered one, else a free one, which is
// then remembered so the address stays the same.
func listen(ctx context.Context, dir *datadir.Dir, addr string) (net.Listener, error) {
	var lc net.ListenConfig
	if addr != "" {
		ln, err := lc.Listen(ctx, "tcp", addr)
		if err != nil {
			return nil, fmt.Errorf("listening on %s: %w", addr, err)
		}
		return ln, nil
	}
	ln, err := lc.Listen(ctx, "tcp", localAddr(dir.Settings().Port))
	if err != nil {
		slog.Warn("the usual port is taken, choosing another one", "err", err)
		if ln, err = lc.Listen(ctx, "tcp", "127.0.0.1:0"); err != nil {
			return nil, fmt.Errorf("finding a free port: %w", err)
		}
	}
	port := ln.Addr().(*net.TCPAddr).Port
	if err := dir.UpdateSettings(func(s *datadir.Settings) { s.Port = port }); err != nil {
		return nil, errors.Join(err, ln.Close())
	}
	return ln, nil
}

func localAddr(port int) string {
	if port == 0 {
		port = defaultPort
	}
	return net.JoinHostPort("127.0.0.1", strconv.Itoa(port))
}

func localURL(port int) string { return "http://" + localAddr(port) }
