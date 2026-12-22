package api

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"bookshop/payment-service/internal/observability"
	"bookshop/payment-service/internal/store"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
)

func TestListPaymentsAuth(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	now := time.Now()
	router, _ := Router(Handler{Key: &key.PublicKey}, func(context.Context) error { return nil }, observability.New())
	token := func(role string) string {
		claims := jwt.MapClaims{"sub": uuid.NewString(), "role": role, "iss": "bookshop-user-service", "aud": "bookshop", "exp": now.Add(time.Minute).Unix(), "email": "test@example.com", "name": "Test"}
		raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(key)
		require.NoError(t, err)
		return "Bearer " + raw
	}
	valid := token("customer")
	for _, tc := range []struct {
		name, path, auth string
		code             int
		contains         string
	}{
		{"missing", "/payments?orderId=" + uuid.NewString(), "", 401, "unauthorized"},
		{"invalid", "/payments?orderId=abc", valid, 422, "invalid_format"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.path, nil)
			req.Header.Set("Authorization", tc.auth)
			req.Header.Set("X-Request-ID", "list-id")
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			require.Equal(t, tc.code, w.Code, w.Body.String())
			require.Contains(t, w.Header().Get("Content-Type"), "application/problem+json")
			require.Contains(t, w.Body.String(), tc.contains)
			require.Contains(t, w.Body.String(), `"requestId":"list-id"`)
		})
	}
}

func TestListPayments(t *testing.T) {
	ctx := t.Context()
	db, err := postgres.Run(ctx, "postgres:18.7-alpine", postgres.BasicWaitStrategies())
	require.NoError(t, err)
	defer func() { require.NoError(t, db.Terminate(context.Background())) }()
	url, err := db.ConnectionString(ctx, "sslmode=disable")
	require.NoError(t, err)
	require.NoError(t, store.Migrate(ctx, url))
	pool, err := pgxpool.New(ctx, url)
	require.NoError(t, err)
	defer pool.Close()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	router, _ := Router(Handler{Queries: store.New(pool), Key: &key.PublicKey}, pool.Ping, observability.New())
	now := time.Now()
	token := func(id uuid.UUID, role string) string {
		claims := jwt.MapClaims{"sub": id.String(), "role": role, "iss": "bookshop-user-service", "aud": "bookshop", "exp": now.Add(time.Minute).Unix(), "email": "test@example.com", "name": "Test"}
		raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(key)
		require.NoError(t, err)
		return "Bearer " + raw
	}
	owner := uuid.New()
	order := uuid.New()
	_, err = store.New(pool).CreatePayment(ctx, store.CreatePaymentParams{
		OrderID: order, UserID: owner, IdempotencyKey: uuid.NewString(), RequestHash: strings.Repeat("a", 64),
		AmountMinor: 4500000, CardLast4: "4242",
	})
	require.NoError(t, err)
	_, err = store.New(pool).CreatePayment(ctx, store.CreatePaymentParams{
		OrderID: order, UserID: owner, IdempotencyKey: uuid.NewString(), RequestHash: strings.Repeat("b", 64),
		AmountMinor: 1000, CardLast4: "0002",
	})
	require.NoError(t, err)
	path := "/payments?orderId=" + order.String()
	for _, tc := range []struct {
		name, path, auth string
		code             int
		contains         string
	}{
		{"owner", path, token(owner, "customer"), 200, `"cardLast4":"4242"`},
		{"admin", path, token(uuid.New(), "admin"), 200, `"items"`},
		{"other", path, token(uuid.New(), "customer"), 404, "not-found"},
		{"unknown as customer", "/payments?orderId=" + uuid.NewString(), token(owner, "customer"), 404, "not-found"},
		{"unknown as admin", "/payments?orderId=" + uuid.NewString(), token(uuid.New(), "admin"), 200, `"items":[]`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.path, nil)
			req.Header.Set("Authorization", tc.auth)
			req.Header.Set("X-Request-ID", "list-id")
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			require.Equal(t, tc.code, w.Code, w.Body.String())
			require.Contains(t, w.Body.String(), tc.contains)
			if tc.code >= 400 {
				require.Contains(t, w.Header().Get("Content-Type"), "application/problem+json")
			}
		})
	}
}
