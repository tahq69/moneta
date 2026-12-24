// Package enablebanking talks to Enable Banking (spec §8.5), the licensed company through
// which a person reads their own bank accounts. It only ever asks to read.
package enablebanking

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// DefaultBase is where Enable Banking answers.
const DefaultBase = "https://api.enablebanking.com"

const (
	tokenLife = time.Hour
	// A reading of years of payments stays far below these.
	maxAnswer = 16 << 20
	maxPages  = 500
)

// Client asks with the application of one person.
type Client struct {
	Base  string
	AppID string
	Key   *rsa.PrivateKey
	HTTP  *http.Client
	Now   func() time.Time
}

// ParseKey reads the key file Enable Banking gives at registration.
func ParseKey(file []byte) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode(file)
	if block == nil {
		return nil, errors.New("not a PEM file")
	}
	if key, err := x509.ParsePKCS1PrivateKey(block.Bytes); err == nil {
		return key, nil
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("reading the key: %w", err)
	}
	key, ok := parsed.(*rsa.PrivateKey)
	if !ok {
		return nil, errors.New("not an RSA key")
	}
	return key, nil
}

// Error is what Enable Banking answered instead of what was asked.
type Error struct {
	Status int
	Code   string
	// What Enable Banking says about the code: its own words, for the log.
	Message string
}

func (e *Error) Error() string {
	return strings.TrimSpace(fmt.Sprintf("enable banking: %d %s %s", e.Status, e.Code, e.Message))
}

// Ended reports that the bank's permission is over and people have to log in again.
func (e *Error) Ended() bool {
	switch e.Code {
	case "EXPIRED_SESSION", "REVOKED_SESSION", "CLOSED_SESSION", "SESSION_DOES_NOT_EXIST", "WRONG_SESSION_STATUS":
		return true
	}
	return false
}

// Limit reports that the bank answers no more today.
func (e *Error) Limit() bool {
	return e.Code == "ASPSP_RATE_LIMIT_EXCEEDED" || e.Status == http.StatusTooManyRequests
}

// Refused reports that the application or its key is not accepted.
func (e *Error) Refused() bool {
	return !e.Ended() && (e.Status == http.StatusUnauthorized || e.Status == http.StatusForbidden)
}

// token is the short-lived JWT every request carries.
func (c *Client) token() (string, error) {
	now := c.Now().Unix()
	part := func(v any) string {
		b, _ := json.Marshal(v) // maps of strings and numbers cannot fail
		return base64.RawURLEncoding.EncodeToString(b)
	}
	signed := part(map[string]any{"typ": "JWT", "alg": "RS256", "kid": c.AppID}) + "." +
		part(map[string]any{"iss": "enablebanking.com", "aud": "api.enablebanking.com", "iat": now, "exp": now + int64(tokenLife.Seconds())})
	sum := sha256.Sum256([]byte(signed))
	signature, err := rsa.SignPKCS1v15(rand.Reader, c.Key, crypto.SHA256, sum[:])
	if err != nil {
		return "", fmt.Errorf("signing: %w", err)
	}
	return signed + "." + base64.RawURLEncoding.EncodeToString(signature), nil
}

func (c *Client) call(ctx context.Context, method, path string, query url.Values, body, out any) error {
	var content io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return fmt.Errorf("writing the request: %w", err)
		}
		content = bytes.NewReader(b)
	}
	address := strings.TrimSuffix(c.Base, "/") + path
	if len(query) > 0 {
		address += "?" + query.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, method, address, content)
	if err != nil {
		return fmt.Errorf("making the request: %w", err)
	}
	token, err := c.token()
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return fmt.Errorf("asking Enable Banking: %w", err)
	}
	defer func() { _ = res.Body.Close() }()
	answer := io.LimitReader(res.Body, maxAnswer)
	if res.StatusCode >= 300 {
		var problem struct {
			Error   string `json:"error"`
			Message string `json:"message"`
		}
		_ = json.NewDecoder(answer).Decode(&problem) // the status alone says enough when there is no body
		return &Error{Status: res.StatusCode, Code: problem.Error, Message: problem.Message}
	}
	if out == nil {
		return nil
	}
	if err := json.NewDecoder(answer).Decode(out); err != nil {
		return &Error{Status: res.StatusCode, Code: "UNREADABLE_ANSWER", Message: fmt.Sprintf("%T", err)}
	}
	return nil
}

// Bank is a bank that can be connected (an "ASPSP").
type Bank struct {
	Name    string `json:"name"`
	Country string `json:"country"`
	Logo    string `json:"logo"`
	Beta    bool   `json:"beta"`
	// Seconds the bank's permission can last at most.
	MaxConsent int64 `json:"maximum_consent_validity"`
}

// Banks lists the banks of a country for private people.
func (c *Client) Banks(ctx context.Context, country string) ([]Bank, error) {
	var out struct {
		Banks []Bank `json:"aspsps"`
	}
	err := c.call(ctx, http.MethodGet, "/aspsps", url.Values{"country": {country}, "psu_type": {"personal"}}, nil, &out)
	return out.Banks, err
}

// Login is what a bank login is asked for.
type Login struct {
	Bank, Country      string
	State, RedirectURL string
	ValidUntil         time.Time
	Language           string
}

// StartLogin returns the page of the bank where the person agrees.
func (c *Client) StartLogin(ctx context.Context, in Login) (string, error) {
	body := map[string]any{
		"access":       map[string]any{"valid_until": in.ValidUntil.UTC().Format(time.RFC3339), "balances": true, "transactions": true},
		"aspsp":        map[string]any{"name": in.Bank, "country": in.Country},
		"state":        in.State,
		"redirect_url": in.RedirectURL,
		"psu_type":     "personal",
		"language":     in.Language,
	}
	var out struct {
		URL string `json:"url"`
	}
	err := c.call(ctx, http.MethodPost, "/auth", nil, body, &out)
	return out.URL, err
}

// Account is an account at the bank.
type Account struct {
	// UID is what balances and payments are asked with; it lasts as long as the session.
	UID string `json:"uid"`
	// Hash stays the same when the person logs in again.
	Hash string `json:"identification_hash"`
	ID   struct {
		IBAN string `json:"iban"`
	} `json:"account_id"`
	Name     string `json:"name"`
	Product  string `json:"product"`
	Currency string `json:"currency"`
}

// Session is an agreed login.
type Session struct {
	ID       string    `json:"session_id"`
	Accounts []Account `json:"accounts"`
	Access   struct {
		ValidUntil time.Time `json:"valid_until"`
	} `json:"access"`
}

// NewSession turns the code the bank sent back into a session.
func (c *Client) NewSession(ctx context.Context, code string) (Session, error) {
	var out Session
	err := c.call(ctx, http.MethodPost, "/sessions", nil, map[string]string{"code": code}, &out)
	return out, err
}

// EndSession takes the permission back.
func (c *Client) EndSession(ctx context.Context, id string) error {
	return c.call(ctx, http.MethodDelete, "/sessions/"+url.PathEscape(id), nil, nil, nil)
}

// Amount is money as the bank writes it: "12.30", never negative in payments.
type Amount struct {
	Currency string `json:"currency"`
	Amount   string `json:"amount"`
}

// Balance is one of the balances of an account.
type Balance struct {
	Type   string `json:"balance_type"`
	Amount Amount `json:"balance_amount"`
}

// Balances lists the balances of an account.
func (c *Client) Balances(ctx context.Context, uid string) ([]Balance, error) {
	var out struct {
		Balances []Balance `json:"balances"`
	}
	err := c.call(ctx, http.MethodGet, "/accounts/"+url.PathEscape(uid)+"/balances", nil, nil, &out)
	return out.Balances, err
}

// Party is the other side of a payment.
type Party struct {
	Name string `json:"name"`
}

// Payment is one line the bank has of an account.
type Payment struct {
	Reference       string   `json:"entry_reference"`
	Status          string   `json:"status"`
	Direction       string   `json:"credit_debit_indicator"` // CRDT: money in; DBIT: money out
	Amount          Amount   `json:"transaction_amount"`
	BookingDate     string   `json:"booking_date"`
	TransactionDate string   `json:"transaction_date"`
	ValueDate       string   `json:"value_date"`
	Creditor        *Party   `json:"creditor"`
	Debtor          *Party   `json:"debtor"`
	Remittance      []string `json:"remittance_information"`
	Number          string   `json:"reference_number"`
}

// Payments lists the booked payments of an account from a day on. With longest, the bank gives
// as much as it has instead of refusing a day that is too long ago.
func (c *Client) Payments(ctx context.Context, uid, from string, longest bool) ([]Payment, error) {
	query := url.Values{"date_from": {from}, "transaction_status": {"BOOK"}}
	if longest {
		query.Set("strategy", "longest")
	}
	var all []Payment
	for range maxPages {
		var page struct {
			Payments []Payment `json:"transactions"`
			Next     string    `json:"continuation_key"`
		}
		if err := c.call(ctx, http.MethodGet, "/accounts/"+url.PathEscape(uid)+"/transactions", query, nil, &page); err != nil {
			return nil, err
		}
		all = append(all, page.Payments...)
		if page.Next == "" {
			return all, nil
		}
		query.Set("continuation_key", page.Next)
	}
	return nil, errors.New("enable banking: the pages of payments do not end")
}
