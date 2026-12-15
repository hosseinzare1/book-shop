package grpcserver

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"

	pb "bookshop/payment-service/internal/gen/payment/v1"
	"bookshop/payment-service/internal/payment"
	"bookshop/payment-service/internal/store"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type Server struct {
	pb.UnimplementedPaymentServiceServer
	Service *payment.Service
}

func (s *Server) ProcessPayment(ctx context.Context, r *pb.ProcessPaymentRequest) (*pb.ProcessPaymentResponse, error) {
	order, e1 := uuid.Parse(r.OrderId)
	user, e2 := uuid.Parse(r.UserId)
	if e1 != nil || e2 != nil || order.String() != r.OrderId || user.String() != r.UserId ||
		r.Amount.GetAmountMinor() <= 0 || r.Amount.GetCurrency() != "IRR" || r.Method != pb.PaymentMethod_PAYMENT_METHOD_CARD ||
		strings.TrimSpace(r.IdempotencyKey) == "" || utf8.RuneCountInString(r.IdempotencyKey) > 100 {
		return nil, status.Error(codes.InvalidArgument, "Invalid payment request")
	}
	if !validCard(r.CardNumber) {
		return nil, failure(ctx, codes.InvalidArgument, "invalid_card", uuid.Nil)
	}
	p, err := s.Service.Process(ctx, payment.Request{OrderID: order, UserID: user, AmountMinor: r.Amount.AmountMinor, Key: r.IdempotencyKey, Card: r.CardNumber})
	if err != nil {
		return nil, rpcError(ctx, p, err)
	}
	switch p.Status {
	case "DECLINED":
		return nil, failure(ctx, codes.FailedPrecondition, *p.FailureCode, p.ID)
	case "FAILED":
		return nil, failure(ctx, codes.Unavailable, *p.FailureCode, p.ID)
	}
	return &pb.ProcessPaymentResponse{Payment: message(p)}, nil
}

var cardDigits = regexp.MustCompile("^[0-9]{13,19}$")

func validCard(card string) bool {
	if !cardDigits.MatchString(card) {
		return false
	}
	// Luhn doubles every second digit, starting just left of the check digit.
	sum := 0
	for i := range len(card) {
		n := int(card[len(card)-1-i] - '0')
		if i%2 == 1 {
			n *= 2
			if n > 9 {
				n -= 9
			}
		}
		sum += n
	}
	return sum%10 == 0
}

func (s *Server) RefundPayment(ctx context.Context, r *pb.RefundPaymentRequest) (*pb.RefundPaymentResponse, error) {
	id, err := uuid.Parse(r.PaymentId)
	if err != nil || id.String() != r.PaymentId {
		return nil, status.Error(codes.InvalidArgument, "Invalid payment ID")
	}
	p, err := s.Service.Refund(ctx, id, r.Reason)
	if err != nil {
		return nil, rpcError(ctx, p, err)
	}
	return &pb.RefundPaymentResponse{Payment: message(p)}, nil
}

func (s *Server) GetPayment(ctx context.Context, r *pb.GetPaymentRequest) (*pb.GetPaymentResponse, error) {
	id, err := uuid.Parse(r.PaymentId)
	if err != nil || id.String() != r.PaymentId {
		return nil, status.Error(codes.InvalidArgument, "Invalid payment ID")
	}
	p, err := s.Service.Get(ctx, id)
	if err != nil {
		return nil, rpcError(ctx, p, err)
	}
	return &pb.GetPaymentResponse{Payment: message(p)}, nil
}

func rpcError(ctx context.Context, p store.Payment, err error) error {
	switch {
	case ctx.Err() != nil:
		return status.FromContextError(ctx.Err()).Err()
	case errors.Is(err, pgx.ErrNoRows):
		return status.Error(codes.NotFound, "Payment not found")
	case errors.Is(err, payment.ErrReuse):
		return failure(ctx, codes.InvalidArgument, "idempotency_key_reuse", uuid.Nil)
	case errors.Is(err, payment.ErrRefund):
		return failure(ctx, codes.FailedPrecondition, "payment_not_refundable", p.ID)
	default:
		return status.Error(codes.Unavailable, "Payment temporarily unavailable")
	}
}

func failure(ctx context.Context, code codes.Code, reason string, id uuid.UUID) error {
	md := metadata.Pairs("error-reason", reason)
	if id != uuid.Nil {
		md.Set("payment-id", id.String())
	}
	_ = grpc.SetTrailer(ctx, md)
	return status.Error(code, reason)
}

func message(p store.Payment) *pb.Payment {
	m := &pb.Payment{PaymentId: p.ID.String(), OrderId: p.OrderID.String(), UserId: p.UserID.String(),
		Amount: &pb.Money{AmountMinor: p.AmountMinor, Currency: p.Currency}, CardLast4: p.CardLast4,
		Method: pb.PaymentMethod_PAYMENT_METHOD_CARD, Status: pb.PaymentStatus(pb.PaymentStatus_value["PAYMENT_STATUS_"+p.Status]),
		CreatedAt: timestamppb.New(p.CreatedAt), UpdatedAt: timestamppb.New(p.UpdatedAt)}
	if p.FailureCode != nil {
		m.FailureCode = *p.FailureCode
	}
	if p.FailureReason != nil {
		m.FailureReason = *p.FailureReason
	}
	if p.RefundedAt != nil {
		m.RefundedAt = timestamppb.New(*p.RefundedAt)
	}
	return m
}
