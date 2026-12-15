package grpcserver

import (
	"context"
	"net"
	"sync/atomic"
	"testing"
	"time"

	pb "bookshop/payment-service/internal/gen/payment/v1"
	"bookshop/payment-service/internal/observability"
	"bookshop/payment-service/internal/payment"
	"bookshop/payment-service/internal/simulation"
	"bookshop/payment-service/internal/store"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
)

type scripted struct {
	calls atomic.Int32
}

func (s *scripted) Decide(r simulation.Request, c simulation.Config) simulation.Outcome {
	switch r.AmountMinor {
	case 1:
		if s.calls.Add(1) == 1 {
			return simulation.Outcome{Status: "FAILED", Code: "processing_error", Reason: "try again"}
		}
	case 2:
		return simulation.Outcome{Status: "SUCCEEDED", Delay: 150 * time.Millisecond}
	}
	return simulation.DefaultSimulator{}.Decide(r, c)
}

func TestPaymentRPC(t *testing.T) {
	ctx := t.Context()
	db, err := postgres.Run(ctx, "postgres:18.7-alpine", postgres.BasicWaitStrategies())
	require.NoError(t, err)
	defer func() { require.NoError(t, db.Terminate(context.Background())) }()
	url, err := db.ConnectionString(ctx, "sslmode=disable")
	require.NoError(t, err)
	require.NoError(t, store.Migrate(ctx, url))
	require.NoError(t, store.Migrate(ctx, url))
	pool, err := pgxpool.New(ctx, url)
	require.NoError(t, err)
	defer pool.Close()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	rpc := grpc.NewServer(grpc.UnaryInterceptor(observability.New().Unary))
	pb.RegisterPaymentServiceServer(rpc, &Server{Service: &payment.Service{DB: pool, Simulator: &scripted{}}})
	go func() { _ = rpc.Serve(listener) }()
	defer rpc.Stop()
	conn, err := grpc.NewClient(listener.Addr().String(), grpc.WithTransportCredentials(insecure.NewCredentials()))
	require.NoError(t, err)
	defer func() { require.NoError(t, conn.Close()) }()
	client := pb.NewPaymentServiceClient(conn)
	request := func() *pb.ProcessPaymentRequest {
		id := uuid.NewString()
		return &pb.ProcessPaymentRequest{OrderId: id, UserId: uuid.NewString(), Amount: &pb.Money{AmountMinor: 4500000, Currency: "IRR"}, Method: pb.PaymentMethod_PAYMENT_METHOD_CARD, CardNumber: "4242424242424242", IdempotencyKey: id + ":1"}
	}
	t.Run("concurrent duplicates and refund", func(t *testing.T) {
		r := request()
		r.Amount.AmountMinor = 2
		results := make(chan error, 20)
		for range 20 {
			go func() { _, e := client.ProcessPayment(ctx, r); results <- e }()
		}
		successes := 0
		for range 20 {
			e := <-results
			if e == nil {
				successes++
			} else {
				require.Equal(t, codes.Unavailable, status.Code(e))
			}
		}
		require.Positive(t, successes)
		require.Less(t, successes, 20)
		first, err := client.ProcessPayment(ctx, r)
		require.NoError(t, err)
		id := first.Payment.PaymentId
		got, err := client.GetPayment(ctx, &pb.GetPaymentRequest{PaymentId: id})
		require.NoError(t, err)
		require.True(t, proto.Equal(first.Payment, got.Payment))
		require.Equal(t, "4242", got.Payment.CardLast4)
		refund := &pb.RefundPaymentRequest{PaymentId: id, Reason: "cancelled_by_customer"}
		for range 2 {
			res, err := client.RefundPayment(ctx, refund)
			require.NoError(t, err)
			require.NotNil(t, res.Payment.RefundedAt)
		}
		replay, err := client.ProcessPayment(ctx, r)
		require.NoError(t, err)
		require.Equal(t, pb.PaymentStatus_PAYMENT_STATUS_REFUNDED, replay.Payment.Status)
		var events []string
		require.NoError(t, pool.QueryRow(ctx, "SELECT array_agg(type ORDER BY at) FROM payment_events WHERE payment_id=$1", id).Scan(&events))
		require.Equal(t, []string{"created", "succeeded", "refunded"}, events)
		r.Amount.AmountMinor++
		var md metadata.MD
		_, err = client.ProcessPayment(ctx, r, grpc.Trailer(&md))
		require.Equal(t, codes.InvalidArgument, status.Code(err))
		require.Equal(t, []string{"idempotency_key_reuse"}, md.Get("error-reason"))
	})
	t.Run("decline replay and forbidden refund", func(t *testing.T) {
		r := request()
		r.CardNumber = "4000000000000002"
		var id string
		for range 2 {
			var md metadata.MD
			_, err := client.ProcessPayment(ctx, r, grpc.Trailer(&md))
			require.Equal(t, codes.FailedPrecondition, status.Code(err))
			require.Equal(t, []string{"card_declined"}, md.Get("error-reason"))
			require.Len(t, md.Get("payment-id"), 1)
			if id == "" {
				id = md.Get("payment-id")[0]
			}
			require.Equal(t, id, md.Get("payment-id")[0])
		}
		var md metadata.MD
		_, err := client.RefundPayment(ctx, &pb.RefundPaymentRequest{PaymentId: id}, grpc.Trailer(&md))
		require.Equal(t, codes.FailedPrecondition, status.Code(err))
		require.Equal(t, []string{"payment_not_refundable"}, md.Get("error-reason"))
	})
	t.Run("technical retry", func(t *testing.T) {
		r := request()
		r.Amount.AmountMinor = 1
		var md metadata.MD
		_, err := client.ProcessPayment(ctx, r, grpc.Trailer(&md))
		require.Equal(t, codes.Unavailable, status.Code(err))
		res, err := client.ProcessPayment(ctx, r)
		require.NoError(t, err)
		require.Equal(t, []string{res.Payment.PaymentId}, md.Get("payment-id"))
		require.Empty(t, res.Payment.FailureCode)
	})
	t.Run("deadline rolls back", func(t *testing.T) {
		r := request()
		r.Amount.AmountMinor = 2
		short, cancel := context.WithTimeout(ctx, 40*time.Millisecond)
		defer cancel()
		_, err := client.ProcessPayment(short, r)
		require.Equal(t, codes.DeadlineExceeded, status.Code(err))
		require.Eventually(t, func() bool { _, err := client.ProcessPayment(ctx, r); return err == nil }, 3*time.Second, 20*time.Millisecond)
	})
	t.Run("validation and missing payment", func(t *testing.T) {
		r := request()
		r.CardNumber = "4242424242424241"
		var md metadata.MD
		_, err := client.ProcessPayment(ctx, r, grpc.Trailer(&md))
		require.Equal(t, codes.InvalidArgument, status.Code(err))
		require.Equal(t, []string{"invalid_card"}, md.Get("error-reason"))
		r.Amount = nil
		_, err = client.ProcessPayment(ctx, r)
		require.Equal(t, codes.InvalidArgument, status.Code(err))
		for _, id := range []string{"bad", uuid.NewString()} {
			want := codes.NotFound
			if id == "bad" {
				want = codes.InvalidArgument
			}
			_, err = client.GetPayment(ctx, &pb.GetPaymentRequest{PaymentId: id})
			require.Equal(t, want, status.Code(err))
			_, err = client.RefundPayment(ctx, &pb.RefundPaymentRequest{PaymentId: id})
			require.Equal(t, want, status.Code(err))
		}
	})
}
