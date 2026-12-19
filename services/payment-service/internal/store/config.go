package store

import (
	"context"
	"errors"

	"bookshop/payment-service/internal/simulation"
	"github.com/jackc/pgx/v5"
)

func ConfigFromRow(row SimulationConfig) (simulation.Config, error) {
	f, err := row.FailureRate.Float64Value()
	if err != nil {
		return simulation.Config{}, err
	}
	rate := 0.0
	if f.Valid {
		rate = f.Float64
	}
	return simulation.Config{Mode: row.Mode, FailureRate: rate, LatencyMs: int(row.LatencyMs), JitterMs: int(row.JitterMs)}, nil
}

func (q *Queries) SimulationDefaults(ctx context.Context, defaults simulation.Config) (simulation.Config, error) {
	row, err := q.GetSimulationConfig(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return defaults, nil
	}
	if err != nil {
		return simulation.Config{}, err
	}
	return ConfigFromRow(row)
}
