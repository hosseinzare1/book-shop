package store

import (
	"testing"

	"bookshop/payment-service/internal/simulation"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
)

func TestConfigFromRow(t *testing.T) {
	var rate pgtype.Numeric
	require.NoError(t, rate.Scan("0.5"))
	got, err := ConfigFromRow(SimulationConfig{Mode: "flaky", FailureRate: rate, LatencyMs: 200, JitterMs: 40})
	require.NoError(t, err)
	require.Equal(t, simulation.Config{Mode: "flaky", FailureRate: 0.5, LatencyMs: 200, JitterMs: 40}, got)
	var missing pgtype.Numeric
	got, err = ConfigFromRow(SimulationConfig{Mode: "normal", FailureRate: missing})
	require.NoError(t, err)
	require.Equal(t, simulation.Config{Mode: "normal"}, got)
}
