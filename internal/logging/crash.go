package logging

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"runtime/debug"
)

// maxCrashes is how large the file of crash reports may get before it starts over.
const maxCrashes = 1 << 20

// Crashes writes why the program crashed (a panic in any goroutine, or a fatal error of the
// runtime) to the end of file. The installed app has no console, so it would be lost.
func Crashes(file string) error {
	if st, err := os.Stat(file); err == nil && st.Size() > maxCrashes {
		if err := os.Remove(file); err != nil {
			return fmt.Errorf("removing old crash reports: %w", err)
		}
	} else if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("looking at the crash reports: %w", err)
	}
	f, err := os.OpenFile(file, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return fmt.Errorf("opening the file for crash reports: %w", err)
	}
	// The runtime keeps its own handle to the file.
	return errors.Join(debug.SetCrashOutput(f, debug.CrashOptions{}), f.Close())
}
