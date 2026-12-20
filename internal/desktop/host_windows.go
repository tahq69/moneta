package desktop

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"moneta/internal/service"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const (
	runKey   = `Software\Microsoft\Windows\CurrentVersion\Run`
	runValue = "Moneta"
	// folderName is made inside a folder that is offered for the backups.
	folderName = "Moneta backups"
)

// Host is what Windows gives the app beyond the browser: its own folders, "start with
// Windows", the folder window and what stands in the way of phones. It is a service.Host.
type Host struct {
	// Exe is the running program; DataDir is the data folder.
	Exe, DataDir string
}

var _ service.Host = Host{}

// Places are the folders where backups can go: Documents, OneDrive and other disks.
func (Host) Places() []service.Place {
	var out []service.Place
	add := func(kind, dir string) {
		if dir != "" {
			out = append(out, service.Place{Kind: kind, Path: filepath.Join(dir, folderName)})
		}
	}
	add("documents", documents())
	add("onedrive", oneDrive())
	for _, drive := range otherDrives() {
		add("drive", drive)
	}
	return out
}

// KindOf says what kind of place a folder is. The cloud comes first: Documents can live in it.
func (h Host) KindOf(path string) string {
	switch {
	case inside(path, h.DataDir):
		return "app"
	case inside(path, oneDrive()):
		return "onedrive"
	case inside(path, documents()):
		return "documents"
	case isOtherDrive(path):
		return "drive"
	}
	return "other"
}

// OpenFolder shows a folder in the file explorer.
func (Host) OpenFolder(path string) error { return Open(path) }

// Autostart says whether Windows starts this program when people log in.
func (h Host) Autostart() (bool, error) {
	key, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if errors.Is(err, registry.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("opening the start list of Windows: %w", err)
	}
	defer func() { _ = key.Close() }()
	command, _, err := key.GetStringValue(runValue)
	if errors.Is(err, registry.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("reading the start list of Windows: %w", err)
	}
	// Another copy of the program (the developer's) does not count.
	return strings.Contains(strings.ToLower(command), strings.ToLower(h.Exe)), nil
}

// SetAutostart adds or removes the program in the start list of Windows. It starts without
// opening the browser, like the installer's entry does.
func (h Host) SetAutostart(on bool) error {
	key, _, err := registry.CreateKey(registry.CURRENT_USER, runKey, registry.SET_VALUE)
	if err != nil {
		return fmt.Errorf("opening the start list of Windows: %w", err)
	}
	defer func() { _ = key.Close() }()
	if !on {
		if err := key.DeleteValue(runValue); err != nil && !errors.Is(err, registry.ErrNotExist) {
			return fmt.Errorf("changing the start list of Windows: %w", err)
		}
		return nil
	}
	if err := key.SetStringValue(runValue, fmt.Sprintf(`"%s" --background`, h.Exe)); err != nil {
		return fmt.Errorf("changing the start list of Windows: %w", err)
	}
	return nil
}

func documents() string {
	dir, err := windows.KnownFolderPath(windows.FOLDERID_Documents, 0)
	if err != nil {
		return ""
	}
	return dir
}

func oneDrive() string {
	for _, name := range []string{"OneDrive", "OneDriveConsumer"} {
		if dir := os.Getenv(name); dir != "" {
			return dir
		}
	}
	return ""
}

// otherDrives lists the disks that are not the one Windows is on: USB sticks and other disks.
func otherDrives() []string {
	mask, err := windows.GetLogicalDrives()
	if err != nil {
		return nil
	}
	var out []string
	for i := range 26 {
		if mask&(1<<i) == 0 {
			continue
		}
		root := string(rune('A'+i)) + `:\`
		kind := windows.GetDriveType(windows.StringToUTF16Ptr(root))
		if (kind == windows.DRIVE_REMOVABLE || kind == windows.DRIVE_FIXED) && !isSystemDrive(root) {
			out = append(out, root)
		}
	}
	return out
}

func isOtherDrive(path string) bool {
	volume := filepath.VolumeName(path)
	return volume != "" && !strings.EqualFold(volume, os.Getenv("SystemDrive"))
}

func isSystemDrive(root string) bool {
	return strings.EqualFold(strings.TrimSuffix(root, `\`), os.Getenv("SystemDrive"))
}

// inside says whether path is dir or in it. An empty dir contains nothing.
func inside(path, dir string) bool {
	if dir == "" || path == "" {
		return false
	}
	rel, err := filepath.Rel(strings.ToLower(filepath.Clean(dir)), strings.ToLower(filepath.Clean(path)))
	return err == nil && rel != ".." && !strings.HasPrefix(rel, `..\`)
}
