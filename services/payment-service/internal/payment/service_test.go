package payment

import (
	"context"
	"sync"
	"testing"
	"time"

	"bookshop/payment-service/internal/simulation"
	"bookshop/payment-service/internal/store"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
)

type observeCall struct {
	mode, status, code string
}

type observeLog struct {
	mu    sync.Mutex
	calls []observeCall
}

func (o *observeLog) Observe(mode, status, code string, _ time.Duration) {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.calls = append(o.calls, observeCall{mode, status, code})
}

func (o *observeLog) snapshot() []observeCall {
	o.mu.Lock()
	defer o.mu.Unlock()
	out := make([]observeCall, len(o.calls))
	copy(out, o.calls)
	return out
}

func TestProcessReplayExcludesMetrics(t *testing.T) {
	ctx := t.Context()
	db, err := postgres.Run(ctx, "postgres:18.7-alpine", postgres.BasicWaitStrategies())
	require.NoError(t, err)
	defer func() { require.NoError(t, db.Terminate(context.Background())) }()
	url, err := db.ConnectionString(ctx, "sslmode=disable")
	require.NoError(t, err)
	require.NoError(t, store.Migrate(ctx, url))
	pool, err := pgxpool.New(ctx, url)
	require.NoError(t, err)
	defer pool.Close()

	log := &observeLog{}
	svc := &Service{
		DB: pool, Simulator: simulation.New(),
		Defaults: simulation.Config{Mode: "normal"},
		Observe:  log.Observe,
	}
	base := Request{UserID: uuid.New(), AmountMinor: 4500000}

	t.Run("success then replay", func(t *testing.T) {
		req := base
		req.OrderID = uuid.New()
		req.Key = uuid.NewString()
		req.Card = "4242424242424242"
		first, err := svc.Process(ctx, req)
		require.NoError(t, err)
		require.Equal(t, "SUCCEEDED", first.Status)
		require.Equal(t, []observeCall{{"normal", "SUCCEEDED", ""}}, log.snapshot())

		replay, err := svc.Process(ctx, req)
		require.NoError(t, err)
		require.Equal(t, first.ID, replay.ID)
		require.Equal(t, first.Status, replay.Status)
		require.Equal(t, []observeCall{{"normal", "SUCCEEDED", ""}}, log.snapshot())
	})

	t.Run("declined then replay", func(t *testing.T) {
		before := log.snapshot()
		req := base
		req.OrderID = uuid.New()
		req.Key = uuid.NewString()
		req.Card = "4000000000000002"
		first, err := svc.Process(ctx, req)
		require.NoError(t, err)
		require.Equal(t, "DECLINED", first.Status)
		require.Equal(t, "card_declined", *first.FailureCode)
		require.Equal(t, append(append([]observeCall{}, before...), observeCall{"normal", "DECLINED", "card_declined"}), log.snapshot())

		replay, err := svc.Process(ctx, req)
		require.NoError(t, err)
		require.Equal(t, first.ID, replay.ID)
		require.Equal(t, "DECLINED", replay.Status)
		require.Equal(t, "card_declined", *replay.FailureCode)
		require.Len(t, log.snapshot(), len(before)+1)
	})

	t.Run("failed retry is a new simulation", func(t *testing.T) {
		before := len(log.snapshot())
		req := base
		req.OrderID = uuid.New()
		req.Key = uuid.NewString()
		req.Card = "4000000000000119"
		first, err := svc.Process(ctx, req)
		require.NoError(t, err)
		require.Equal(t, "FAILED", first.Status)
		require.Equal(t, "processing_error", *first.FailureCode)
		require.Len(t, log.snapshot(), before+1)

		retry, err := svc.Process(ctx, req)
		require.NoError(t, err)
		require.Equal(t, first.ID, retry.ID)
		require.Equal(t, "FAILED", retry.Status)
		require.Len(t, log.snapshot(), before+2)
	})
}

func TestProcessReuseBusyAndRefund(t *testing.T) {
	ctx := t.Context()
	db, err := postgres.Run(ctx, "postgres:18.7-alpine", postgres.BasicWaitStrategies())
	require.NoError(t, err)
	defer func() { require.NoError(t, db.Terminate(context.Background())) }()
	url, err := db.ConnectionString(ctx, "sslmode=disable")
	require.NoError(t, err)
	require.NoError(t, store.Migrate(ctx, url))
	pool, err := pgxpool.New(ctx, url)
	require.NoError(t, err)
	defer pool.Close()
	svc := &Service{DB: pool, Simulator: simulation.New(), Defaults: simulation.Config{Mode: "normal"}}

	req := Request{OrderID: uuid.New(), UserID: uuid.New(), Key: uuid.NewString(), Card: "4242424242424242", AmountMinor: 4500000}
	paid, err := svc.Process(ctx, req)
	require.NoError(t, err)
	got, err := svc.Get(ctx, paid.ID)
	require.NoError(t, err)
	require.Equal(t, paid.ID, got.ID)

	changed := req
	changed.AmountMinor++
	_, err = svc.Process(ctx, changed)
	require.ErrorIs(t, err, ErrReuse)

	refunded, err := svc.Refund(ctx, paid.ID, "cancelled_by_customer")
	require.NoError(t, err)
	require.Equal(t, "REFUNDED", refunded.Status)
	again, err := svc.Refund(ctx, paid.ID, "cancelled_by_customer")
	require.NoError(t, err)
	require.Equal(t, refunded.RefundedAt, again.RefundedAt)

	declined, err := svc.Process(ctx, Request{OrderID: uuid.New(), UserID: uuid.New(), Key: uuid.NewString(), Card: "4000000000000002", AmountMinor: 1000})
	require.NoError(t, err)
	_, err = svc.Refund(ctx, declined.ID, "no")
	require.ErrorIs(t, err, ErrRefund)

	_, err = svc.Get(ctx, uuid.New())
	require.ErrorIs(t, err, pgx.ErrNoRows)
}

type delayed struct{ d time.Duration }

func (s delayed) Decide(simulation.Request, simulation.Config) simulation.Outcome {
	return simulation.Outcome{Status: "SUCCEEDED", Delay: s.d}
}

func TestProcessCancelledDelayDoesNotObserve(t *testing.T) {
	ctx := t.Context()
	db, err := postgres.Run(ctx, "postgres:18.7-alpine", postgres.BasicWaitStrategies())
	require.NoError(t, err)
	defer func() { require.NoError(t, db.Terminate(context.Background())) }()
	url, err := db.ConnectionString(ctx, "sslmode=disable")
	require.NoError(t, err)
	require.NoError(t, store.Migrate(ctx, url))
	pool, err := pgxpool.New(ctx, url)
	require.NoError(t, err)
	defer pool.Close()
	log := &observeLog{}
	svc := &Service{DB: pool, Simulator: delayed{200 * time.Millisecond}, Defaults: simulation.Config{Mode: "normal"}, Observe: log.Observe}
	short, cancel := context.WithTimeout(ctx, 20*time.Millisecond)
	defer cancel()
	_, err = svc.Process(short, Request{OrderID: uuid.New(), UserID: uuid.New(), Key: uuid.NewString(), Card: "4242424242424242", AmountMinor: 4500000})
	require.Error(t, err)
	require.Empty(t, log.snapshot())
}
