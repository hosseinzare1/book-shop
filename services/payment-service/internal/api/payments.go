package api

import (
	"context"
	"crypto/rsa"
	"errors"
	"strings"
	"time"

	"bookshop/payment-service/internal/simulation"
	"bookshop/payment-service/internal/store"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Claims struct {
	jwt.RegisteredClaims
	Email string `json:"email"`
	Name  string `json:"name"`
	Role  string `json:"role"`
}

func (c Claims) IsAdmin() bool { return c.Role == "admin" }

func authenticate(header string, key *rsa.PublicKey) (Claims, bool) {
	var c Claims
	scheme, raw, ok := strings.Cut(header, " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") {
		return c, false
	}
	_, err := jwt.ParseWithClaims(raw, &c, func(*jwt.Token) (any, error) { return key, nil },
		jwt.WithValidMethods([]string{"RS256"}), jwt.WithIssuer("bookshop-user-service"), jwt.WithAudience("bookshop"), jwt.WithExpirationRequired())
	return c, err == nil && c.Subject != "" && c.Email != "" && c.Name != "" && (c.Role == "customer" || c.IsAdmin())
}

type Lookup interface {
	Get(context.Context, uuid.UUID) (store.Payment, error)
}

type Handler struct {
	Payments Lookup
	Queries  *store.Queries
	Defaults simulation.Config
	Key      *rsa.PublicKey
}

type PaymentInput struct {
	ID            string `path:"paymentId" format:"uuid"`
	Authorization string `header:"Authorization" hidden:"true"`
	RequestID     string `header:"X-Request-ID"`
}

type Money struct {
	AmountMinor int64  `json:"amountMinor" minimum:"1"`
	Currency    string `json:"currency" enum:"IRR"`
}

type Payment struct {
	ID            uuid.UUID  `json:"id" format:"uuid"`
	OrderID       uuid.UUID  `json:"orderId" format:"uuid"`
	UserID        uuid.UUID  `json:"userId" format:"uuid"`
	Amount        Money      `json:"amount"`
	Status        string     `json:"status" enum:"PROCESSING,SUCCEEDED,DECLINED,FAILED,REFUNDED"`
	Method        string     `json:"method" enum:"card"`
	Last4         string     `json:"cardLast4" pattern:"^[0-9]{4}$"`
	FailureCode   *string    `json:"failureCode" nullable:"true"`
	FailureReason *string    `json:"failureReason" nullable:"true"`
	Created       time.Time  `json:"createdAt"`
	Updated       time.Time  `json:"updatedAt"`
	Refunded      *time.Time `json:"refundedAt" nullable:"true"`
}

type PaymentOutput struct{ Body Payment }

func (h Handler) GetPayment(ctx context.Context, in *PaymentInput) (*PaymentOutput, error) {
	problem := func(code int, slug string) *Problem { return newProblem(code, slug, "/payments/"+in.ID, in.RequestID) }
	caller, ok := authenticate(in.Authorization, h.Key)
	if !ok {
		return nil, problem(401, "unauthorized")
	}
	id, err := uuid.Parse(in.ID)
	if err != nil || id.String() != in.ID {
		p := problem(422, "validation-error")
		p.Errors = []FieldError{{"paymentId", "invalid_format", "must be a UUID"}}
		return nil, p
	}
	p, err := h.Payments.Get(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !caller.IsAdmin() && p.UserID.String() != caller.Subject) {
		return nil, problem(404, "not-found")
	}
	if err != nil {
		return nil, problem(500, "internal-error")
	}
	return &PaymentOutput{Body: view(p)}, nil
}

func view(p store.Payment) Payment {
	result := Payment{ID: p.ID, OrderID: p.OrderID, UserID: p.UserID, Amount: Money{p.AmountMinor, p.Currency}, Status: p.Status, Method: p.Method,
		Last4: p.CardLast4, FailureCode: p.FailureCode, FailureReason: p.FailureReason, Created: p.CreatedAt.UTC(), Updated: p.UpdatedAt.UTC()}
	if p.RefundedAt != nil {
		t := p.RefundedAt.UTC()
		result.Refunded = &t
	}
	return result
}
