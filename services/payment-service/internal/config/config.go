package config

import (
	"crypto/rsa"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"os"
	"strconv"

	"bookshop/payment-service/internal/simulation"
	"github.com/golang-jwt/jwt/v5"
)

type Config struct {
	URL, HTTP, GRPC string
	Key             *rsa.PublicKey
	Level           slog.Level
	Simulation      simulation.Config
}

func Load() (Config, error) {
	c := Config{URL: os.Getenv("PAYMENT_DB_URL"), HTTP: env("PORT", "4004"), GRPC: env("GRPC_PORT", "5004"), Simulation: simulation.Config{Mode: "normal"}}
	if c.URL == "" {
		return c, errors.New("missing PAYMENT_DB_URL")
	}
	for _, p := range []string{c.HTTP, c.GRPC} {
		if n, err := strconv.ParseUint(p, 10, 16); err != nil || n == 0 {
			return c, errors.New("invalid port")
		}
	}
	if err := c.Level.UnmarshalText([]byte(env("LOG_LEVEL", "info"))); err != nil {
		return c, err
	}
	data, err := os.ReadFile(os.Getenv("JWT_PUBLIC_KEY_FILE"))
	if err != nil {
		return c, err
	}
	c.Key, err = jwt.ParseRSAPublicKeyFromPEM(data)
	if err != nil {
		return c, err
	}
	c.Simulation, err = loadSimulation()
	return c, err
}

func loadSimulation() (simulation.Config, error) {
	mode := env("PAYMENT_SIM_MODE", "normal")
	switch mode {
	case "normal", "always_fail", "timeout", "flaky", "down":
	default:
		return simulation.Config{}, fmt.Errorf("invalid PAYMENT_SIM_MODE %q", mode)
	}
	rate, err := boundedFloat("PAYMENT_SIM_FAILURE_RATE", "0", 0, 1)
	if err != nil {
		return simulation.Config{}, err
	}
	latency, err := boundedInt("PAYMENT_SIM_LATENCY_MS", "0", 0, 10000)
	if err != nil {
		return simulation.Config{}, err
	}
	jitter, err := boundedInt("PAYMENT_SIM_JITTER_MS", "0", 0, 5000)
	if err != nil {
		return simulation.Config{}, err
	}
	return simulation.Config{Mode: mode, FailureRate: rate, LatencyMs: latency, JitterMs: jitter}, nil
}

func boundedFloat(name, fallback string, min, max float64) (float64, error) {
	raw := env(name, fallback)
	v, err := strconv.ParseFloat(raw, 64)
	if err != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < min || v > max {
		return 0, fmt.Errorf("invalid %s %q: must be a number from %g to %g", name, raw, min, max)
	}
	return v, nil
}

func boundedInt(name, fallback string, min, max int) (int, error) {
	raw := env(name, fallback)
	v, err := strconv.Atoi(raw)
	if err != nil || v < min || v > max {
		return 0, fmt.Errorf("invalid %s %q: must be an integer from %d to %d", name, raw, min, max)
	}
	return v, nil
}

func env(name, fallback string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return fallback
}
