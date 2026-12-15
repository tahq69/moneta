// Package session keeps logins in the database behind a random cookie.
package session

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"moneta/internal/store/db"

	"github.com/alexedwards/scs/v2"
)

const lifetime = 30 * 24 * time.Hour

const (
	keyUser      = "user_id"
	keyHousehold = "household_id"
	keyVersion   = "session_version"
)

// Manager starts, reads and ends logins.
type Manager struct {
	scs   *scs.SessionManager
	store *dbStore
}

// New creates a manager. secret is the data folder's session secret.
func New(q *db.Queries, secret []byte) *Manager {
	store := &dbStore{q: q, secret: secret, now: time.Now}
	m := scs.New()
	m.Store = store
	m.Lifetime = lifetime
	m.Cookie.Name = "moneta_session"
	m.Cookie.HttpOnly = true
	m.Cookie.SameSite = http.SameSiteLaxMode
	// Not Secure: the app runs on plain http://127.0.0.1 and, later, the home network.
	return &Manager{scs: m, store: store}
}

// Middleware loads the session of a request and saves it afterwards.
func (m *Manager) Middleware(next http.Handler) http.Handler { return m.scs.LoadAndSave(next) }

// Start logs the user in on this browser.
func (m *Manager) Start(ctx context.Context, user db.User) error {
	if err := m.store.q.DeleteExpiredSessions(ctx, m.store.now().Unix()); err != nil {
		return fmt.Errorf("removing old sessions: %w", err)
	}
	if err := m.scs.RenewToken(ctx); err != nil { // against session fixation
		return fmt.Errorf("starting a session: %w", err)
	}
	m.scs.Put(ctx, keyUser, user.ID)
	m.scs.Put(ctx, keyHousehold, user.HouseholdID)
	m.scs.Put(ctx, keyVersion, user.SessionVersion)
	return nil
}

// End logs the user out on this browser.
func (m *Manager) End(ctx context.Context) error {
	if err := m.scs.Destroy(ctx); err != nil {
		return fmt.Errorf("ending the session: %w", err)
	}
	return nil
}

// Current returns what Start stored; ok is false when nobody is logged in.
func (m *Manager) Current(ctx context.Context) (userID, householdID, version int64, ok bool) {
	userID = m.scs.GetInt64(ctx, keyUser)
	return userID, m.scs.GetInt64(ctx, keyHousehold), m.scs.GetInt64(ctx, keyVersion), userID != 0
}

// dbStore implements scs.Store. It saves an HMAC of the token instead of the token, so
// a copied database or backup cannot be used to take over a login.
type dbStore struct {
	q      *db.Queries
	secret []byte
	now    func() time.Time
}

func (s *dbStore) hash(token string) []byte {
	mac := hmac.New(sha256.New, s.secret)
	mac.Write([]byte(token))
	return mac.Sum(nil)
}

func (s *dbStore) Find(token string) ([]byte, bool, error) {
	data, err := s.q.GetSession(context.Background(), db.GetSessionParams{
		TokenHash: s.hash(token), ExpiresAt: s.now().Unix(),
	})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, nil
	}
	return data, err == nil, err
}

func (s *dbStore) Commit(token string, data []byte, expiry time.Time) error {
	return s.q.SaveSession(context.Background(), db.SaveSessionParams{
		TokenHash: s.hash(token), Data: data, ExpiresAt: expiry.Unix(),
	})
}

func (s *dbStore) Delete(token string) error {
	return s.q.DeleteSession(context.Background(), s.hash(token))
}
