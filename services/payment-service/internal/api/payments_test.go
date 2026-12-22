package api

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"bookshop/payment-service/internal/observability"
	"bookshop/payment-service/internal/store"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

type lookup struct{ p store.Payment }

func (l lookup) Get(_ context.Context, id uuid.UUID) (store.Payment, error) {
	if id != l.p.ID {
		return store.Payment{}, errors.New("private database detail")
	}
	return l.p, nil
}

func TestGetPayment(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	owner := uuid.New()
	now := time.Now()
	p := store.Payment{ID: uuid.New(), UserID: owner, OrderID: uuid.New(), CardLast4: "4242", Method: "card", AmountMinor: 9000000, Currency: "IRR", Status: "REFUNDED", CreatedAt: now, UpdatedAt: now, RefundedAt: &now}
	router, _ := Router(Handler{Payments: lookup{p}, Key: &key.PublicKey}, func(context.Context) error { return nil }, observability.New())
	token := func(id uuid.UUID, role string, ttl time.Duration) string {
		claims := jwt.MapClaims{"sub": id.String(), "role": role, "iss": "bookshop-user-service", "aud": "bookshop", "exp": now.Add(ttl).Unix(), "email": "test@example.com", "name": "Test"}
		raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(key)
		require.NoError(t, err)
		return "Bearer " + raw
	}
	valid := token(owner, "customer", time.Minute)
	path := "/payments/" + p.ID.String()
	for _, tc := range []struct {
		name, path, auth string
		code             int
		contains         string
	}{
		{"owner", path, valid, 200, `"cardLast4":"4242"`},
		{"admin", path, token(uuid.New(), "admin", time.Minute), 200, `"currency":"IRR"`},
		{"other", path, token(uuid.New(), "customer", time.Minute), 404, "not-found"},
		{"invalid", "/payments/abc", valid, 422, "invalid_format"},
		{"missing", path, "", 401, "unauthorized"},
		{"expired", path, token(owner, "customer", -time.Minute), 401, "unauthorized"},
		{"role", path, token(owner, "root", time.Minute), 401, "unauthorized"},
		{"db", "/payments/" + uuid.NewString(), valid, 500, "internal-error"},
		{"unknown", "/missing", "", 404, "not-found"},
		{"live", "/health/live", "", 200, `"ok"`},
		{"ready", "/health/ready", "", 200, `"postgres":"up"`},
		{"metrics", "/metrics", "", 200, "http_requests_total"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.path, nil)
			req.Header.Set("Authorization", tc.auth)
			req.Header.Set("X-Request-ID", "test-id")
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			require.Equal(t, tc.code, w.Code, w.Body.String())
			require.Equal(t, "test-id", w.Header().Get("X-Request-ID"))
			require.Contains(t, w.Body.String(), tc.contains)
			require.NotContains(t, w.Body.String(), "private database detail")
			if tc.code >= 400 {
				require.Contains(t, w.Header().Get("Content-Type"), "application/problem+json")
				require.Contains(t, w.Body.String(), `"requestId":"test-id"`)
			}
		})
	}
}

func TestNotReady(t *testing.T) {
	router, _ := Router(Handler{}, func(context.Context) error { return errors.New("offline") }, observability.New())
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest("GET", "/health/ready", nil))
	require.Equal(t, 503, w.Code)
	require.JSONEq(t, `{"status":"down","checks":{"postgres":"down"}}`, w.Body.String())
}

func TestProblemError(t *testing.T) {
	p := newProblem(401, "unauthorized", "/payments", "req-1")
	require.Equal(t, "Unauthorized", p.Error())
	require.Equal(t, 401, p.GetStatus())
	require.Equal(t, "application/problem+json", p.ContentType(""))
}
