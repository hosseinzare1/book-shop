package api

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"

	"bookshop/payment-service/internal/simulation"
	"bookshop/payment-service/internal/store"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

type SimulationInput struct {
	Authorization string `header:"Authorization" hidden:"true"`
	RequestID     string `header:"X-Request-ID"`
}

type SimulationView struct {
	Mode        string     `json:"mode" enum:"normal,always_fail,timeout,flaky,down"`
	FailureRate float64    `json:"failureRate" minimum:"0" maximum:"1"`
	LatencyMs   int        `json:"latencyMs" minimum:"0" maximum:"10000"`
	JitterMs    int        `json:"jitterMs" minimum:"0" maximum:"5000"`
	Source      string     `json:"source" enum:"env,admin"`
	UpdatedAt   *time.Time `json:"updatedAt" nullable:"true"`
}

type SimulationOutput struct{ Body SimulationView }

type PutSimulationInput struct {
	Authorization string `header:"Authorization" hidden:"true"`
	RequestID     string `header:"X-Request-ID"`
	Body          SimulationUpdate
}

type SimulationUpdate struct {
	Mode        string   `json:"mode" enum:"normal,always_fail,timeout,flaky,down"`
	FailureRate *float64 `json:"failureRate,omitempty" minimum:"0" maximum:"1"`
	LatencyMs   *int     `json:"latencyMs,omitempty" minimum:"0" maximum:"10000"`
	JitterMs    *int     `json:"jitterMs,omitempty" minimum:"0" maximum:"5000"`
}

func (h Handler) GetSimulation(ctx context.Context, in *SimulationInput) (*SimulationOutput, error) {
	problem := func(code int, slug string) *Problem {
		return newProblem(code, slug, "/admin/simulation", in.RequestID)
	}
	if _, err := h.admin(in.Authorization, in.RequestID); err != nil {
		return nil, err
	}
	view, err := h.simulationView(ctx)
	if err != nil {
		return nil, problem(500, "internal-error")
	}
	return &SimulationOutput{Body: view}, nil
}

func (h Handler) PutSimulation(ctx context.Context, in *PutSimulationInput) (*SimulationOutput, error) {
	problem := func(code int, slug string) *Problem {
		return newProblem(code, slug, "/admin/simulation", in.RequestID)
	}
	caller, err := h.admin(in.Authorization, in.RequestID)
	if err != nil {
		return nil, err
	}
	cfg := simulation.Config{Mode: in.Body.Mode}
	if in.Body.FailureRate != nil {
		cfg.FailureRate = *in.Body.FailureRate
	}
	if in.Body.LatencyMs != nil {
		cfg.LatencyMs = *in.Body.LatencyMs
	}
	if in.Body.JitterMs != nil {
		cfg.JitterMs = *in.Body.JitterMs
	}
	if fields := simulationErrors(cfg); len(fields) > 0 {
		p := problem(422, "validation-error")
		p.Errors = fields
		return nil, p
	}
	adminID, err := uuid.Parse(caller.Subject)
	if err != nil {
		return nil, problem(401, "unauthorized")
	}
	var rate pgtype.Numeric
	if err := rate.Scan(strconv.FormatFloat(cfg.FailureRate, 'f', -1, 64)); err != nil {
		return nil, problem(500, "internal-error")
	}
	_, err = h.Queries.UpsertSimulationConfig(ctx, store.UpsertSimulationConfigParams{
		Mode: cfg.Mode, FailureRate: rate, LatencyMs: int32(cfg.LatencyMs), JitterMs: int32(cfg.JitterMs),
		UpdatedBy: pgtype.UUID{Bytes: adminID, Valid: true},
	})
	if err != nil {
		return nil, problem(500, "internal-error")
	}
	view, err := h.simulationView(ctx)
	if err != nil {
		return nil, problem(500, "internal-error")
	}
	return &SimulationOutput{Body: view}, nil
}

func (h Handler) admin(header, requestID string) (Claims, error) {
	problem := func(code int, slug string) *Problem {
		return newProblem(code, slug, "/admin/simulation", requestID)
	}
	caller, ok := authenticate(header, h.Key)
	if !ok {
		return caller, problem(401, "unauthorized")
	}
	if !caller.IsAdmin() {
		return caller, problem(403, "forbidden")
	}
	return caller, nil
}

func (h Handler) simulationView(ctx context.Context) (SimulationView, error) {
	row, err := h.Queries.GetSimulationConfig(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return SimulationView{Mode: h.Defaults.Mode, FailureRate: h.Defaults.FailureRate, LatencyMs: h.Defaults.LatencyMs, JitterMs: h.Defaults.JitterMs, Source: "env"}, nil
	}
	if err != nil {
		return SimulationView{}, err
	}
	cfg, err := store.ConfigFromRow(row)
	if err != nil {
		return SimulationView{}, err
	}
	updated := row.UpdatedAt.UTC()
	return SimulationView{Mode: cfg.Mode, FailureRate: cfg.FailureRate, LatencyMs: cfg.LatencyMs, JitterMs: cfg.JitterMs, Source: "admin", UpdatedAt: &updated}, nil
}

func simulationErrors(cfg simulation.Config) []FieldError {
	var fields []FieldError
	switch cfg.Mode {
	case "normal", "always_fail", "timeout", "flaky", "down":
	case "":
		fields = append(fields, FieldError{"mode", "required", "is required"})
	default:
		fields = append(fields, FieldError{"mode", "invalid_value", "must be one of normal, always_fail, timeout, flaky, down"})
	}
	limit := func(name string, value, max float64) {
		if value < 0 {
			fields = append(fields, FieldError{name, "too_small", "must be at least 0"})
		} else if value > max {
			fields = append(fields, FieldError{name, "too_large", fmt.Sprintf("must be at most %g", max)})
		}
	}
	limit("failureRate", cfg.FailureRate, 1)
	limit("latencyMs", float64(cfg.LatencyMs), 10000)
	limit("jitterMs", float64(cfg.JitterMs), 5000)
	return fields
}
