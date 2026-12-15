package config

import (
	"crypto/rsa"
	"errors"
	"log/slog"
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
	return c, err
}

func env(name, fallback string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return fallback
}
