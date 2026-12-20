package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"moneta/internal/backup"
	"moneta/internal/datadir"
	"moneta/internal/store"
)

// Place is a folder where backups can go, and what kind of place it is.
type Place struct {
	Kind string // documents, onedrive, drive
	Path string
}

// Host is what the computer gives the app beyond the browser (spec §9.3): its folders,
// "start with Windows", the folder window and what stands in the way of phones. The Windows
// code is internal/desktop; tests bring their own.
type Host interface {
	// Places lists the folders that are offered for backups.
	Places() []Place
	// KindOf says what kind of place a folder is: app, documents, onedrive, drive or other.
	KindOf(path string) string
	OpenFolder(path string) error
	// PickFolder shows the folder window; "" means people closed it.
	PickFolder(ctx context.Context) (string, error)
	Autostart() (bool, error)
	SetAutostart(on bool) error
	// NetworkProblem says why phones would not get through to these addresses: "public",
	// "blocked", or "" when nothing is known to be in the way.
	NetworkProblem(ctx context.Context, addrs []string) string
}

// BackupFolder is where backups are kept.
type BackupFolder struct {
	Kind string
	Path string
	// Missing means the chosen folder cannot be reached (a stick that is not in, a cloud that
	// is off); until it is back, new backups go to the folder of Moneta.
	Missing bool
}

// BackupFile is one backup.
type BackupFile struct {
	Name   string
	At     time.Time
	Reason backup.Reason
	Bytes  int64
}

// Overview is what Settings → Backups shows.
type Overview struct {
	Today   string // the local day, "2026-12-20"
	Backups []BackupFile
	Folder  BackupFolder
	Folders []BackupFolder // where they could be kept
	Now     store.Contents
}

const (
	autoEvery   = 24 * time.Hour
	checkEvery  = time.Hour
	lateAfter   = 3 // days without a backup that is worth a note
	backupGrace = time.Minute
)

// Backups makes, lists, restores and rotates the snapshots of the database (spec §6.11, §9.4).
// One install holds one household, so backups belong to the install and not to a household.
type Backups struct {
	// OnRestore, if set, is told the household's language after a restore (the tray follows it).
	OnRestore func(language string)

	store *store.Store
	dir   *datadir.Dir
	host  Host
	now   func() time.Time
	mu    sync.Mutex // one backup, restore or rotation at a time
}

func NewBackups(s *store.Store, dir *datadir.Dir, host Host) *Backups {
	return &Backups{store: s, dir: dir, host: host, now: time.Now}
}

// folder returns where backups go now, and the folder of Moneta when the chosen one is not there.
func (b *Backups) folder() (use string, shown BackupFolder) {
	own := b.dir.Backups()
	chosen := b.dir.Settings().BackupDir
	if chosen == "" {
		return own, BackupFolder{Kind: "app", Path: own}
	}
	shown = BackupFolder{Kind: b.host.KindOf(chosen), Path: chosen}
	if st, err := os.Stat(chosen); err != nil || !st.IsDir() {
		shown.Missing = true
		return own, shown
	}
	return chosen, shown
}

// Overview lists what Settings → Backups shows.
func (b *Backups) Overview(ctx context.Context) (Overview, error) {
	use, shown := b.folder()
	list, err := backup.List(use)
	if err != nil {
		return Overview{}, fmt.Errorf("listing backups: %w", err)
	}
	now, err := b.store.Contents(ctx)
	if err != nil {
		return Overview{}, err
	}
	out := Overview{Today: b.now().Format(time.DateOnly), Folder: shown, Now: now}
	for _, i := range list {
		out.Backups = append(out.Backups, BackupFile{Name: i.Name, At: i.At, Reason: i.Reason, Bytes: i.Bytes})
	}
	out.Folders = b.offered(shown)
	return out, nil
}

// offered lists the places for backups: the folder of Moneta, the folders the computer offers and
// the one in use.
func (b *Backups) offered(current BackupFolder) []BackupFolder {
	own := b.dir.Backups()
	out := []BackupFolder{{Kind: "app", Path: own}}
	for _, p := range b.host.Places() {
		out = append(out, BackupFolder{Kind: p.Kind, Path: p.Path})
	}
	for _, f := range out {
		if samePath(f.Path, current.Path) {
			return out
		}
	}
	return append(out, BackupFolder{Kind: current.Kind, Path: current.Path})
}

// Trouble says what is wrong with the backups: "folder" when the chosen one is not there,
// "late" when there is none for more than three days, "" when all is well.
func (b *Backups) Trouble() (string, error) {
	use, shown := b.folder()
	if shown.Missing {
		return "folder", nil
	}
	list, err := backup.List(use)
	if err != nil {
		return "", fmt.Errorf("listing backups: %w", err)
	}
	if len(list) == 0 || b.now().Sub(list[0].At) > lateAfter*24*time.Hour {
		return "late", nil
	}
	return "", nil
}

// Create makes a backup now.
func (b *Backups) Create(ctx context.Context) error {
	return b.snapshot(ctx, backup.ReasonManual)
}

func (b *Backups) snapshot(ctx context.Context, reason backup.Reason) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.snapshotLocked(ctx, reason)
}

func (b *Backups) snapshotLocked(ctx context.Context, reason backup.Reason) error {
	use, _ := b.folder()
	if _, err := b.store.Snapshot(ctx, use, reason); err != nil {
		slog.ErrorContext(ctx, "making a backup failed", "err", err)
		return ErrBackupFailed
	}
	return nil
}

// Look says what a backup holds, without restoring it. source is read like a restore reads it.
func (b *Backups) Look(ctx context.Context, source []byte) (store.Contents, error) {
	c, err := b.store.Inspect(ctx, bytes.NewReader(source))
	return c, restoreError(ctx, err)
}

// Restore puts a backup in place of the budget. A copy of what is there is made first; after it
// everybody has to log in again.
func (b *Backups) Restore(ctx context.Context, source []byte) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	// The file is checked before anything is touched: a file that is no backup leaves things as they are.
	if _, err := b.store.Inspect(ctx, bytes.NewReader(source)); err != nil {
		return restoreError(ctx, err)
	}
	if err := b.snapshotLocked(ctx, backup.ReasonPreRestore); err != nil {
		return err
	}
	if err := b.store.ReplaceWith(ctx, bytes.NewReader(source)); err != nil {
		return restoreError(ctx, err)
	}
	if err := b.store.DeleteAllSessions(ctx); err != nil {
		return fmt.Errorf("ending the logins: %w", err)
	}
	if b.OnRestore != nil {
		if language, err := b.store.GetInstallLanguage(ctx); err == nil {
			b.OnRestore(language)
		}
	}
	return nil
}

// Open opens a backup of the folder in use for reading.
func (b *Backups) Open(name string) (*os.File, error) {
	if _, ok := backup.ParseName(name); !ok {
		return nil, ErrNotFound
	}
	use, _ := b.folder()
	f, err := os.Open(filepath.Join(use, name))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("opening a backup: %w", err)
	}
	return f, nil
}

// Delete removes a backup.
func (b *Backups) Delete(name string) error {
	if _, ok := backup.ParseName(name); !ok {
		return ErrNotFound
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	use, _ := b.folder()
	err := os.Remove(filepath.Join(use, name))
	if errors.Is(err, fs.ErrNotExist) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("deleting a backup: %w", err)
	}
	return nil
}

// SetFolder keeps the backups in path from now on. The ones that exist are copied there.
func (b *Backups) SetFolder(ctx context.Context, path string) error {
	if !filepath.IsAbs(path) {
		return ErrBackupFolder
	}
	path = filepath.Clean(path)
	b.mu.Lock()
	defer b.mu.Unlock()
	if err := os.MkdirAll(path, 0o700); err != nil {
		slog.WarnContext(ctx, "the backup folder cannot be used", "err", err)
		return ErrBackupFolder
	}
	from, _ := b.folder()
	if !samePath(from, path) {
		if err := copyBackups(from, path); err != nil {
			slog.ErrorContext(ctx, "copying the backups failed", "err", err)
			return ErrBackupFolder
		}
	}
	chosen := path
	if samePath(path, b.dir.Backups()) {
		chosen = "" // back to the folder of Moneta
	}
	if err := b.dir.UpdateSettings(func(s *datadir.Settings) { s.BackupDir = chosen }); err != nil {
		return fmt.Errorf("remembering the backup folder: %w", err)
	}
	return nil
}

// PickFolder shows the folder window of the computer. A folder that was chosen is offered with its
// kind; nil means people closed the window.
func (b *Backups) PickFolder(ctx context.Context) (*BackupFolder, error) {
	path, err := b.host.PickFolder(ctx)
	if err != nil {
		slog.ErrorContext(ctx, "the folder window failed", "err", err)
		return nil, ErrComputerFailed
	}
	if path == "" {
		return nil, nil
	}
	return &BackupFolder{Kind: b.host.KindOf(path), Path: path}, nil
}

// OpenFolder shows the backup folder (what is "backups") or the data folder in the file explorer.
func (b *Backups) OpenFolder(which string) error {
	path := b.dir.Path()
	if which == "backups" {
		path, _ = b.folder()
	}
	if err := b.host.OpenFolder(path); err != nil {
		slog.Error("opening a folder failed", "err", err)
		return ErrComputerFailed
	}
	return nil
}

// RunDaily makes the automatic backup (the first one when the app starts, if the last one is a
// day old) and rotates, until ctx ends. It looks again every hour because the computer is often
// asleep at the time a daily job would run.
func (b *Backups) RunDaily(ctx context.Context) {
	for {
		b.Auto(ctx)
		select {
		case <-ctx.Done():
			return
		case <-time.After(checkEvery):
		}
	}
}

// Auto makes the automatic backup if the newest one is a day old, then removes what rotation
// expires. Failures are logged: nobody is waiting for the answer, and the page says when backups
// are late.
func (b *Backups) Auto(ctx context.Context) {
	if err := b.auto(ctx); err != nil {
		slog.ErrorContext(ctx, "the automatic backup failed", "err", err)
	}
}

func (b *Backups) auto(ctx context.Context) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	// Before the first setup there is nothing to keep, and a restore would refuse such a file.
	if n, err := b.store.CountHouseholds(ctx); err != nil || n == 0 {
		return err
	}
	use, _ := b.folder()
	list, err := backup.List(use)
	if err != nil {
		return err
	}
	now := b.now()
	if !hasRecentAuto(list, now) {
		if err := b.snapshotLocked(ctx, backup.ReasonAuto); err != nil {
			return err
		}
		if list, err = backup.List(use); err != nil {
			return err
		}
	}
	for _, old := range backup.Expired(list, now) {
		if err := os.Remove(filepath.Join(use, old.Name)); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("removing an old backup: %w", err)
		}
	}
	return nil
}

func hasRecentAuto(list []backup.Info, now time.Time) bool {
	for _, i := range list {
		if i.Reason == backup.ReasonAuto && now.Sub(i.At) < autoEvery-backupGrace {
			return true
		}
	}
	return false
}

func copyBackups(from, to string) error {
	list, err := backup.List(from)
	if errors.Is(err, fs.ErrNotExist) {
		return nil // nothing to copy
	}
	if err != nil {
		return err
	}
	for _, i := range list {
		if err := backup.Copy(filepath.Join(from, i.Name), filepath.Join(to, i.Name)); err != nil {
			return err
		}
	}
	return nil
}

func samePath(a, b string) bool {
	return a != "" && b != "" && strings.EqualFold(filepath.Clean(a), filepath.Clean(b)) // Windows paths ignore case
}

// restoreError turns what the store says about a file into what people are told.
func restoreError(ctx context.Context, err error) error {
	switch {
	case err == nil:
		return nil
	case errors.Is(err, store.ErrNotMoneta):
		slog.WarnContext(ctx, "the file to restore is not a backup", "err", err)
		return ErrNotABackup
	case errors.Is(err, store.ErrNewerSchema):
		return ErrBackupTooNew
	}
	return fmt.Errorf("restoring a backup: %w", err)
}
