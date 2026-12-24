package server

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeKeys stands in for the encrypted key files.
type fakeKeys map[int64][]byte

func (k fakeKeys) Save(id int64, key []byte) error { k[id] = key; return nil }
func (k fakeKeys) Delete(id int64) error           { delete(k, id); return nil }
func (k fakeKeys) Load(id int64) ([]byte, error) {
	if key, ok := k[id]; ok {
		return key, nil
	}
	return nil, fs.ErrNotExist
}

// unreadable as fakeBank.fail: every reading answers with something that is not an answer.
const unreadable = "unreadable"

// fakeBank stands in for Enable Banking: one bank with invented accounts and payments.
type fakeBank struct {
	url  string
	keys fakeKeys

	mu       sync.Mutex
	accounts []obj
	payments map[string][]obj // by account uid
	balance  map[string]string
	fail     string   // the error every reading answers with
	codes    []string // what was sent to be turned into a session
	ended    []string
	state    string
}

func newFakeBank(t *testing.T) *fakeBank {
	b := &fakeBank{keys: fakeKeys{}, payments: map[string][]obj{}, balance: map[string]string{}}
	b.accounts = []obj{{
		"uid": "uid-1", "identification_hash": "hash-1", "currency": "EUR", "name": "Everyday",
		"account_id": obj{"iban": "LV00TEST0000000001234"},
	}}
	server := httptest.NewServer(http.HandlerFunc(b.serve))
	t.Cleanup(server.Close)
	b.url = server.URL
	return b
}

func (b *fakeBank) serve(w http.ResponseWriter, r *http.Request) {
	b.mu.Lock()
	defer b.mu.Unlock()
	answer := func(v any) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(v)
	}
	if !strings.HasPrefix(r.Header.Get("Authorization"), "Bearer ") {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	switch {
	case r.URL.Path == "/aspsps":
		answer(obj{"aspsps": []obj{
			{"name": "Swedbank", "country": "LV", "maximum_consent_validity": 15552000},
			{"name": "Other Bank", "country": "LV"},
		}})
	case r.URL.Path == "/auth":
		var in struct{ State string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		b.state = in.State
		if b.fail != "" {
			w.WriteHeader(http.StatusBadRequest)
			answer(obj{"error": b.fail})
			return
		}
		answer(obj{"url": "https://bank.example/agree"})
	case r.URL.Path == "/sessions" && b.fail != "":
		w.WriteHeader(http.StatusUnprocessableEntity)
		answer(obj{"error": b.fail})
	case r.URL.Path == "/sessions":
		var in struct{ Code string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		b.codes = append(b.codes, in.Code)
		answer(obj{
			"session_id": "session-1", "accounts": b.accounts,
			"access": obj{"valid_until": time.Now().Add(90 * 24 * time.Hour).UTC().Format(time.RFC3339)},
		})
	case r.Method == http.MethodDelete:
		b.ended = append(b.ended, parts[len(parts)-1])
		answer(obj{"message": "OK"})
	case b.fail == unreadable:
		_, _ = w.Write([]byte("<html>not what was asked</html>"))
	case b.fail != "":
		w.WriteHeader(http.StatusUnprocessableEntity)
		answer(obj{"error": b.fail})
	case parts[len(parts)-1] == "transactions":
		answer(obj{"transactions": b.payments[parts[1]]})
	case parts[len(parts)-1] == "balances":
		answer(obj{"balances": []obj{{"balance_type": "CLBD", "balance_amount": obj{"currency": "EUR", "amount": b.balance[parts[1]]}}}})
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

// paid is a booked payment: a negative amount is money out.
func paid(id, date, amount, who, description string) obj {
	direction, side := "CRDT", "debtor"
	if rest, out := strings.CutPrefix(amount, "-"); out {
		direction, side, amount = "DBIT", "creditor", rest
	}
	p := obj{
		"entry_reference": id, "status": "BOOK", "booking_date": date, "credit_debit_indicator": direction,
		"transaction_amount":     obj{"currency": "EUR", "amount": amount},
		"remittance_information": []string{description},
	}
	if who != "" {
		p[side] = obj{"name": who}
	}
	return p
}

// keyFile is a key file as Enable Banking gives it.
func keyFile(t *testing.T) []byte {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})
}
