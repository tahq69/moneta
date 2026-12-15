package desktop

import (
	"testing"
	"time"
)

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

func TestQuitRunning(t *testing.T) {
	dir := t.TempDir()
	if err := QuitRunning(dir, time.Second); err != nil {
		t.Fatalf("nothing runs, but: %v", err)
	}
	if first, err := Lock(dir); err != nil || !first {
		t.Fatalf("Lock = %v, %v", first, err)
	}
	requests, err := QuitRequests(dir)
	if err != nil {
		t.Fatal(err)
	}
	// This process keeps the lock, so the caller gives up, but the request arrives.
	if err := QuitRunning(dir, 300*time.Millisecond); err == nil {
		t.Fatal("no error although the copy still runs")
	}
	select {
	case <-requests:
	case <-time.After(5 * time.Second):
		t.Fatal("the quit request did not arrive")
	}
}
