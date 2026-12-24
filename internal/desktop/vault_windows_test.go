package desktop

import (
	"bytes"
	"errors"
	"io/fs"
	"os"
	"testing"
)

func TestVault(t *testing.T) {
	v := Vault{Dir: t.TempDir()}
	secret := []byte("invented secret")
	if _, err := v.Load(1); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("Load before Save: %v", err)
	}
	if err := v.Save(1, secret); err != nil {
		t.Fatal(err)
	}
	sealed, err := os.ReadFile(v.path(1))
	if err != nil || bytes.Contains(sealed, secret) {
		t.Fatalf("the file holds the secret in the open (%v)", err)
	}
	if got, err := v.Load(1); err != nil || !bytes.Equal(got, secret) {
		t.Fatalf("Load = %q, %v", got, err)
	}
	if err := v.Delete(1); err != nil {
		t.Fatal(err)
	}
	if err := v.Delete(1); err != nil {
		t.Fatalf("second Delete: %v", err)
	}
}
