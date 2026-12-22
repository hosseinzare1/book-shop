package api

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"bookshop/payment-service/internal/observability"
	"bookshop/payment-service/internal/simulation"
	"bookshop/payment-service/internal/store"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
)

func TestAdminSimulationAuth(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	now := time.Now()
	router, _ := Router(Handler{Key: &key.PublicKey, Defaults: simulation.Config{Mode: "normal"}}, func(context.Context) error { return nil }, observability.New())
	token := func(role string) string {
		claims := jwt.MapClaims{"sub": uuid.NewString(), "role": role, "iss": "bookshop-user-service", "aud": "bookshop", "exp": now.Add(time.Minute).Unix(), "email": "test@example.com", "name": "Test"}
		raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(key)
		require.NoError(t, err)
		return "Bearer " + raw
	}
	for _, tc := range []struct {
		name, method, auth string
		code               int
		contains           string
	}{
		{"get missing", http.MethodGet, "", 401, "unauthorized"},
		{"put missing", http.MethodPut, "", 401, "unauthorized"},
		{"get customer", http.MethodGet, token("customer"), 403, "forbidden"},
		{"put customer", http.MethodPut, token("customer"), 403, "forbidden"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, "/admin/simulation", bytes.NewReader([]byte(`{"mode":"down"}`)))
			req.Header.Set("Authorization", tc.auth)
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("X-Request-ID", "sim-auth")
			w := httptest.NewRecorder()
			router.ServeHTTP(w, req)
			require.Equal(t, tc.code, w.Code, w.Body.String())
			require.Contains(t, w.Header().Get("Content-Type"), "application/problem+json")
			require.Contains(t, w.Body.String(), tc.contains)
			require.Contains(t, w.Body.String(), `"requestId":"sim-auth"`)
		})
	}
}

func TestAdminSimulation(t *testing.T) {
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
	defaults := simulation.Config{Mode: "normal", FailureRate: 0.25, LatencyMs: 10, JitterMs: 5}
	handler := Handler{Queries: store.New(pool), Defaults: defaults, Key: &key.PublicKey}
	router, _ := Router(handler, pool.Ping, observability.New())
	now := time.Now()
	token := func(id uuid.UUID, role string) string {
		claims := jwt.MapClaims{"sub": id.String(), "role": role, "iss": "bookshop-user-service", "aud": "bookshop", "exp": now.Add(time.Minute).Unix(), "email": "test@example.com", "name": "Test"}
		raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(key)
		require.NoError(t, err)
		return "Bearer " + raw
	}
	admin := token(uuid.New(), "admin")
	call := func(method, auth, body string) *httptest.ResponseRecorder {
		var r *http.Request
		if body == "" {
			r = httptest.NewRequest(method, "/admin/simulation", nil)
		} else {
			r = httptest.NewRequest(method, "/admin/simulation", bytes.NewReader([]byte(body)))
			r.Header.Set("Content-Type", "application/json")
		}
		r.Header.Set("Authorization", auth)
		r.Header.Set("X-Request-ID", "sim-id")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}

	t.Run("defaults from environment", func(t *testing.T) {
		w := call(http.MethodGet, admin, "")
		require.Equal(t, 200, w.Code, w.Body.String())
		require.JSONEq(t, `{"mode":"normal","failureRate":0.25,"latencyMs":10,"jitterMs":5,"source":"env","updatedAt":null}`, w.Body.String())
		fallback := simulation.Config{Mode: "always_fail"}
		cfg, err := store.New(pool).SimulationDefaults(ctx, fallback)
		require.NoError(t, err)
		require.Equal(t, fallback, cfg)
	})

	t.Run("put down and persist", func(t *testing.T) {
		w := call(http.MethodPut, admin, `{"mode":"down"}`)
		require.Equal(t, 200, w.Code, w.Body.String())
		var got SimulationView
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &got))
		require.Equal(t, "down", got.Mode)
		require.Equal(t, "admin", got.Source)
		require.Zero(t, got.FailureRate)
		require.NotNil(t, got.UpdatedAt)
		cfg, err := store.New(pool).SimulationDefaults(ctx, defaults)
		require.NoError(t, err)
		require.Equal(t, "down", cfg.Mode)
	})

	t.Run("survives new handler", func(t *testing.T) {
		restarted, _ := Router(Handler{Queries: store.New(pool), Defaults: defaults, Key: &key.PublicKey}, pool.Ping, observability.New())
		req := httptest.NewRequest(http.MethodGet, "/admin/simulation", nil)
		req.Header.Set("Authorization", admin)
		w := httptest.NewRecorder()
		restarted.ServeHTTP(w, req)
		require.Equal(t, 200, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), `"mode":"down"`)
		require.Contains(t, w.Body.String(), `"source":"admin"`)
	})

	t.Run("put flaky and restore normal", func(t *testing.T) {
		w := call(http.MethodPut, admin, `{"mode":"flaky","failureRate":0.5,"latencyMs":200,"jitterMs":100}`)
		require.Equal(t, 200, w.Code, w.Body.String())
		cfg, err := store.New(pool).SimulationDefaults(ctx, defaults)
		require.NoError(t, err)
		require.Equal(t, simulation.Config{Mode: "flaky", FailureRate: 0.5, LatencyMs: 200, JitterMs: 100}, cfg)
		w = call(http.MethodPut, admin, `{"mode":"normal"}`)
		require.Equal(t, 200, w.Code, w.Body.String())
		cfg, err = store.New(pool).SimulationDefaults(ctx, defaults)
		require.NoError(t, err)
		require.Equal(t, simulation.Config{Mode: "normal"}, cfg)
	})

	t.Run("invalid values", func(t *testing.T) {
		customer := token(uuid.New(), "customer")
		for _, tc := range []struct {
			name, auth, body string
			code             int
			slug             string
			field, fieldCode string
		}{
			{"unknown mode", admin, `{"mode":"sideways"}`, 422, "validation-error", "mode", "invalid_value"},
			{"missing mode", admin, `{}`, 422, "validation-error", "mode", "required"},
			{"rate too large", admin, `{"mode":"flaky","failureRate":1.1}`, 422, "validation-error", "failureRate", "too_large"},
			{"latency too large", admin, `{"mode":"normal","latencyMs":10001}`, 422, "validation-error", "latencyMs", "too_large"},
			{"jitter too small", admin, `{"mode":"normal","jitterMs":-1}`, 422, "validation-error", "jitterMs", "too_small"},
			{"not json", admin, `not-json`, 400, "malformed-request", "", ""},
			{"wrong type", admin, `{"mode":5}`, 400, "malformed-request", "", ""},
			{"customer is refused before validation", customer, `{"mode":"sideways"}`, 403, "forbidden", "", ""},
		} {
			t.Run(tc.name, func(t *testing.T) {
				w := call(http.MethodPut, tc.auth, tc.body)
				require.Equal(t, tc.code, w.Code, w.Body.String())
				require.Contains(t, w.Header().Get("Content-Type"), "application/problem+json")
				var got Problem
				require.NoError(t, json.Unmarshal(w.Body.Bytes(), &got))
				require.Equal(t, "https://bookshop.example/problems/"+tc.slug, got.Type)
				require.Equal(t, "/admin/simulation", got.Instance)
				require.Equal(t, "sim-id", got.RequestID)
				if tc.field == "" {
					require.Empty(t, got.Errors)
					return
				}
				require.Len(t, got.Errors, 1)
				require.Equal(t, tc.field, got.Errors[0].Field)
				require.Equal(t, tc.fieldCode, got.Errors[0].Code)
			})
		}
	})

	t.Run("concurrent puts", func(t *testing.T) {
		var wg sync.WaitGroup
		codes := make(chan int, 16)
		for i := range 16 {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				mode := "normal"
				if i%2 == 0 {
					mode = "down"
				}
				w := call(http.MethodPut, admin, `{"mode":"`+mode+`"}`)
				codes <- w.Code
			}(i)
		}
		wg.Wait()
		close(codes)
		for code := range codes {
			require.Equal(t, 200, code)
		}
		w := call(http.MethodGet, admin, "")
		require.Equal(t, 200, w.Code, w.Body.String())
		require.Contains(t, w.Body.String(), `"source":"admin"`)
	})
}

func TestSimulationErrors(t *testing.T) {
	require.Empty(t, simulationErrors(simulation.Config{Mode: "normal"}))

	got := simulationErrors(simulation.Config{
		Mode:        "sideways",
		FailureRate: 1.2,
		LatencyMs:   -1,
		JitterMs:    5001,
	})

	require.Equal(t, []FieldError{
		{"mode", "invalid_value", "must be one of normal, always_fail, timeout, flaky, down"},
		{"failureRate", "invalid_value", "must be between 0 and 1"},
		{"latencyMs", "invalid_value", "must be an integer from 0 to 10000"},
		{"jitterMs", "invalid_value", "must be an integer from 0 to 5000"},
	}, got)
}
