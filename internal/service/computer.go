package service

import (
	"context"
	"fmt"
	"log/slog"
	"strconv"

	"moneta/internal/datadir"
	"moneta/internal/i18n"
	"moneta/internal/store"
	"moneta/internal/store/db"
	"moneta/internal/whatsnew"

	"golang.org/x/mod/semver"
)

// Phone is the part of the app that listens on the home network (spec §9.3). It is in
// cmd/moneta, because it owns the sockets.
type Phone interface {
	// Set starts or stops listening on the home network.
	Set(on bool) error
	// Addresses are the addresses of this computer on the home network where phones can reach
	// it now; empty while it is off or there is no network.
	Addresses() []string
	// Port is the port of the app.
	Port() int
}

// PhoneAccess says whether phones can use the app, and why not if they cannot.
type PhoneAccess struct {
	On bool
	// Address is what to type on the phone, "http://192.168.1.24:47800".
	Address string
	// Problem is "offline", "public" or "blocked"; see Host.NetworkProblem.
	Problem string
}

// Computer is what belongs to this PC and not to a household: phone access, start with Windows,
// the folder of the data. It also gives the release notes (spec §6.11).
type Computer struct {
	// OnLanguage, if set, is told when the household's language changes (the tray follows it).
	OnLanguage func(language string)

	store   *store.Store
	dir     *datadir.Dir
	host    Host
	phone   Phone
	version string
}

func NewComputer(s *store.Store, dir *datadir.Dir, host Host, phone Phone, version string) *Computer {
	return &Computer{store: s, dir: dir, host: host, phone: phone, version: version}
}

// ComputerState is what Settings → General shows.
type ComputerState struct {
	Language         string
	StartWithWindows bool
	DataFolder       string
	Phone            PhoneAccess
}

// State reads the settings of this computer.
func (c *Computer) State(ctx context.Context, user db.User) (ComputerState, error) {
	household, err := c.store.GetHousehold(ctx, user.HouseholdID)
	if err != nil {
		return ComputerState{}, fmt.Errorf("reading the household: %w", err)
	}
	start, err := c.host.Autostart()
	if err != nil {
		slog.WarnContext(ctx, "reading the start with Windows setting failed", "err", err)
		start = false
	}
	return ComputerState{
		Language:         household.Language,
		StartWithWindows: start,
		DataFolder:       c.dir.Path(),
		Phone:            c.phoneAccess(ctx),
	}, nil
}

func (c *Computer) phoneAccess(ctx context.Context) PhoneAccess {
	if !c.dir.Settings().Phone {
		return PhoneAccess{}
	}
	addrs := c.phone.Addresses()
	if len(addrs) == 0 {
		return PhoneAccess{On: true, Problem: "offline"}
	}
	return PhoneAccess{
		On:      true,
		Address: "http://" + joinHostPort(addrs[0], c.phone.Port()),
		Problem: c.host.NetworkProblem(ctx, addrs),
	}
}

// SetLanguage changes the language of the login page and of new members.
func (c *Computer) SetLanguage(ctx context.Context, user db.User, language string) error {
	if !i18n.Supported(language) {
		return ErrInvalidInput
	}
	if err := c.store.UpdateHouseholdLanguage(ctx, db.UpdateHouseholdLanguageParams{Language: language, ID: user.HouseholdID}); err != nil {
		return fmt.Errorf("saving the language: %w", err)
	}
	if c.OnLanguage != nil {
		c.OnLanguage(language)
	}
	return nil
}

// SetAutostart adds or removes the app in the start list of Windows.
func (c *Computer) SetAutostart(ctx context.Context, on bool) error {
	if err := c.host.SetAutostart(on); err != nil {
		slog.ErrorContext(ctx, "changing start with Windows failed", "err", err)
		return ErrComputerFailed
	}
	return nil
}

// SetPhone lets phones use the app on the home network, or stops it. It is remembered, so it
// stays the same after the app is started again.
func (c *Computer) SetPhone(ctx context.Context, on bool) error {
	if err := c.phone.Set(on); err != nil {
		slog.ErrorContext(ctx, "changing phone access failed", "err", err)
		return ErrPhoneFailed
	}
	if err := c.dir.UpdateSettings(func(s *datadir.Settings) { s.Phone = on }); err != nil {
		return fmt.Errorf("remembering phone access: %w", err)
	}
	return nil
}

// News is the release notes of the app and how many of them this person has not seen.
type News struct {
	Releases []whatsnew.Release // newest first
	Unseen   int                // the first Unseen releases are new to this person
}

// News lists the releases. A developer build has no version to compare, so nothing is new there;
// one made after a release is called "0.0.1-3-gabc1234", which would count as older than 0.0.1.
func (c *Computer) News(user db.User) (News, error) {
	all, err := whatsnew.Since("")
	if err != nil {
		return News{}, err
	}
	n := News{Releases: all}
	if v := "v" + c.version; semver.IsValid(v) && semver.Prerelease(v) == "" {
		unseen, err := whatsnew.Since(user.LastSeenVersion)
		if err != nil {
			return News{}, err
		}
		n.Unseen = len(unseen)
	}
	return n, nil
}

// SeenNews remembers that this person has read the notes of the running version.
func (c *Computer) SeenNews(ctx context.Context, user db.User) error {
	err := c.store.SetLastSeenVersion(ctx, db.SetLastSeenVersionParams{LastSeenVersion: c.version, ID: user.ID, HouseholdID: user.HouseholdID})
	if err != nil {
		return fmt.Errorf("saving the seen version: %w", err)
	}
	return nil
}

func joinHostPort(host string, port int) string {
	return host + ":" + strconv.Itoa(port)
}
