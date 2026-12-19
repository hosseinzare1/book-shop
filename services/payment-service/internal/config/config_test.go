package config

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/pem"
	"os"
	"path/filepath"
	"testing"

	"bookshop/payment-service/internal/simulation"
	"github.com/stretchr/testify/require"
)

func TestLoad(t *testing.T) {
	for _, key := range []string{
		"PORT", "GRPC_PORT", "LOG_LEVEL", "JWT_PUBLIC_KEY_FILE", "PAYMENT_DB_URL",
		"PAYMENT_SIM_MODE", "PAYMENT_SIM_FAILURE_RATE", "PAYMENT_SIM_LATENCY_MS", "PAYMENT_SIM_JITTER_MS",
	} {
		t.Setenv(key, "")
	}
	_, err := Load()
	require.ErrorContains(t, err, "PAYMENT_DB_URL")
	t.Setenv("PAYMENT_DB_URL", "postgres://localhost/payment_db")
	_, err = Load()
	require.Error(t, err)
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	data, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	require.NoError(t, err)
	path := filepath.Join(t.TempDir(), "public.pem")
	require.NoError(t, os.WriteFile(path, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: data}), 0600))
	t.Setenv("JWT_PUBLIC_KEY_FILE", path)
	cfg, err := Load()
	require.NoError(t, err)
	require.Equal(t, "4004", cfg.HTTP)
	require.Equal(t, "5004", cfg.GRPC)
	require.Equal(t, &key.PublicKey, cfg.Key)
	require.Equal(t, simulation.Config{Mode: "normal"}, cfg.Simulation)
	for _, mode := range []string{"normal", "always_fail", "timeout", "flaky", "down"} {
		t.Setenv("PAYMENT_SIM_MODE", mode)
		cfg, err = Load()
		require.NoError(t, err)
		require.Equal(t, mode, cfg.Simulation.Mode)
		require.Zero(t, cfg.Simulation.FailureRate)
		require.Zero(t, cfg.Simulation.LatencyMs)
		require.Zero(t, cfg.Simulation.JitterMs)
	}
	t.Setenv("PAYMENT_SIM_MODE", "flaky")
	t.Setenv("PAYMENT_SIM_FAILURE_RATE", "0.5")
	t.Setenv("PAYMENT_SIM_LATENCY_MS", "250")
	t.Setenv("PAYMENT_SIM_JITTER_MS", "40")
	cfg, err = Load()
	require.NoError(t, err)
	require.Equal(t, simulation.Config{Mode: "flaky", FailureRate: 0.5, LatencyMs: 250, JitterMs: 40}, cfg.Simulation)
	for _, tc := range []struct{ name, key, value, want string }{
		{"mode", "PAYMENT_SIM_MODE", "sideways", `invalid PAYMENT_SIM_MODE "sideways"`},
		{"rate high", "PAYMENT_SIM_FAILURE_RATE", "1.1", "invalid PAYMENT_SIM_FAILURE_RATE"},
		{"rate negative", "PAYMENT_SIM_FAILURE_RATE", "-0.1", "invalid PAYMENT_SIM_FAILURE_RATE"},
		{"rate text", "PAYMENT_SIM_FAILURE_RATE", "half", "invalid PAYMENT_SIM_FAILURE_RATE"},
		{"latency high", "PAYMENT_SIM_LATENCY_MS", "10001", "invalid PAYMENT_SIM_LATENCY_MS"},
		{"latency negative", "PAYMENT_SIM_LATENCY_MS", "-1", "invalid PAYMENT_SIM_LATENCY_MS"},
		{"jitter high", "PAYMENT_SIM_JITTER_MS", "5001", "invalid PAYMENT_SIM_JITTER_MS"},
		{"jitter negative", "PAYMENT_SIM_JITTER_MS", "-1", "invalid PAYMENT_SIM_JITTER_MS"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("PAYMENT_SIM_MODE", "flaky")
			t.Setenv("PAYMENT_SIM_FAILURE_RATE", "0.5")
			t.Setenv("PAYMENT_SIM_LATENCY_MS", "250")
			t.Setenv("PAYMENT_SIM_JITTER_MS", "40")
			t.Setenv(tc.key, tc.value)
			_, err := Load()
			require.ErrorContains(t, err, tc.want)
		})
	}
	t.Setenv("PAYMENT_SIM_MODE", "down")
	t.Setenv("PAYMENT_SIM_FAILURE_RATE", "1")
	t.Setenv("PAYMENT_SIM_LATENCY_MS", "10000")
	t.Setenv("PAYMENT_SIM_JITTER_MS", "5000")
	cfg, err = Load()
	require.NoError(t, err)
	require.Equal(t, simulation.Config{Mode: "down", FailureRate: 1, LatencyMs: 10000, JitterMs: 5000}, cfg.Simulation)
	t.Setenv("LOG_LEVEL", "invalid")
	_, err = Load()
	require.Error(t, err)
	t.Setenv("PORT", "65536")
	_, err = Load()
	require.ErrorContains(t, err, "invalid port")
}
