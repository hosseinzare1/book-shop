package store

import (
	"context"

	"bookshop/payment-service/internal/simulation"
)

// Track M2 can read the singleton here on each attempt, across all replicas.
func (q *Queries) SimulationDefaults(_ context.Context, defaults simulation.Config) (simulation.Config, error) {
	return defaults, nil
}
