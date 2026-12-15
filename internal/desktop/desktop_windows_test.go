package desktop

import "testing"

func TestLockIsPerDataFolder(t *testing.T) {
	first, second := t.TempDir(), t.TempDir()
	for _, tt := range []struct {
		dir  string
		want bool
	}{{first, true}, {first, false}, {second, true}} {
		got, err := Lock(tt.dir)
		if err != nil {
			t.Fatal(err)
		}
		if got != tt.want {
			t.Fatalf("Lock = %v, want %v", got, tt.want)
		}
	}
}
