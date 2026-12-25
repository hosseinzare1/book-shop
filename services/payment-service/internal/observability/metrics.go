package observability

import (
	"context"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/collectors"
	"github.com/prometheus/client_golang/prometheus/promhttp"
	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
)

type Metrics struct {
	ObservePayment       func(mode, status, code string, elapsed time.Duration)
	Registry             *prometheus.Registry
	httpCalls, grpcCalls *prometheus.CounterVec
	httpTime, grpcTime   *prometheus.HistogramVec
	payments             *prometheus.CounterVec
	simulated            *prometheus.CounterVec
	processing           prometheus.Histogram
}

func New() *Metrics {
	m := &Metrics{Registry: prometheus.NewRegistry()}
	reg := prometheus.WrapRegistererWith(prometheus.Labels{"service": "payment-service"}, m.Registry)
	// CPU, memory, goroutines and garbage collection, as the NestJS services export them.
	reg.MustRegister(collectors.NewGoCollector(), collectors.NewProcessCollector(collectors.ProcessCollectorOpts{}))
	metrics := func(prefix string, labels ...string) (*prometheus.CounterVec, *prometheus.HistogramVec) {
		count := prometheus.NewCounterVec(prometheus.CounterOpts{Name: prefix + "_requests_total", Help: "Requests handled."}, labels)
		duration := prometheus.NewHistogramVec(prometheus.HistogramOpts{Name: prefix + "_request_duration_seconds", Help: "Request duration in seconds."}, labels)
		reg.MustRegister(count, duration)
		return count, duration
	}
	m.httpCalls, m.httpTime = metrics("http", "method", "route", "status")
	m.grpcCalls, m.grpcTime = metrics("grpc", "method", "status")
	m.payments = prometheus.NewCounterVec(prometheus.CounterOpts{Name: "payments_total", Help: "Committed simulated payments by outcome."}, []string{"status"})
	m.simulated = prometheus.NewCounterVec(prometheus.CounterOpts{Name: "payment_simulated_failures_total", Help: "Committed simulated payment failures."}, []string{"mode", "reason"})
	m.processing = prometheus.NewHistogram(prometheus.HistogramOpts{Name: "payment_processing_seconds", Help: "Time to commit a simulated payment."})
	reg.MustRegister(m.payments, m.simulated, m.processing)
	m.ObservePayment = m.observePayment
	return m
}

func (m *Metrics) observePayment(mode, status, code string, elapsed time.Duration) {
	label := "failed"
	switch status {
	case "SUCCEEDED":
		label = "success"
	case "DECLINED":
		label = "declined"
	}
	m.payments.WithLabelValues(label).Inc()
	if status == "DECLINED" || status == "FAILED" {
		reason := code
		if reason == "" {
			reason = "unknown"
		}
		m.simulated.WithLabelValues(mode, reason).Inc()
	}
	m.processing.Observe(elapsed.Seconds())
}

func (m *Metrics) Handler() http.Handler {
	return promhttp.HandlerFor(m.Registry, promhttp.HandlerOpts{})
}

func requestID(id string) string {
	if id == "" || len(id) > 128 {
		return uuid.NewString()
	}
	return id
}

func (m *Metrics) HTTP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		id := requestID(r.Header.Get("X-Request-ID"))
		r.Header.Set("X-Request-ID", id)
		w.Header().Set("X-Request-ID", id)
		wrap := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(wrap, r)
		route := chi.RouteContext(r.Context()).RoutePattern()
		if route == "" {
			route = "unmatched"
		}
		elapsed := time.Since(start)
		labels := []string{r.Method, route, strconv.Itoa(wrap.Status())}
		m.httpCalls.WithLabelValues(labels...).Inc()
		m.httpTime.WithLabelValues(labels...).Observe(elapsed.Seconds())
		slog.Info("HTTP request", "requestId", id, "method", r.Method, "path", route, "status", wrap.Status(), "durationMs", elapsed.Milliseconds())
	})
}

func (m *Metrics) Unary(ctx context.Context, req any, info *grpc.UnaryServerInfo, next grpc.UnaryHandler) (any, error) {
	start := time.Now()
	id := ""
	if values := metadata.ValueFromIncomingContext(ctx, "x-request-id"); len(values) > 0 {
		id = values[0]
	}
	id = requestID(id)
	_ = grpc.SetHeader(ctx, metadata.Pairs("x-request-id", id))
	response, err := next(ctx, req)
	elapsed := time.Since(start)
	code := status.Code(err).String()
	m.grpcCalls.WithLabelValues(info.FullMethod, code).Inc()
	m.grpcTime.WithLabelValues(info.FullMethod, code).Observe(elapsed.Seconds())
	slog.Info("gRPC request", "requestId", id, "method", info.FullMethod, "status", code, "durationMs", elapsed.Milliseconds())
	return response, err
}
