package desktop

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Vault keeps small secrets in files that only this Windows account can read (DPAPI). They
// are not in the database, so backups never hold them (spec §8.5).
type Vault struct {
	Dir string
}

func (v Vault) path(id int64) string { return filepath.Join(v.Dir, strconv.FormatInt(id, 10)+".key") }

// Save encrypts and writes a secret.
func (v Vault) Save(id int64, secret []byte) error {
	var out windows.DataBlob
	if err := windows.CryptProtectData(blob(secret), nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out); err != nil {
		return fmt.Errorf("encrypting: %w", err)
	}
	defer free(out)
	if err := os.MkdirAll(v.Dir, 0o700); err != nil {
		return fmt.Errorf("making the key folder: %w", err)
	}
	if err := os.WriteFile(v.path(id), unsafe.Slice(out.Data, out.Size), 0o600); err != nil {
		return fmt.Errorf("writing the key: %w", err)
	}
	return nil
}

// Load reads and decrypts a secret.
func (v Vault) Load(id int64) ([]byte, error) {
	sealed, err := os.ReadFile(v.path(id))
	if err != nil {
		return nil, fmt.Errorf("reading the key: %w", err)
	}
	var out windows.DataBlob
	if err := windows.CryptUnprotectData(blob(sealed), nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out); err != nil {
		return nil, fmt.Errorf("decrypting: %w", err)
	}
	defer free(out)
	return append([]byte(nil), unsafe.Slice(out.Data, out.Size)...), nil
}

// Delete removes a secret; one that is not there is fine.
func (v Vault) Delete(id int64) error {
	if err := os.Remove(v.path(id)); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("removing the key: %w", err)
	}
	return nil
}

func blob(b []byte) *windows.DataBlob {
	if len(b) == 0 {
		return &windows.DataBlob{}
	}
	return &windows.DataBlob{Size: uint32(len(b)), Data: &b[0]} //nolint:gosec // secrets are a few kilobytes
}

func free(b windows.DataBlob) {
	_, _ = windows.LocalFree(windows.Handle(unsafe.Pointer(b.Data))) //nolint:gosec // memory of CryptProtectData
}
