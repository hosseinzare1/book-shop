package api

import (
	"context"
	"encoding/json"
	"net/http"
	"time"

	"bookshop/payment-service/internal/observability"
	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humachi"
	"github.com/go-chi/chi/v5"
)

type FieldError struct {
	Field   string `json:"field"`
	Code    string `json:"code"`
	Message string `json:"message"`
}
type Problem struct {
	Type      string       `json:"type"`
	Title     string       `json:"title"`
	Status    int          `json:"status"`
	Detail    string       `json:"detail"`
	Instance  string       `json:"instance"`
	RequestID string       `json:"requestId"`
	Errors    []FieldError `json:"errors,omitempty"`
}

func (p *Problem) Error() string             { return p.Title }
func (p *Problem) GetStatus() int            { return p.Status }
func (p *Problem) ContentType(string) string { return "application/problem+json" }

func newProblem(code int, slug, path, id string) *Problem {
	return &Problem{Type: "https://bookshop.example/problems/" + slug, Status: code, Title: http.StatusText(code), Detail: http.StatusText(code), Instance: path, RequestID: id}
}

// Huma uses the error factory to infer the OpenAPI response schema.
func init() {
	huma.NewError = func(code int, msg string, _ ...error) huma.StatusError {
		return newProblem(code, "internal-error", "", "")
	}
	// Handlers validate fields themselves, so Huma only rejects requests it cannot read.
	huma.NewErrorWithContext = func(ctx huma.Context, code int, _ string, _ ...error) huma.StatusError {
		slug := "internal-error"
		if code == 400 || code == 422 {
			code, slug = 400, "malformed-request"
		}
		u := ctx.URL()
		return newProblem(code, slug, u.Path, ctx.Header("X-Request-ID"))
	}
}

type Health struct {
	Status string            `json:"status"`
	Checks map[string]string `json:"checks,omitempty"`
}
type Probe struct {
	Status int
	Body   Health
}

func Router(h Handler, ping func(context.Context) error, m *observability.Metrics) (http.Handler, *huma.OpenAPI) {
	r := chi.NewRouter()
	r.Use(m.HTTP)
	missing := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/problem+json")
		w.WriteHeader(404)
		_ = json.NewEncoder(w).Encode(newProblem(404, "not-found", r.URL.Path, r.Header.Get("X-Request-ID")))
	}
	r.NotFound(missing)
	r.MethodNotAllowed(missing)
	cfg := huma.DefaultConfig("BookShop Payment Service API", "0.1.0")
	cfg.CreateHooks = nil
	cfg.Info.License = &huma.License{Name: "Proprietary (university coursework)", Identifier: "LicenseRef-BookShop-Coursework"}
	cfg.Security = []map[string][]string{{}}
	cfg.Info.Description = "Simulated payments in whole Iranian rials. Order creates and refunds payments over internal gRPC. Only the owner or an admin can look up a payment."
	cfg.DocsPath = ""
	cfg.SchemasPath = ""
	cfg.OpenAPIPath = ""
	cfg.Servers = []*huma.Server{{URL: "http://localhost:8000/api"}, {URL: "http://localhost:4004"}}
	cfg.Components.SecuritySchemes = map[string]*huma.SecurityScheme{"bearerAuth": {Type: "http", Scheme: "bearer", BearerFormat: "JWT"}}
	api := humachi.New(r, cfg)
	huma.Register(api, huma.Operation{Method: "GET", Path: "/payments", OperationID: "listPaymentsByOrder", Summary: "List the payments of one order as its owner or an admin", Tags: []string{"payments"},
		Security: []map[string][]string{{"bearerAuth": {}}}, Errors: []int{401, 404, 422, 500}, SkipValidateParams: true}, h.ListPayments)
	huma.Register(api, huma.Operation{Method: "GET", Path: "/payments/{paymentId}", OperationID: "getPayment", Summary: "Get one payment as its owner or an admin", Tags: []string{"payments"},
		Security: []map[string][]string{{"bearerAuth": {}}}, Errors: []int{401, 404, 422, 500}, SkipValidateParams: true}, h.GetPayment)
	huma.Register(api, huma.Operation{Method: "GET", Path: "/admin/simulation", OperationID: "getSimulationConfig", Summary: "Get the simulator configuration", Tags: []string{"admin"},
		Security: []map[string][]string{{"bearerAuth": {}}}, Errors: []int{401, 403, 500}, SkipValidateParams: true}, h.GetSimulation)
	huma.Register(api, huma.Operation{Method: "PUT", Path: "/admin/simulation", OperationID: "putSimulationConfig", Summary: "Change the simulator configuration", Tags: []string{"admin"},
		Security: []map[string][]string{{"bearerAuth": {}}}, Errors: []int{400, 401, 403, 422, 500}, SkipValidateBody: true, SkipValidateParams: true}, h.PutSimulation)
	huma.Register(api, huma.Operation{Method: "GET", Path: "/health/live", OperationID: "healthLive", Summary: "Liveness probe", Tags: []string{"ops"}}, func(context.Context, *struct{}) (*Probe, error) {
		return &Probe{200, Health{Status: "ok"}}, nil
	})
	huma.Register(api, huma.Operation{Method: "GET", Path: "/health/ready", OperationID: "healthReady", Summary: "Check PostgreSQL", Tags: []string{"ops"}}, func(ctx context.Context, _ *struct{}) (*Probe, error) {
		ctx, cancel := context.WithTimeout(ctx, time.Second)
		defer cancel()
		if ping(ctx) != nil {
			return &Probe{503, Health{"down", map[string]string{"postgres": "down"}}}, nil
		}
		return &Probe{200, Health{"ok", map[string]string{"postgres": "up"}}}, nil
	})
	spec := api.OpenAPI()
	ready := spec.Paths["/health/ready"].Get.Responses
	ready["503"] = &huma.Response{Description: "PostgreSQL unavailable", Content: ready["200"].Content}
	r.Get("/metrics", m.Handler().ServeHTTP)
	spec.Paths["/metrics"] = &huma.PathItem{Get: &huma.Operation{OperationID: "metrics", Summary: "Prometheus metrics", Tags: []string{"ops"}, Responses: map[string]*huma.Response{"200": {Description: "Metrics", Content: map[string]*huma.MediaType{"text/plain": {Schema: &huma.Schema{Type: "string"}}}}}}}
	return r, spec
}
