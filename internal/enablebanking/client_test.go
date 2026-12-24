package enablebanking

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func testClient(t *testing.T, handle http.HandlerFunc) *Client {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handle)
	t.Cleanup(server.Close)
	return &Client{Base: server.URL, AppID: "app", Key: key, HTTP: server.Client(), Now: time.Now}
}

func TestTokenIsSignedWithTheKey(t *testing.T) {
	var header string
	c := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		header = r.Header.Get("Authorization")
		_, _ = w.Write([]byte(`{"aspsps":[{"name":"Test Bank","country":"LV"}]}`))
	})
	banks, err := c.Banks(t.Context(), "LV")
	if err != nil || len(banks) != 1 || banks[0].Name != "Test Bank" {
		t.Fatalf("banks = %v, %v", banks, err)
	}
	parts := strings.Split(strings.TrimPrefix(header, "Bearer "), ".")
	if len(parts) != 3 {
		t.Fatalf("not a JWT: %q", header)
	}
	signature, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if err := rsa.VerifyPKCS1v15(&c.Key.PublicKey, crypto.SHA256, sum[:], signature); err != nil {
		t.Fatal(err)
	}
}

func TestPaymentsReadsAllPages(t *testing.T) {
	c := testClient(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("continuation_key") == "" {
			_, _ = w.Write([]byte(`{"transactions":[{"entry_reference":"a"}],"continuation_key":"next"}`))
			return
		}
		_, _ = w.Write([]byte(`{"transactions":[{"entry_reference":"b"}],"continuation_key":null}`))
	})
	got, err := c.Payments(t.Context(), "uid", "2026-01-01", false)
	if err != nil || len(got) != 2 || got[1].Reference != "b" {
		t.Fatalf("payments = %v, %v", got, err)
	}
}

func TestErrorsSayWhatToDo(t *testing.T) {
	for _, tc := range []struct {
		status                int
		code                  string
		ended, limit, refused bool
	}{
		{401, "EXPIRED_SESSION", true, false, false},
		{429, "ASPSP_RATE_LIMIT_EXCEEDED", false, true, false},
		{401, "", false, false, true},
		{500, "ASPSP_ERROR", false, false, false},
	} {
		c := testClient(t, func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(tc.status)
			_, _ = w.Write([]byte(`{"error":"` + tc.code + `"}`))
		})
		_, err := c.Balances(t.Context(), "uid")
		var e *Error
		if !errors.As(err, &e) || e.Ended() != tc.ended || e.Limit() != tc.limit || e.Refused() != tc.refused {
			t.Errorf("%d %s: %v", tc.status, tc.code, err)
		}
	}
}

func TestParseKey(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	pkcs8, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	file := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: pkcs8})
	if got, err := ParseKey(file); err != nil || !got.Equal(key) {
		t.Fatalf("ParseKey: %v", err)
	}
	if _, err := ParseKey([]byte("hello")); err == nil {
		t.Fatal("a text file is not a key")
	}
}
