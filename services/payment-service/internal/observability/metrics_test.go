package observability

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestObservePayment(t *testing.T) {
	m := New()
	require.NotNil(t, m.ObservePayment)
	m.ObservePayment("normal", "SUCCEEDED", "", time.Millisecond)
	m.ObservePayment("normal", "SUCCEEDED", "", 2*time.Millisecond)
	m.ObservePayment("normal", "DECLINED", "card_declined", time.Millisecond)
	m.ObservePayment("down", "FAILED", "simulated_outage", 3*time.Millisecond)
	w := httptest.NewRecorder()
	m.Handler().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	require.Equal(t, 200, w.Code)
	body := w.Body.String()
	require.Contains(t, body, `payments_total{service="payment-service",status="success"} 2`)
	require.Contains(t, body, `payments_total{service="payment-service",status="declined"} 1`)
	require.Contains(t, body, `payments_total{service="payment-service",status="failed"} 1`)
	require.Contains(t, body, `payment_simulated_failures_total{mode="normal",reason="card_declined",service="payment-service"} 1`)
	require.Contains(t, body, `payment_simulated_failures_total{mode="down",reason="simulated_outage",service="payment-service"} 1`)
	require.Contains(t, body, `payment_processing_seconds_bucket{service="payment-service",le="+Inf"} 4`)
	require.Contains(t, body, `payment_processing_seconds_count{service="payment-service"} 4`)
	require.Contains(t, body, `payment_processing_seconds_sum{service="payment-service"}`)
	require.NotContains(t, body, `payments_total{service="payment-service",status="success"} 3`)
	m.ObservePayment("flaky", "FAILED", "", time.Millisecond)
	w = httptest.NewRecorder()
	m.Handler().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	require.Contains(t, w.Body.String(), `payment_simulated_failures_total{mode="flaky",reason="unknown",service="payment-service"} 1`)
}

func TestObservePaymentReplayExcluded(t *testing.T) {
	m := New()
	// Replays never call ObservePayment; the counter stays at zero until a committed simulation.
	w := httptest.NewRecorder()
	m.Handler().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	require.NotContains(t, w.Body.String(), "payments_total{")
	m.ObservePayment("flaky", "FAILED", "simulated_outage", time.Millisecond)
	w = httptest.NewRecorder()
	m.Handler().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	require.Contains(t, w.Body.String(), `payments_total{service="payment-service",status="failed"} 1`)
}

func TestProcessMetrics(t *testing.T) {
	w := httptest.NewRecorder()
	New().Handler().ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	// Prometheus reads CPU and memory of every service under these names.
	require.Contains(t, w.Body.String(), `process_cpu_seconds_total{service="payment-service"}`)
	require.Contains(t, w.Body.String(), `process_resident_memory_bytes{service="payment-service"}`)
	require.Contains(t, w.Body.String(), `go_goroutines{service="payment-service"}`)
}
