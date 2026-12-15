package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode"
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
	version   string
	cost      int
	dummyHash []byte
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
	return &Auth{store: s, version: version, cost: bcryptCost, dummyHash: dummy}, nil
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

type SetupInput struct {
	Language      string
	HouseholdName string
	DisplayName   string
	Username      string
	Password      string
}

// Setup creates the household and its first user in one transaction. It works only
// once, on an empty database.
func (a *Auth) Setup(ctx context.Context, in SetupInput) (db.User, error) {
	var user db.User
	if !i18n.Supported(in.Language) {
		return user, ErrInvalidInput
	}
	householdName, err := cleanName(in.HouseholdName)
	if err != nil {
		return user, err
	}
	displayName, err := cleanName(in.DisplayName)
	if err != nil {
		return user, err
	}
	username := normalizeUsername(in.Username)
	if username == "" || strings.ContainsFunc(username, unicode.IsSpace) {
		return user, ErrUsernameRequired
	}
	hash, err := a.hash(in.Password)
	if err != nil {
		return user, err
	}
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
		user, err = q.CreateUser(ctx, db.CreateUserParams{
			HouseholdID:  household.ID,
			Username:     username,
			DisplayName:  displayName,
			PasswordHash: hash,
			Language:     in.Language,
			// A new user has nothing to catch up on.
			LastSeenVersion: a.version,
		})
		if err != nil {
			return fmt.Errorf("creating the first user: %w", err)
		}
		return nil
	})
	if err == nil && a.OnSetup != nil {
		a.OnSetup(in.Language)
	}
	return user, err
}

// Login checks a username and password. The answer never says which one was wrong.
func (a *Auth) Login(ctx context.Context, username, password string) (db.User, error) {
	user, err := a.store.GetUserByUsername(ctx, normalizeUsername(username))
	if errors.Is(err, sql.ErrNoRows) {
		// Take the same time as a real check, so names cannot be guessed by timing.
		_ = bcrypt.CompareHashAndPassword(a.dummyHash, passwordBytes(password))
		return db.User{}, ErrWrongLogin
	}
	if err != nil {
		return db.User{}, fmt.Errorf("finding the user: %w", err)
	}
	ok, err := matches(user.PasswordHash, password)
	if err != nil {
		return db.User{}, err
	}
	if !ok || !user.Active {
		return db.User{}, ErrWrongLogin
	}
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
}

// UpdateProfile changes the user's own name and preferences.
func (a *Auth) UpdateProfile(ctx context.Context, user db.User, in ProfileInput) (db.User, error) {
	p := db.UpdateUserProfileParams{
		ID: user.ID, HouseholdID: user.HouseholdID,
		DisplayName: user.DisplayName, Language: user.Language, Theme: user.Theme,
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
	updated, err := a.store.UpdateUserProfile(ctx, p)
	if err != nil {
		return db.User{}, fmt.Errorf("saving the profile: %w", err)
	}
	return updated, nil
}

// ChangePassword also ends the user's sessions everywhere; the caller starts a new one
// for the returned user.
func (a *Auth) ChangePassword(ctx context.Context, user db.User, current, next string) (db.User, error) {
	ok, err := matches(user.PasswordHash, current)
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
		PasswordHash: hash, ID: user.ID, HouseholdID: user.HouseholdID,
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

func matches(hash, password string) (bool, error) {
	b := passwordBytes(password)
	if len(b) > maxPasswordBytes {
		return false, nil // bcrypt compares only the first 72 bytes
	}
	err := bcrypt.CompareHashAndPassword([]byte(hash), b)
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
