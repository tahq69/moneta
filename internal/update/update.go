// Package update finds new versions on GitHub Releases and installs them (spec §9.4).
package update

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"golang.org/x/mod/semver"
)

const (
	checkEvery = 24 * time.Hour
	lookEvery  = time.Hour // how often to see whether a check is due, or to retry a failed one
)

var (
	// ErrChecksum means the downloaded installer is not the released one.
	ErrChecksum = errors.New("the installer does not match its checksum")
	// ErrNothingNew means there is no newer version to install.
	ErrNothingNew = errors.New("no newer version is known")
	// ErrBusy means an update is already being installed.
	ErrBusy = errors.New("an update is already running")
)

// Release is a published version.
type Release struct {
	Version string `json:"version"`
	// Notes are short plain sentences by language, as in internal/whatsnew.
	Notes map[string][]string `json:"notes,omitempty"`
}

func (r *Release) installer() string { return "Moneta-Setup-" + r.Version + ".exe" }

// State is what the app remembers between starts.
type State struct {
	// CheckedAt is the last successful check.
	CheckedAt time.Time `json:"checkedAt,omitzero"`
	Latest    *Release  `json:"latest,omitempty"`
}

// Updater checks for and installs updates. Set the fields before the first use.
type Updater struct {
	// Version is the running version, e.g. "1.2.3".
	Version string
	Source  GitHub
	Load    func() State
	Save    func(State) error
	// Install starts the downloaded installer; Quit then ends the app, because its
	// files cannot be replaced while it runs.
	Install func(installer string) error
	Quit    func()

	installing sync.Mutex
}

// Enabled is false for developer builds: they have no release to compare with.
func (u *Updater) Enabled() bool {
	return u.Source.Repository != "" && semver.IsValid("v"+u.Version)
}

// Available returns the newer version found by the last check, or nil.
func (u *Updater) Available() *Release {
	if !u.Enabled() {
		return nil
	}
	latest := u.Load().Latest
	if latest == nil || semver.Compare("v"+latest.Version, "v"+u.Version) <= 0 {
		return nil
	}
	return latest
}

// Check asks GitHub now.
func (u *Updater) Check(ctx context.Context) error {
	if !u.Enabled() {
		return nil
	}
	latest, err := u.Source.latest(ctx)
	if err != nil {
		return err
	}
	if err := u.Save(State{CheckedAt: time.Now().UTC().Truncate(time.Second), Latest: latest}); err != nil {
		return fmt.Errorf("remembering the update check: %w", err)
	}
	return nil
}

// CheckDaily checks once a day until ctx ends.
func (u *Updater) CheckDaily(ctx context.Context) {
	if !u.Enabled() {
		return
	}
	ticker := time.NewTicker(lookEvery)
	defer ticker.Stop()
	for {
		if due(u.Load().CheckedAt, time.Now()) {
			if err := u.Check(ctx); err != nil && ctx.Err() == nil {
				slog.Warn("the update check failed, trying again later", "err", err)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// due also covers a clock that was wrong and put the last check into the future.
func due(checked, now time.Time) bool {
	return now.Sub(checked) >= checkEvery || checked.After(now)
}

// InstallLatest downloads the newer version, verifies it, starts its installer and asks
// the app to quit.
func (u *Updater) InstallLatest(ctx context.Context) error {
	if !u.installing.TryLock() {
		return ErrBusy
	}
	defer u.installing.Unlock()
	release := u.Available()
	if release == nil {
		return ErrNothingNew
	}
	// Always the same folder, so old installers do not pile up.
	dir := filepath.Join(os.TempDir(), "Moneta-update")
	if err := os.RemoveAll(dir); err != nil {
		return fmt.Errorf("cleaning the update folder: %w", err)
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("creating the update folder: %w", err)
	}
	file, err := u.Source.download(ctx, release, dir)
	if err != nil {
		return err
	}
	slog.Info("installing an update", "from", u.Version, "to", release.Version)
	if err := u.Install(file); err != nil {
		return fmt.Errorf("starting the installer: %w", err)
	}
	u.Quit()
	return nil
}
