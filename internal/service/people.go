package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"unicode"

	"moneta/internal/store/db"
)

// Person is someone in the household (spec §3). The login is optional, so children can
// own accounts: Username is set when they have or had one, Active when it works.
type Person struct {
	db.User
	// Accounts they own, archived ones included.
	Accounts int64
}

// PersonInput is what Settings → Members and the first-run wizard send about a person.
type PersonInput struct {
	Name     string
	Login    bool
	Username string
	// Empty keeps the password as it is; a new login needs one.
	Password string
}

// person is a checked PersonInput, ready to be written.
type person struct {
	name     string
	login    bool
	username sql.NullString
	hash     sql.NullString // only when a new password was given
}

// checkPerson validates the input and hashes a new password. Hashing is slow, so it
// happens before any transaction begins.
func (a *Auth) checkPerson(in PersonInput) (person, error) {
	name, err := cleanName(in.Name)
	if err != nil {
		return person{}, err
	}
	p := person{name: name, login: in.Login}
	if !in.Login {
		return p, nil
	}
	username := normalizeUsername(in.Username)
	if username == "" || strings.ContainsFunc(username, unicode.IsSpace) {
		return person{}, ErrUsernameRequired
	}
	p.username = sql.NullString{String: username, Valid: true}
	if in.Password != "" {
		hash, err := a.hash(in.Password)
		if err != nil {
			return person{}, err
		}
		p.hash = sql.NullString{String: hash, Valid: true}
	}
	return p, nil
}

// People lists everyone in the user's household.
func (a *Auth) People(ctx context.Context, user db.User) ([]Person, error) {
	rows, err := a.store.ListPeople(ctx, user.HouseholdID)
	if err != nil {
		return nil, fmt.Errorf("listing people: %w", err)
	}
	people := make([]Person, len(rows))
	for i, row := range rows {
		people[i] = Person{User: row.User, Accounts: row.Accounts}
	}
	return people, nil
}

// AddPerson adds someone to the user's household.
func (a *Auth) AddPerson(ctx context.Context, user db.User, in PersonInput) (db.User, error) {
	p, err := a.checkPerson(in)
	if err != nil {
		return db.User{}, err
	}
	var added db.User
	err = a.store.Tx(ctx, func(q *db.Queries) error {
		household, err := q.GetHousehold(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("reading the household: %w", err)
		}
		added, err = a.addPerson(ctx, q, household, p)
		return err
	})
	return added, err
}

func (a *Auth) addPerson(ctx context.Context, q *db.Queries, household db.Household, p person) (db.User, error) {
	if p.login && !p.hash.Valid {
		return db.User{}, ErrPasswordTooShort
	}
	if err := usernameFree(ctx, q, p.username, 0); err != nil {
		return db.User{}, err
	}
	user, err := q.CreateUser(ctx, db.CreateUserParams{
		HouseholdID:  household.ID,
		Username:     p.username,
		DisplayName:  p.name,
		PasswordHash: p.hash,
		Language:     household.Language,
		Active:       p.login,
		// A new person has nothing to catch up on.
		LastSeenVersion: a.version,
	})
	if err != nil {
		return db.User{}, fmt.Errorf("adding a person: %w", err)
	}
	return user, nil
}

// UpdatePerson changes the name and login of someone in the user's household. Switching a
// login off keeps the username, so it can be switched on again with the same password.
// Nobody can switch off their own login, nor change their own password here (Profile does
// that, and keeps them logged in).
func (a *Auth) UpdatePerson(ctx context.Context, user db.User, id int64, in PersonInput) (db.User, error) {
	if id == user.ID && (!in.Login || in.Password != "") {
		return db.User{}, ErrOwnLogin
	}
	p, err := a.checkPerson(in)
	if err != nil {
		return db.User{}, err
	}
	var updated db.User
	err = a.store.Tx(ctx, func(q *db.Queries) error {
		old, err := q.GetUser(ctx, db.GetUserParams{ID: id, HouseholdID: user.HouseholdID})
		if errors.Is(err, sql.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("reading the person: %w", err)
		}
		if !p.login {
			p.username = old.Username
		} else if !old.PasswordHash.Valid && !p.hash.Valid {
			return ErrPasswordTooShort // a first login needs a password
		}
		if err := usernameFree(ctx, q, p.username, id); err != nil {
			return err
		}
		updated, err = q.UpdatePerson(ctx, db.UpdatePersonParams{
			DisplayName:     p.name,
			Username:        p.username,
			NewPasswordHash: p.hash,
			Active:          p.login,
			ID:              id,
			HouseholdID:     user.HouseholdID,
		})
		if err != nil {
			return fmt.Errorf("saving the person: %w", err)
		}
		return nil
	})
	return updated, err
}

// RemovePerson removes someone who owns no accounts, archived ones included, so that no
// account is left without its owner's name.
func (a *Auth) RemovePerson(ctx context.Context, user db.User, id int64) error {
	if id == user.ID {
		return ErrOwnLogin
	}
	return a.store.Tx(ctx, func(q *db.Queries) error {
		owned, err := q.CountOwnedAccounts(ctx, db.CountOwnedAccountsParams{
			OwnerID: sql.NullInt64{Int64: id, Valid: true}, HouseholdID: user.HouseholdID,
		})
		if err != nil {
			return fmt.Errorf("counting the person's accounts: %w", err)
		}
		if owned > 0 {
			return ErrPersonHasAccounts
		}
		n, err := q.DeletePerson(ctx, db.DeletePersonParams{ID: id, HouseholdID: user.HouseholdID})
		if err != nil {
			return fmt.Errorf("removing the person: %w", err)
		}
		if n == 0 {
			return ErrNotFound
		}
		return nil
	})
}

// usernameFree fails when another person, in any household, already logs in with this
// username. self is the person who may keep it (0 for a new one).
func usernameFree(ctx context.Context, q *db.Queries, username sql.NullString, self int64) error {
	if !username.Valid {
		return nil
	}
	other, err := q.GetUserByUsername(ctx, username)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("looking up the username: %w", err)
	}
	if other.ID != self {
		return ErrUsernameTaken
	}
	return nil
}
