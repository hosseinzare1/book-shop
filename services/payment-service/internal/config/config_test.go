package config

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/pem"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestLoad(t *testing.T) {
	for _, key := range []string{"PORT", "GRPC_PORT", "LOG_LEVEL", "JWT_PUBLIC_KEY_FILE", "PAYMENT_DB_URL"} {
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
	t.Setenv("LOG_LEVEL", "invalid")
	_, err = Load()
	require.Error(t, err)
	t.Setenv("PORT", "65536")
	_, err = Load()
	require.ErrorContains(t, err, "invalid port")
}
