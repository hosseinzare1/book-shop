package payment

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"bookshop/payment-service/internal/simulation"
	"bookshop/payment-service/internal/store"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrReuse  = errors.New("idempotency_key_reuse")
	ErrBusy   = errors.New("payment in progress")
	ErrRefund = errors.New("payment_not_refundable")
)

type Service struct {
	DB        *pgxpool.Pool
	Simulator simulation.Simulator
	Defaults  simulation.Config
	Observe   func(mode, status, code string, elapsed time.Duration)
}

type Request struct {
	OrderID, UserID uuid.UUID
	Key, Card       string
	AmountMinor     int64
}

func (s *Service) Get(ctx context.Context, id uuid.UUID) (store.Payment, error) {
	return store.New(s.DB).GetPayment(ctx, id)
}

// BeginFunc rolls back on errors and commits on nil. A decline is a stored
// decision, so only the transport converts it into an error, after commit.
func (s *Service) Process(ctx context.Context, r Request) (store.Payment, error) {
	var p store.Payment
	start := time.Now()
	var outcome *simulation.Outcome
	var mode string
	err := pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		q := store.New(tx)
		// The transaction lock also covers the gap before the first INSERT.
		// It disappears on rollback, including a cancelled simulation.
		claimed, err := q.TryClaim(ctx, r.Key)
		if err != nil {
			return err
		}
		if !claimed {
			return ErrBusy
		}
		hash := fmt.Sprintf("%x", sha256.Sum256(fmt.Appendf(nil, "%s:%d", r.OrderID, r.AmountMinor)))
		p, err = q.ByKey(ctx, r.Key)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			p, err = q.CreatePayment(ctx, store.CreatePaymentParams{
				OrderID: r.OrderID, UserID: r.UserID,
				IdempotencyKey: r.Key, RequestHash: hash,
				AmountMinor: r.AmountMinor, CardLast4: r.Card[len(r.Card)-4:],
			})
			if err != nil {
				return err
			}
			if err = event(ctx, q, p.ID, "created", map[string]any{}); err != nil {
				return err
			}
		case err != nil:
			return err
		case p.RequestHash != hash || p.UserID != r.UserID:
			return ErrReuse
		case p.Status == "PROCESSING":
			return ErrBusy
		case p.Status != "FAILED":
			return nil
		}
		cfg, err := q.SimulationDefaults(ctx, s.Defaults)
		if err != nil {
			return err
		}
		mode = cfg.Mode
		result := s.Simulator.Decide(simulation.Request{CardNumber: r.Card, AmountMinor: r.AmountMinor}, cfg)
		outcome = &result
		if result.Delay > 0 {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(result.Delay):
			}
		}
		finish := store.FinishParams{ID: p.ID, Status: result.Status}
		if result.Code != "" {
			finish.FailureCode = &result.Code
			finish.FailureReason = &result.Reason
		}
		p, err = q.Finish(ctx, finish)
		if err != nil {
			return err
		}
		return event(ctx, q, p.ID, strings.ToLower(p.Status), map[string]any{"mode": cfg.Mode, "latencyMs": result.Delay.Milliseconds(), "code": result.Code})
	})
	// Count only committed decisions. Replays never call the simulator.
	if err == nil && outcome != nil && s.Observe != nil {
		s.Observe(mode, outcome.Status, outcome.Code, time.Since(start))
	}
	return p, err
}

func (s *Service) Refund(ctx context.Context, id uuid.UUID, reason string) (store.Payment, error) {
	var p store.Payment
	err := pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		q := store.New(tx)
		var err error
		p, err = q.Refund(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			p, err = q.GetPayment(ctx, id)
			if err == nil && p.Status != "REFUNDED" {
				return ErrRefund
			}
			return err
		}
		if err != nil {
			return err
		}
		return event(ctx, q, id, "refunded", map[string]any{"reason": reason})
	})
	return p, err
}

func event(ctx context.Context, q *store.Queries, id uuid.UUID, kind string, data map[string]any) error {
	raw, err := json.Marshal(data)
	if err != nil {
		return err
	}
	return q.AppendEvent(ctx, store.AppendEventParams{PaymentID: id, Type: kind, Data: raw})
}
