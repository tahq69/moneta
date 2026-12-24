// Package datadir manages the app's data folder (spec §9.4): the database, the
// backups, the logs, the session secret and settings.json.
package datadir

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"sync"

	"moneta/internal/update"
)

const secretSize = 32

// Dir is an opened data folder.
type Dir struct {
	path string

	mu       sync.Mutex // guards settings and settings.json
	settings Settings
}

// Settings is the content of settings.json: choices that belong to this PC, not
// to the household (those live in the database).
type Settings struct {
	// Port is the last port the server used. 0 means the default.
	Port int `json:"port,omitempty"`
	// Update is the last update check.
	Update update.State `json:"update,omitzero"`
	// BackupDir is the folder the person chose for backups. Empty means the one in the data folder.
	BackupDir string `json:"backupDir,omitempty"`
	// Phone is on when the app also listens on the home network (spec §9.3). A choice of the
	// person at this PC: off until they switch it on.
	Phone bool `json:"phone,omitempty"`
}

// DefaultPath returns %LOCALAPPDATA%\Moneta. It is deliberately not in Roaming or
// Documents: a live SQLite database must not be synced while it is open.
func DefaultPath() (string, error) {
	base, err := os.UserCacheDir() // %LocalAppData% on Windows
	if err != nil {
		return "", fmt.Errorf("finding the local app data folder: %w", err)
	}
	return filepath.Join(base, "Moneta"), nil
}

// Resolve returns the full path of a data folder without touching the disk. An empty
// path means the default location.
func Resolve(path string) (string, error) {
	if path == "" {
		return DefaultPath()
	}
	path, err := filepath.Abs(path)
	if err != nil {
		return "", fmt.Errorf("resolving the data folder: %w", err)
	}
	return path, nil
}

// Open creates the folder if needed and reads settings.json. An empty path means
// the default location.
func Open(path string) (*Dir, error) {
	path, err := Resolve(path)
	if err != nil {
		return nil, err
	}
	d := &Dir{path: path}
	for _, p := range []string{path, d.Backups(), d.Logs()} {
		if err := os.MkdirAll(p, 0o700); err != nil {
			return nil, fmt.Errorf("creating the data folder: %w", err)
		}
	}
	if err := d.loadSettings(); err != nil {
		return nil, err
	}
	return d, nil
}

func (d *Dir) Path() string     { return d.path }
func (d *Dir) Database() string { return filepath.Join(d.path, "moneta.db") }
func (d *Dir) Backups() string  { return filepath.Join(d.path, "backups") }

// BankKeys holds the encrypted key files of bank connections.
func (d *Dir) BankKeys() string { return filepath.Join(d.path, "bank-keys") }
func (d *Dir) Logs() string     { return filepath.Join(d.path, "logs") }
func (d *Dir) LogFile() string  { return filepath.Join(d.Logs(), "moneta.log") }

// CrashFile holds why the app crashed, if it ever did.
func (d *Dir) CrashFile() string { return filepath.Join(d.Logs(), "crash.log") }

func (d *Dir) settingsFile() string { return filepath.Join(d.path, "settings.json") }

// Settings returns the current settings.
func (d *Dir) Settings() Settings {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.settings
}

// UpdateSettings changes the settings and saves them.
func (d *Dir) UpdateSettings(change func(*Settings)) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	next := d.settings
	change(&next)
	if reflect.DeepEqual(next, d.settings) {
		return nil
	}
	data, err := json.MarshalIndent(next, "", "  ")
	if err != nil {
		return fmt.Errorf("encoding settings.json: %w", err)
	}
	if err := writeFileAtomic(d.settingsFile(), append(data, '\n')); err != nil {
		return fmt.Errorf("saving settings.json: %w", err)
	}
	d.settings = next
	return nil
}

func (d *Dir) loadSettings() error {
	data, err := os.ReadFile(d.settingsFile())
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("reading settings.json: %w", err)
	}
	if err := json.Unmarshal(data, &d.settings); err != nil {
		// Nothing in this file is worth refusing to start for: keep the broken
		// file aside and continue with the defaults.
		d.settings = Settings{}
		if err := os.Rename(d.settingsFile(), d.settingsFile()+".broken"); err != nil {
			return fmt.Errorf("setting the damaged settings.json aside: %w", err)
		}
	}
	return nil
}

// Secret returns the session secret, created on first use. If the file is lost or
// damaged a new one is made: everyone has to log in again, nothing else changes.
func (d *Dir) Secret() ([]byte, error) {
	file := filepath.Join(d.path, "secret.key")
	secret, err := os.ReadFile(file)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("reading secret.key: %w", err)
	}
	if len(secret) == secretSize {
		return secret, nil
	}
	secret = make([]byte, secretSize)
	if _, err := rand.Read(secret); err != nil {
		return nil, fmt.Errorf("creating the session secret: %w", err)
	}
	if err := writeFileAtomic(file, secret); err != nil {
		return nil, fmt.Errorf("saving secret.key: %w", err)
	}
	return secret, nil
}

// writeFileAtomic never leaves a half-written file behind after a crash.
func writeFileAtomic(file string, data []byte) error {
	tmp := file + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, file)
}
