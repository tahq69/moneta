// banks.go is the bank connection (spec section 8.5): each person's own access to Enable
// Banking, the logins at banks, which of their accounts is read into which account of
// Moneta, and the readings. New payments go in the way those of a statement do (addBatch).
package service

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"moneta/internal/enablebanking"
	"moneta/internal/store"
	"moneta/internal/store/db"
)

// BankReturnPage is the small page that sends the browser from the bank back to Moneta
// (pages/bank). Each person registers this address at Enable Banking, so it never changes.
const BankReturnPage = "https://tahq69.github.io/moneta/bank/"

const (
	bankCountry = "LV"
	// MaxKeyBytes is far above the size of a key file.
	MaxKeyBytes = 64 << 10
	// A reading starts this long before the last day that is in Moneta: banks book late.
	bankOverlapDays = 7
	// How much is asked for an account without payments; the bank gives what it has.
	bankHistoryDays = 730
	bankLoginLasts  = time.Hour
	bankReadEvery   = 20 * time.Hour
	// The longest a bank's permission is asked for (the law allows 180 days).
	bankConsent = 180 * 24 * time.Hour
)

// Why the last reading of an account failed.
const (
	BankEnded  = "ended"
	BankLimit  = "limit"
	BankKey    = "key"
	BankFailed = "failed"
)

// The banks that somebody has tried with Moneta; the others say that nobody has.
var triedBanks = []string{"Swedbank", "Revolut"}

// Swedbank often gives no name for a card payment: it is at the end of the description.
var cardPayment = regexp.MustCompile(`^PIRKUMS .*\(\d+\)\s*(.+)$`)

// Banks reads the accounts people connected.
type Banks struct {
	store *store.Store
	keys  BankKeys
	// Where Enable Banking answers.
	base string
	http *http.Client
	now  func() time.Time

	// One reading at a time: "Update now" must not run beside the daily one.
	reading sync.Mutex

	mu     sync.Mutex
	logins map[string]bankLogin // by state
}

// BankKeys keeps the key files of people safe, outside the database (spec section 8.5).
type BankKeys interface {
	Save(userID int64, key []byte) error
	// Load returns fs.ErrNotExist when there is none.
	Load(userID int64) ([]byte, error)
	Delete(userID int64) error
}

type bankLogin struct {
	user    int64
	bank    string
	expires time.Time
}

// NewBanks makes the service. base is where Enable Banking answers.
func NewBanks(s *store.Store, keys BankKeys, base string) *Banks {
	return &Banks{
		store: s, keys: keys, base: base, now: time.Now,
		http: &http.Client{Timeout: time.Minute}, logins: map[string]bankLogin{},
	}
}

// BankAccount is an account at a bank, as the settings show it.
type BankAccount struct {
	db.BankAccount
	// The account in Moneta with this account number, for one that is not matched yet.
	Suggested int64
}

// BankConnection is an agreed login of a person at a bank.
type BankConnection struct {
	db.ListBankConnectionsRow
	Own      bool
	Ended    bool
	DaysLeft int
	Accounts []BankAccount
}

// BankOverview is what the page of bank connections shows.
type BankOverview struct {
	// The application of the person who asks; "" until they added one.
	AppID string
	// The key is in Moneta but cannot be read: the data came from another computer.
	KeyLost     bool
	ReturnPage  string
	Connections []BankConnection
	// Payments the bank has that look like ones in Moneta: somebody has to say.
	Held []db.BankHeld
}

// Overview lists the connections of the household.
func (s *Banks) Overview(ctx context.Context, user db.User) (BankOverview, error) {
	out := BankOverview{ReturnPage: BankReturnPage}
	err := s.store.Tx(ctx, func(q *db.Queries) error {
		access, err := q.GetBankAccess(ctx, db.GetBankAccessParams{UserID: user.ID, HouseholdID: user.HouseholdID})
		switch {
		case errors.Is(err, sql.ErrNoRows):
		case err != nil:
			return fmt.Errorf("getting the bank access: %w", err)
		default:
			out.AppID = access.AppID
			_, err := s.key(user.ID, access.AppID)
			out.KeyLost = err != nil
		}
		connections, err := q.ListBankConnections(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing bank connections: %w", err)
		}
		accounts, err := q.ListBankAccounts(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing bank accounts: %w", err)
		}
		for _, c := range connections {
			view := BankConnection{ListBankConnectionsRow: c, Own: c.UserID == user.ID}
			view.DaysLeft, view.Ended = s.left(c.ValidUntil)
			for _, a := range accounts {
				if a.ConnectionID != c.ID {
					continue
				}
				if a.Problem == BankEnded {
					view.Ended = true
				}
				account := BankAccount{BankAccount: a}
				if !a.AccountID.Valid && a.Iban != "" {
					id, err := q.GetStatementKeyAccount(ctx, db.GetStatementKeyAccountParams{HouseholdID: user.HouseholdID, Key: statementKey(a.Iban)})
					if err != nil && !errors.Is(err, sql.ErrNoRows) {
						return fmt.Errorf("finding account by key: %w", err)
					}
					account.Suggested = id
				}
				view.Accounts = append(view.Accounts, account)
			}
			out.Connections = append(out.Connections, view)
		}
		held, err := q.ListHeldBankPayments(ctx, user.HouseholdID)
		if err != nil {
			return fmt.Errorf("listing held payments: %w", err)
		}
		out.Held = slices.DeleteFunc(held, func(h db.BankHeld) bool { return h.LeftOut })
		return nil
	})
	return out, err
}

// left says how many days a permission still lasts, and whether it is over.
func (s *Banks) left(validUntil string) (int, bool) {
	until, err := time.Parse(time.RFC3339, validUntil)
	if err != nil || !until.After(s.now()) {
		return 0, true
	}
	return int(until.Sub(s.now()).Hours() / 24), false
}

// key reads the key of a person. It is kept with the application it belongs to, so the key
// of another person or of older data is never used.
func (s *Banks) key(userID int64, appID string) ([]byte, error) {
	saved, err := s.keys.Load(userID)
	if err != nil {
		return nil, err
	}
	key, ok := strings.CutPrefix(string(saved), appID+"\n")
	if !ok {
		return nil, errors.New("the key is of another application")
	}
	return []byte(key), nil
}

// client talks to Enable Banking with the application of a person.
func (s *Banks) client(ctx context.Context, householdID, userID int64) (*enablebanking.Client, error) {
	access, err := s.store.GetBankAccess(ctx, db.GetBankAccessParams{UserID: userID, HouseholdID: householdID})
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNoBankKey
	}
	if err != nil {
		return nil, fmt.Errorf("getting the bank access: %w", err)
	}
	pem, err := s.key(userID, access.AppID)
	if err != nil {
		return nil, ErrNoBankKey
	}
	key, err := enablebanking.ParseKey(pem)
	if err != nil {
		return nil, ErrNoBankKey
	}
	return &enablebanking.Client{Base: s.base, AppID: access.AppID, Key: key, HTTP: s.http, Now: s.now}, nil
}

var appIDs = regexp.MustCompile(`[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}`)

// SaveKey adds the application of a person: its id and the key file, which Enable Banking
// names after the id. Both are tried before they are kept.
func (s *Banks) SaveKey(ctx context.Context, user db.User, appID, fileName string, file []byte) error {
	appID = strings.TrimSpace(appID)
	if appID == "" {
		appID = appIDs.FindString(fileName)
	}
	key, err := enablebanking.ParseKey(file)
	if err != nil || len(appID) != 36 || !appIDs.MatchString(appID) {
		return ErrBankKey
	}
	client := &enablebanking.Client{Base: s.base, AppID: appID, Key: key, HTTP: s.http, Now: s.now}
	if _, err := client.Banks(ctx, bankCountry); err != nil {
		return bankError(err)
	}
	if err := s.keys.Save(user.ID, append([]byte(appID+"\n"), file...)); err != nil {
		return fmt.Errorf("keeping the key: %w", err)
	}
	if err := s.store.SetBankAccess(ctx, db.SetBankAccessParams{UserID: user.ID, HouseholdID: user.HouseholdID, AppID: appID}); err != nil {
		return fmt.Errorf("saving the bank access: %w", err)
	}
	return nil
}

// DeleteKey ends the person's connections and forgets their key.
func (s *Banks) DeleteKey(ctx context.Context, user db.User) error {
	connections, err := s.store.ListBankConnections(ctx, user.HouseholdID)
	if err != nil {
		return fmt.Errorf("listing bank connections: %w", err)
	}
	for _, c := range connections {
		if c.UserID == user.ID {
			if err := s.Disconnect(ctx, user, c.ID); err != nil {
				return err
			}
		}
	}
	if err := s.store.DeleteBankAccess(ctx, db.DeleteBankAccessParams{UserID: user.ID, HouseholdID: user.HouseholdID}); err != nil {
		return fmt.Errorf("deleting the bank access: %w", err)
	}
	return s.keys.Delete(user.ID)
}

// Forget removes the key file of a person who is no longer there. Their connections are
// gone with them; what the banks agreed to ends by itself.
func (s *Banks) Forget(userID int64) error { return s.keys.Delete(userID) }

// Bank is a bank that can be connected.
type Bank struct {
	Name, Logo string
	// Nobody has tried it with Moneta.
	Untried bool
}

// List returns the banks Enable Banking has for Latvia.
func (s *Banks) List(ctx context.Context, user db.User) ([]Bank, error) {
	client, err := s.client(ctx, user.HouseholdID, user.ID)
	if err != nil {
		return nil, err
	}
	banks, err := client.Banks(ctx, bankCountry)
	if err != nil {
		return nil, bankError(err)
	}
	out := make([]Bank, len(banks))
	for i, b := range banks {
		out[i] = Bank{Name: b.Name, Logo: b.Logo, Untried: !slices.Contains(triedBanks, b.Name)}
	}
	return out, nil
}

// The address the browser comes back to: this computer only.
var thisComputer = regexp.MustCompile(`^http://(127\.0\.0\.1|localhost):(\d{1,5})$`)

// StartLogin returns the page of the bank where the person agrees. from is the address
// Moneta is open at, so the browser comes back to the same one, with the same login.
func (s *Banks) StartLogin(ctx context.Context, user db.User, bank, from, language string) (string, error) {
	m := thisComputer.FindStringSubmatch(from)
	if m == nil {
		return "", ErrBankLogin
	}
	client, err := s.client(ctx, user.HouseholdID, user.ID)
	if err != nil {
		return "", err
	}
	banks, err := client.Banks(ctx, bankCountry)
	if err != nil {
		return "", bankError(err)
	}
	i := slices.IndexFunc(banks, func(b enablebanking.Bank) bool { return b.Name == bank })
	if i < 0 {
		return "", ErrNotFound
	}
	lasts := bankConsent
	if most := time.Duration(banks[i].MaxConsent) * time.Second; most > 0 && most < lasts {
		lasts = most
	}
	random := make([]byte, 24)
	if _, err := rand.Read(random); err != nil {
		return "", fmt.Errorf("making the state: %w", err)
	}
	// The return page reads where to go from the start of the state.
	state := m[2] + "." + base64.RawURLEncoding.EncodeToString(random)
	if m[1] == "localhost" {
		state = "l" + state
	}
	address, err := client.StartLogin(ctx, enablebanking.Login{
		Bank: bank, Country: bankCountry, State: state, RedirectURL: BankReturnPage,
		// A minute short of the most, for clocks that differ.
		ValidUntil: s.now().Add(lasts - time.Minute), Language: language,
	})
	if err != nil {
		return "", bankError(err)
	}
	if u, err := url.Parse(address); err != nil || u.Scheme != "https" {
		return "", ErrBankFailed
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for old, l := range s.logins {
		if s.now().After(l.expires) {
			delete(s.logins, old)
		}
	}
	s.logins[state] = bankLogin{user: user.ID, bank: bank, expires: s.now().Add(bankLoginLasts)}
	return address, nil
}

// takeLogin returns a login once, to the person who started it.
func (s *Banks) takeLogin(user db.User, state string) (bankLogin, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	l, ok := s.logins[state]
	if !ok || l.user != user.ID || s.now().After(l.expires) {
		return bankLogin{}, false
	}
	delete(s.logins, state)
	return l, true
}

// FinishLogin turns what the bank sent back into a connection with its accounts.
func (s *Banks) FinishLogin(ctx context.Context, user db.User, state, code string) (int64, error) {
	login, ok := s.takeLogin(user, state)
	if !ok || code == "" {
		return 0, ErrBankLogin
	}
	client, err := s.client(ctx, user.HouseholdID, user.ID)
	if err != nil {
		return 0, err
	}
	session, err := client.NewSession(ctx, code)
	if err != nil {
		return 0, bankError(err)
	}
	if len(session.Accounts) == 0 {
		// The accounts were not linked at Enable Banking first.
		return 0, ErrBankNoAccounts
	}
	var id int64
	err = s.store.Tx(ctx, func(q *db.Queries) error {
		c, err := q.SaveBankConnection(ctx, db.SaveBankConnectionParams{
			HouseholdID: user.HouseholdID, UserID: user.ID, Bank: login.bank,
			SessionID: session.ID, ValidUntil: session.Access.ValidUntil.UTC().Format(time.RFC3339),
		})
		if err != nil {
			return fmt.Errorf("saving the connection: %w", err)
		}
		id = c.ID
		for _, a := range session.Accounts {
			if a.UID == "" {
				continue // the bank does not let it be read
			}
			name := a.Name
			if name == "" {
				name = a.Product
			}
			if err := q.SaveBankAccount(ctx, db.SaveBankAccountParams{
				HouseholdID: user.HouseholdID, ConnectionID: c.ID, Uid: a.UID, Hash: a.Hash,
				Iban: a.ID.IBAN, Name: name, Currency: a.Currency,
			}); err != nil {
				return fmt.Errorf("saving a bank account: %w", err)
			}
		}
		return nil
	})
	return id, err
}

// Disconnect takes the bank's permission back and forgets the connection. The payments stay.
func (s *Banks) Disconnect(ctx context.Context, user db.User, id int64) error {
	c, err := s.ownConnection(ctx, user, id)
	if err != nil {
		return err
	}
	if client, err := s.client(ctx, user.HouseholdID, user.ID); err == nil {
		// The permission ends by itself if this does not work.
		if err := client.EndSession(ctx, c.SessionID); err != nil {
			logBankError("ending a bank session", err)
		}
	}
	if err := s.store.DeleteBankConnection(ctx, db.DeleteBankConnectionParams{ID: id, HouseholdID: user.HouseholdID}); err != nil {
		return fmt.Errorf("deleting the connection: %w", err)
	}
	return nil
}

// ownConnection is a connection of the person who asks: another one of the household cannot
// be changed, only looked at and updated.
func (s *Banks) ownConnection(ctx context.Context, user db.User, id int64) (db.BankConnection, error) {
	c, err := s.store.GetBankConnection(ctx, db.GetBankConnectionParams{ID: id, HouseholdID: user.HouseholdID})
	if errors.Is(err, sql.ErrNoRows) || (err == nil && c.UserID != user.ID) {
		return c, ErrNotFound
	}
	if err != nil {
		return c, fmt.Errorf("getting the connection: %w", err)
	}
	return c, nil
}

func (s *Banks) account(ctx context.Context, householdID, id int64) (db.BankAccount, error) {
	a, err := s.store.GetBankAccount(ctx, db.GetBankAccountParams{ID: id, HouseholdID: householdID})
	if errors.Is(err, sql.ErrNoRows) {
		return a, ErrNotFound
	}
	if err != nil {
		return a, fmt.Errorf("getting the bank account: %w", err)
	}
	return a, nil
}

// ownAccount is an account of a connection of the person who asks.
func (s *Banks) ownAccount(ctx context.Context, user db.User, id int64) (db.BankAccount, error) {
	a, err := s.account(ctx, user.HouseholdID, id)
	if err != nil {
		return a, err
	}
	_, err = s.ownConnection(ctx, user, a.ConnectionID)
	return a, err
}

// Match says which account of Moneta an account of the bank is read into; 0: none.
func (s *Banks) Match(ctx context.Context, user db.User, id, accountID int64) error {
	a, err := s.ownAccount(ctx, user, id)
	if err != nil {
		return err
	}
	if a.AccountID.Int64 == accountID {
		return nil
	}
	return s.store.Tx(ctx, func(q *db.Queries) error {
		if accountID != 0 {
			if err := matchable(ctx, q, user.HouseholdID, accountID); err != nil {
				return err
			}
			if key := statementKey(a.Iban); key != "" {
				if err := q.LearnStatementKey(ctx, db.LearnStatementKeyParams{HouseholdID: user.HouseholdID, AccountID: accountID, Key: key, Shown: a.Iban}); err != nil {
					return fmt.Errorf("learning the statement key: %w", err)
				}
			}
		}
		if err := q.DeleteBankAccountHeld(ctx, db.DeleteBankAccountHeldParams{BankAccountID: id, HouseholdID: user.HouseholdID}); err != nil {
			return fmt.Errorf("forgetting held payments: %w", err)
		}
		if err := q.MatchBankAccount(ctx, db.MatchBankAccountParams{
			AccountID: sql.NullInt64{Int64: accountID, Valid: accountID != 0}, ID: id, HouseholdID: user.HouseholdID,
		}); err != nil {
			return fmt.Errorf("matching the account: %w", err)
		}
		return nil
	})
}

// matchable reports why a bank cannot be read into an account: it keeps cash, or a bank is
// read into it already.
func matchable(ctx context.Context, q *db.Queries, householdID, accountID int64) error {
	account, err := q.GetAccount(ctx, db.GetAccountParams{ID: accountID, HouseholdID: householdID})
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("getting account: %w", err)
	}
	if account.Type == "cash" {
		return ErrStatementIntoCash
	}
	_, err = q.GetBankAccountOf(ctx, db.GetBankAccountOfParams{AccountID: sql.NullInt64{Int64: accountID, Valid: true}, HouseholdID: householdID})
	if err == nil {
		return ErrAccountTaken
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("getting the bank account: %w", err)
	}
	return nil
}

// SetAuto switches the daily update of an account.
func (s *Banks) SetAuto(ctx context.Context, user db.User, id int64, auto bool) error {
	if _, err := s.ownAccount(ctx, user, id); err != nil {
		return err
	}
	if err := s.store.SetBankAccountAuto(ctx, db.SetBankAccountAutoParams{Auto: auto, ID: id, HouseholdID: user.HouseholdID}); err != nil {
		return fmt.Errorf("switching the updates: %w", err)
	}
	return nil
}
