package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"sync"
	"unicode/utf8"

	"moneta/internal/i18n"
	"moneta/internal/store"
	"moneta/internal/store/db"

	"golang.org/x/crypto/bcrypt"
	"golang.org/x/text/unicode/norm"
)

const (
	minPasswordChars = 8
	maxPasswordBytes = 72 // bcrypt ignores or rejects anything beyond this
	defaultCost      = 12
)

// Themes a user can choose.
var Themes = []string{"light", "dark", "system"}

// Auth manages the household's first setup, logins and the user's own profile.
type Auth struct {
	// OnSetup, if set, is told the household's language after the first setup.
	OnSetup func(language string)

	store     *store.Store
	firstRun  sync.Mutex // one setup or restore at a time
	version   string
	cost      int
	dummyHash []byte
	throttle  *throttle
}

// NewAuth creates the service. version is the running app version. A bcryptCost of 0
// means the normal, deliberately slow one; tests pass bcrypt.MinCost.
func NewAuth(s *store.Store, version string, bcryptCost int) (*Auth, error) {
	if bcryptCost == 0 {
		bcryptCost = defaultCost
	}
	dummy, err := bcrypt.GenerateFromPassword([]byte("no such user"), bcryptCost)
	if err != nil {
		return nil, fmt.Errorf("preparing logins: %w", err)
	}
	return &Auth{store: s, version: version, cost: bcryptCost, dummyHash: dummy, throttle: newThrottle()}, nil
}

// SetupRequired reports whether the database is still empty (first run).
func (a *Auth) SetupRequired(ctx context.Context) (bool, error) {
	n, err := a.store.CountHouseholds(ctx)
	if err != nil {
		return false, fmt.Errorf("counting households: %w", err)
	}
	return n == 0, nil
}

// DefaultLanguage is the language to use before anyone logs in: the household's, or
// "" when nothing is set up yet.
func (a *Auth) DefaultLanguage(ctx context.Context) (string, error) {
	lang, err := a.store.GetInstallLanguage(ctx)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("reading the household language: %w", err)
	}
	return lang, nil
}

// SetupInput holds the answers of the first-run wizard (spec §3.1).
type SetupInput struct {
	Language      string
	HouseholdName string
	// Everyone in the household. The first is the person setting it up, who logs in.
	People []PersonInput
	// Owner is the index of the owner in People here, not an id; nil means shared.
	Accounts []AccountInput
	// The ready-made rules to start with, by their seed keys ("latvia/groceries"). Each gives
	// the ready-made category of its pack.
	Rules []string
}

// Setup creates the household, its people and accounts in one transaction: all of the
// wizard's answers are saved, or none. It works only once, on an empty database.
func (a *Auth) Setup(ctx context.Context, in SetupInput) (db.User, error) {
	var user db.User
	if !i18n.Supported(in.Language) || len(in.People) == 0 {
		return user, ErrInvalidInput
	}
	householdName, err := cleanName(in.HouseholdName)
	if err != nil {
		return user, err
	}
	people := make([]person, len(in.People))
	for i, p := range in.People {
		if i == 0 {
			p.Login = true
		}
		if people[i], err = a.checkPerson(p); err != nil {
			return user, err
		}
	}
	accounts := make([]AccountInput, len(in.Accounts))
	for i, account := range in.Accounts {
		if account.Owner != nil && (*account.Owner < 0 || *account.Owner >= int64(len(people))) {
			return user, ErrInvalidInput
		}
		if accounts[i], err = account.clean(); err != nil {
			return user, err
		}
	}

	a.firstRun.Lock()
	defer a.firstRun.Unlock()
	err = a.store.Tx(ctx, func(q *db.Queries) error {
		n, err := q.CountHouseholds(ctx)
		if err != nil {
			return fmt.Errorf("counting households: %w", err)
		}
		if n > 0 {
			return ErrAlreadySetUp
		}
		household, err := q.CreateHousehold(ctx, db.CreateHouseholdParams{Name: householdName, Language: in.Language})
		if err != nil {
			return fmt.Errorf("creating the household: %w", err)
		}
		ids := make([]int64, len(people))
		for i, p := range people {
			added, err := a.addPerson(ctx, q, household, p)
			if err != nil {
				return err
			}
			if i == 0 {
				user = added
			}
			ids[i] = added.ID
		}
		for _, account := range accounts {
			if account.Owner != nil {
				account.Owner = &ids[*account.Owner]
			}
			if _, err := saveAccount(ctx, q, household.ID, 0, account); err != nil {
				return err
			}
		}
		if len(in.Rules) == 0 {
			return nil
		}
		picks := make(map[string]int64, len(in.Rules))
		for _, key := range in.Rules {
			picks[key] = 0
		}
		if err := addPacks(ctx, q, household.ID, picks); err != nil {
			if errors.Is(err, ErrNotFound) {
				return ErrInvalidInput // a key Moneta does not know
			}
			return err
		}
		return nil
	})
	if err == nil && a.OnSetup != nil {
		a.OnSetup(in.Language)
	}
	return user, err
}

// Restore puts a backup in place of the empty database of the first run. Everybody logs
// in afterwards with the logins in the backup.
func (a *Auth) Restore(ctx context.Context, backup io.Reader) error {
	a.firstRun.Lock()
	defer a.firstRun.Unlock()
	required, err := a.SetupRequired(ctx)
	if err != nil {
		return err
	}
	if !required {
		return ErrAlreadySetUp
	}
	if err := restoreError(ctx, a.store.ReplaceWith(ctx, backup)); err != nil {
		return err
	}
	language, err := a.DefaultLanguage(ctx)
	if err != nil {
		return err
	}
	if a.OnSetup != nil {
		a.OnSetup(language)
	}
	return nil
}

// Login checks a username and password. The answer never says which one was wrong.
// After repeated wrong passwords for one name the answer is ErrTooManyTries for a minute,
// also when the password is right.
func (a *Auth) Login(ctx context.Context, username, password string) (db.User, error) {
	name := normalizeUsername(username)
	if a.throttle.blocked(name) {
		return db.User{}, ErrTooManyTries
	}
	user, err := a.store.GetUserByUsername(ctx, nullString(name))
	if errors.Is(err, sql.ErrNoRows) {
		// Take the same time as a real check, so names cannot be guessed by timing.
		_ = bcrypt.CompareHashAndPassword(a.dummyHash, passwordBytes(password))
		a.throttle.failed(name)
		return db.User{}, ErrWrongLogin
	}
	if err != nil {
		return db.User{}, fmt.Errorf("finding the user: %w", err)
	}
	ok, err := a.matches(user.PasswordHash, password)
	if err != nil {
		return db.User{}, err
	}
	if !ok || !user.Active {
		a.throttle.failed(name)
		return db.User{}, ErrWrongLogin
	}
	a.throttle.succeeded(name)
	return user, nil
}

// SessionUser returns the user a session belongs to, or ErrLoginRequired if the user
// was switched off or changed the password since the session began.
func (a *Auth) SessionUser(ctx context.Context, userID, householdID, sessionVersion int64) (db.User, error) {
	user, err := a.store.GetUser(ctx, db.GetUserParams{ID: userID, HouseholdID: householdID})
	if errors.Is(err, sql.ErrNoRows) {
		return db.User{}, ErrLoginRequired
	}
	if err != nil {
		return db.User{}, fmt.Errorf("reading the session's user: %w", err)
	}
	if !user.Active || user.SessionVersion != sessionVersion {
		return db.User{}, ErrLoginRequired
	}
	return user, nil
}

// ProfileInput holds the fields to change; nil leaves a field as it is.
type ProfileInput struct {
	DisplayName *string
	Language    *string
	Theme       *string
	// RecentCategories is how many categories "Used lately" shows, 0 to 10.
	RecentCategories *int64
}

// UpdateProfile changes the user's own name and preferences.
func (a *Auth) UpdateProfile(ctx context.Context, user db.User, in ProfileInput) (db.User, error) {
	p := db.UpdateUserProfileParams{
		ID: user.ID, HouseholdID: user.HouseholdID,
		DisplayName: user.DisplayName, Language: user.Language, Theme: user.Theme,
		RecentCategories: user.RecentCategories,
	}
	if in.DisplayName != nil {
		name, err := cleanName(*in.DisplayName)
		if err != nil {
			return db.User{}, err
		}
		p.DisplayName = name
	}
	if in.Language != nil {
		if !i18n.Supported(*in.Language) {
			return db.User{}, ErrInvalidInput
		}
		p.Language = *in.Language
	}
	if in.Theme != nil {
		if !slices.Contains(Themes, *in.Theme) {
			return db.User{}, ErrInvalidInput
		}
		p.Theme = *in.Theme
	}
	if in.RecentCategories != nil {
		if *in.RecentCategories < 0 || *in.RecentCategories > 10 {
			return db.User{}, ErrInvalidInput
		}
		p.RecentCategories = *in.RecentCategories
	}
	updated, err := a.store.UpdateUserProfile(ctx, p)
	if err != nil {
		return db.User{}, fmt.Errorf("saving the profile: %w", err)
	}
	return updated, nil
}

// ChangePassword also ends the user's sessions everywhere; the caller starts a new one
// for the returned user.
func (a *Auth) ChangePassword(ctx context.Context, user db.User, current, next string) (db.User, error) {
	ok, err := a.matches(user.PasswordHash, current)
	if err != nil {
		return db.User{}, err
	}
	if !ok {
		return db.User{}, ErrWrongCurrentPassword
	}
	hash, err := a.hash(next)
	if err != nil {
		return db.User{}, err
	}
	updated, err := a.store.UpdateUserPassword(ctx, db.UpdateUserPasswordParams{
		PasswordHash: nullString(hash), ID: user.ID, HouseholdID: user.HouseholdID,
	})
	if err != nil {
		return db.User{}, fmt.Errorf("saving the password: %w", err)
	}
	return updated, nil
}

func (a *Auth) hash(password string) (string, error) {
	b := passwordBytes(password)
	if utf8.RuneCount(b) < minPasswordChars {
		return "", ErrPasswordTooShort
	}
	if len(b) > maxPasswordBytes {
		return "", ErrPasswordTooLong
	}
	hash, err := bcrypt.GenerateFromPassword(b, a.cost)
	if err != nil {
		return "", fmt.Errorf("hashing the password: %w", err)
	}
	return string(hash), nil
}

// matches checks a password. Someone who never had a login has no hash and never matches;
// the check still takes the time of a real one.
func (a *Auth) matches(hash sql.NullString, password string) (bool, error) {
	b := passwordBytes(password)
	if len(b) > maxPasswordBytes {
		return false, nil // bcrypt compares only the first 72 bytes
	}
	if !hash.Valid {
		_ = bcrypt.CompareHashAndPassword(a.dummyHash, b)
		return false, nil
	}
	err := bcrypt.CompareHashAndPassword([]byte(hash.String), b)
	if errors.Is(err, bcrypt.ErrMismatchedHashAndPassword) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("checking the password: %w", err)
	}
	return true, nil
}

// passwordBytes makes "ā" or "й" the same bytes whether typed on a PC or on a phone.
func passwordBytes(password string) []byte { return norm.NFC.Bytes([]byte(password)) }

func normalizeUsername(s string) string {
	return strings.ToLower(norm.NFC.String(strings.TrimSpace(s)))
}

func cleanName(s string) (string, error) {
	s = norm.NFC.String(strings.TrimSpace(s))
	if s == "" {
		return "", ErrNameRequired
	}
	return s, nil
}

// nullString stores "" as NULL.
func nullString(s string) sql.NullString { return sql.NullString{String: s, Valid: s != ""} }
