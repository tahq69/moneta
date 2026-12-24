package logging

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// A panic outside the main goroutine ends the program; its reason stays in the file.
func TestCrashIsWritten(t *testing.T) {
	if file := os.Getenv("MONETA_CRASH_FILE"); file != "" {
		if err := Crashes(file); err != nil {
			t.Fatal(err)
		}
		done := make(chan struct{})
		go func() { panic("forced crash") }()
		<-done
	}
	file := filepath.Join(t.TempDir(), "crash.log")
	cmd := exec.CommandContext(t.Context(), os.Args[0], "-test.run=^TestCrashIsWritten$")
	cmd.Env = append(os.Environ(), "MONETA_CRASH_FILE="+file)
	var exit *exec.ExitError
	if err := cmd.Run(); !errors.As(err, &exit) {
		t.Fatalf("the program did not crash: %v", err)
	}
	got, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(got), "forced crash") || !strings.Contains(string(got), "goroutine") {
		t.Errorf("crash report = %q", got)
	}
}

func TestLogFileHidesTheHomeFolder(t *testing.T) {
	home := `C:\Users\Jānis Test`
	for in, want := range map[string]string{
		`open C:\Users\Jānis Test\AppData\Local\Moneta\x: denied`: `open ~\AppData\Local\Moneta\x: denied`,
		`open c:/users/jānis test/Documents`:                      `open ~/Documents`,
		`C:\Users\Jānis Test`:                                     `~`,
		`nothing to hide`:                                         `nothing to hide`,
	} {
		if got := hideIn(home)(in); got != want {
			t.Errorf("hide(%q) = %q, want %q", in, got, want)
		}
	}
}
