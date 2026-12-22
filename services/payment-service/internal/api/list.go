package api

import (
	"context"

	"github.com/google/uuid"
)

type ListPaymentsInput struct {
	OrderID       string `query:"orderId"`
	Authorization string `header:"Authorization" hidden:"true"`
	RequestID     string `header:"X-Request-ID"`
}

type PaymentList struct {
	Items []Payment `json:"items"`
}

type ListPaymentsOutput struct{ Body PaymentList }

func (h Handler) ListPayments(ctx context.Context, in *ListPaymentsInput) (*ListPaymentsOutput, error) {
	problem := func(code int, slug string) *Problem { return newProblem(code, slug, "/payments", in.RequestID) }
	caller, ok := authenticate(in.Authorization, h.Key)
	if !ok {
		return nil, problem(401, "unauthorized")
	}
	id, err := uuid.Parse(in.OrderID)
	if err != nil || id.String() != in.OrderID {
		p := problem(422, "validation-error")
		p.Errors = []FieldError{{"orderId", "invalid_format", "must be a UUID"}}
		return nil, p
	}
	rows, err := h.Queries.ListPaymentsByOrder(ctx, id)
	if err != nil {
		return nil, problem(500, "internal-error")
	}
	// An unknown order looks the same as another user's order, so neither is revealed.
	if !caller.IsAdmin() && (len(rows) == 0 || rows[0].UserID.String() != caller.Subject) {
		return nil, problem(404, "not-found")
	}
	items := make([]Payment, 0, len(rows))
	for _, row := range rows {
		items = append(items, view(row))
	}
	return &ListPaymentsOutput{Body: PaymentList{Items: items}}, nil
}
