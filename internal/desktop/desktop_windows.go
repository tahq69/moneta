// Package desktop holds what makes Moneta a normal Windows program: one running copy,
// the tray icon, opening the browser and folders, and message boxes. Windows only.
package desktop

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"strings"

	"moneta/internal/i18n"

	"golang.org/x/sys/windows"
)

// Lock makes sure only one copy of the app uses a data folder. It returns false when
// another copy already runs. The lock lasts until the program ends, even by a crash.
func Lock(dataDir string) (bool, error) {
	name, err := objectName("Lock", dataDir)
	if err != nil {
		return false, err
	}
	// The handle is never closed on purpose: Windows frees it with the process.
	_, err = windows.CreateMutex(nil, false, name)
	if errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("creating the app lock: %w", err)
	}
	return true, nil
}

// objectName names a Windows object per data folder, so a developer copy can run next to
// the installed app.
func objectName(kind, dataDir string) (*uint16, error) {
	sum := sha256.Sum256([]byte(strings.ToLower(dataDir)))
	name, err := windows.UTF16PtrFromString(fmt.Sprintf(`Local\Moneta-%s-%x`, kind, sum[:8]))
	if err != nil {
		return nil, fmt.Errorf("naming a Windows object: %w", err)
	}
	return name, nil
}

// Open opens a web address in the default browser or a folder in Explorer.
func Open(target string) error {
	file, err := windows.UTF16PtrFromString(target)
	if err != nil {
		return fmt.Errorf("opening: %w", err)
	}
	verb, err := windows.UTF16PtrFromString("open")
	if err != nil {
		return fmt.Errorf("opening: %w", err)
	}
	if err := windows.ShellExecute(0, verb, file, nil, nil, windows.SW_SHOWNORMAL); err != nil {
		return fmt.Errorf("opening: %w", err)
	}
	return nil
}

// ShowError shows a message box and waits until it is closed.
func ShowError(title, text string) error {
	t, err := windows.UTF16PtrFromString(title)
	if err != nil {
		return fmt.Errorf("showing a message: %w", err)
	}
	// NUL would cut the text or fail; error texts come from many places.
	body, err := windows.UTF16PtrFromString(strings.ReplaceAll(text, "\x00", ""))
	if err != nil {
		return fmt.Errorf("showing a message: %w", err)
	}
	if _, err := windows.MessageBox(0, body, t, windows.MB_OK|windows.MB_ICONERROR|windows.MB_SETFOREGROUND); err != nil {
		return fmt.Errorf("showing a message: %w", err)
	}
	return nil
}

// Ask asks a question with "Yes" and "No"; "No" is chosen when people just press Enter.
func Ask(title, text string) (bool, error) {
	t, err := windows.UTF16PtrFromString(title)
	if err != nil {
		return false, err
	}
	body, err := windows.UTF16PtrFromString(text)
	if err != nil {
		return false, err
	}
	const idYes = 6
	answer, err := windows.MessageBox(0, body, t, windows.MB_YESNO|windows.MB_DEFBUTTON2|windows.MB_ICONWARNING|windows.MB_SETFOREGROUND)
	if err != nil {
		return false, fmt.Errorf("showing a question: %w", err)
	}
	return answer == idYes, nil
}

// Language is the Windows display language if the app has it, else English. It is for
// texts shown before the household's own choice is known.
func Language() string {
	langs, err := windows.GetUserPreferredUILanguages(windows.MUI_LANGUAGE_NAME)
	if err != nil {
		return i18n.Default
	}
	return i18n.Match(strings.Join(langs, ","))
}
