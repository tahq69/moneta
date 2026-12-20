package desktop

import (
	_ "embed"
	"log/slog"

	"moneta/internal/i18n"

	"fyne.io/systray"
)

//go:embed moneta.ico
var icon []byte

// Tray is the icon next to the clock and its menu.
type Tray struct {
	// Language of the menu; Languages delivers a change.
	Language  string
	Languages <-chan string
	URL       string
	DataDir   string
	// PhoneOn is whether phone access is on now; PhoneChanges delivers a change made elsewhere
	// (in Settings), SetPhone makes one from the menu.
	PhoneOn      bool
	PhoneChanges <-chan bool
	SetPhone     func(on bool) error
}

// Run shows the tray icon and blocks until "Quit" or StopTray. It must be called from
// the main goroutine. onReady runs once the icon is there.
func (t Tray) Run(onReady func()) {
	done := make(chan struct{})
	systray.Run(func() {
		systray.SetIcon(icon)
		systray.SetTooltip("Moneta")
		openApp := systray.AddMenuItem("", "")
		systray.AddSeparator()
		phone := systray.AddMenuItemCheckbox("", "", t.PhoneOn)
		folder := systray.AddMenuItem("", "")
		updates := systray.AddMenuItem("", "")
		systray.AddSeparator()
		quit := systray.AddMenuItem("", "")

		translate := func(lang string) {
			openApp.SetTitle(i18n.T(lang, "tray.open"))
			phone.SetTitle(i18n.T(lang, "tray.phone_access"))
			folder.SetTitle(i18n.T(lang, "tray.open_data_folder"))
			updates.SetTitle(i18n.T(lang, "tray.check_updates"))
			quit.SetTitle(i18n.T(lang, "tray.quit"))
		}
		translate(t.Language)
		systray.SetOnTapped(func() { t.open(t.URL) }) // left click; right click opens the menu

		go func() {
			for {
				select {
				case <-openApp.ClickedCh:
					t.open(t.URL)
				case <-phone.ClickedCh:
					on := !phone.Checked()
					if err := t.SetPhone(on); err != nil {
						slog.Error("changing phone access from the tray failed", "err", err)
						break
					}
					setChecked(phone, on)
				case on := <-t.PhoneChanges:
					setChecked(phone, on)
				case <-folder.ClickedCh:
					t.open(t.DataDir)
				case <-updates.ClickedCh:
					t.open(t.URL + "/settings/general") // the page checks and installs
				case lang := <-t.Languages:
					translate(lang)
				case <-quit.ClickedCh:
					systray.Quit()
					return
				case <-done:
					return
				}
			}
		}()
		onReady()
	}, func() { close(done) })
}

func setChecked(item *systray.MenuItem, on bool) {
	if on {
		item.Check()
	} else {
		item.Uncheck()
	}
}

func (t Tray) open(target string) {
	if err := Open(target); err != nil {
		slog.Error("opening from the tray failed", "err", err)
	}
}

// StopTray ends Run from another goroutine.
func StopTray() { systray.Quit() }
