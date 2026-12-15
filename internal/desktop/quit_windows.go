package desktop

import (
	"errors"
	"fmt"
	"os/exec"
	"time"

	"golang.org/x/sys/windows"
)

// QuitRequests gets a value when another copy, started by the installer, asks this one
// to quit. Call it right after Lock succeeded: requests from then on are not lost.
func QuitRequests(dataDir string) (<-chan struct{}, error) {
	name, err := objectName("Quit", dataDir)
	if err != nil {
		return nil, err
	}
	event, err := windows.CreateEvent(nil, 0, 0, name)
	if err != nil && !errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
		return nil, fmt.Errorf("creating the quit event: %w", err)
	}
	requests := make(chan struct{}, 1)
	go func() {
		if _, err := windows.WaitForSingleObject(event, windows.INFINITE); err == nil {
			requests <- struct{}{}
		}
	}()
	return requests, nil
}

// QuitRunning asks the copy that uses this data folder to quit and waits until it has.
// It is fine if none is running.
func QuitRunning(dataDir string, timeout time.Duration) error {
	lock, err := objectName("Lock", dataDir)
	if err != nil {
		return err
	}
	quit, err := objectName("Quit", dataDir)
	if err != nil {
		return err
	}
	asked := false
	for deadline := time.Now().Add(timeout); ; time.Sleep(100 * time.Millisecond) {
		running, err := exists(windows.OpenMutex(windows.SYNCHRONIZE, false, lock))
		if err != nil || !running {
			return err
		}
		if time.Now().After(deadline) {
			return errors.New("the running copy did not quit in time")
		}
		if asked {
			continue
		}
		event, err := windows.OpenEvent(windows.EVENT_MODIFY_STATE, false, quit)
		if err != nil {
			continue // it is just starting
		}
		err = errors.Join(windows.SetEvent(event), windows.CloseHandle(event))
		if err != nil {
			return fmt.Errorf("asking the running copy to quit: %w", err)
		}
		asked = true
	}
}

func exists(h windows.Handle, err error) (bool, error) {
	if errors.Is(err, windows.ERROR_FILE_NOT_FOUND) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("looking for a running copy: %w", err)
	}
	return true, windows.CloseHandle(h)
}

// StartInstaller runs a downloaded installer. It shows only its progress, replaces the
// program and starts it again; it lives on after this program quits.
func StartInstaller(file string) error {
	//nolint:gosec,noctx // the file was checked against its release, and must outlive us
	cmd := exec.Command(file, "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/RESTARTAPP=1")
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
