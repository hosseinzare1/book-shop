package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"bookshop/payment-service/internal/api"
	"bookshop/payment-service/internal/config"
	pb "bookshop/payment-service/internal/gen/payment/v1"
	"bookshop/payment-service/internal/grpcserver"
	"bookshop/payment-service/internal/observability"
	"bookshop/payment-service/internal/payment"
	"bookshop/payment-service/internal/simulation"
	"bookshop/payment-service/internal/store"
	"github.com/jackc/pgx/v5/pgxpool"
	"google.golang.org/grpc"
)

func main() {
	time.Local = time.UTC
	var level slog.LevelVar
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: &level})).With("service", "payment-service"))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, &level); err != nil {
		slog.Error("server stopped", "requestId", "", "err", err.Error())
		os.Exit(1)
	}
}

func run(ctx context.Context, level *slog.LevelVar) error {
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "openapi":
			_, spec := api.Router(api.Handler{}, nil, observability.New())
			data, err := spec.YAML()
			if err != nil {
				return err
			}
			_, err = os.Stdout.Write(data)
			return err
		case "migrate":
			if err := store.Migrate(ctx, os.Getenv("PAYMENT_DB_URL")); err != nil {
				return fmt.Errorf("migration failed (%T)", err)
			}
			return nil
		case "health":
			client := http.Client{Timeout: 2 * time.Second}
			res, err := client.Get("http://127.0.0.1:" + os.Getenv("PORT") + "/health/ready")
			if err != nil {
				return err
			}
			defer func() { _ = res.Body.Close() }()
			if res.StatusCode != 200 {
				return errors.New("not ready")
			}
			return nil
		default:
			return errors.New("unknown command")
		}
	}
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	level.Set(cfg.Level)
	pool, err := pgxpool.New(ctx, cfg.URL)
	if err != nil {
		return errors.New("invalid PAYMENT_DB_URL")
	}
	defer pool.Close()
	metrics := observability.New()
	service := &payment.Service{
		DB: pool, Simulator: simulation.New(), Defaults: cfg.Simulation,
		Observe: metrics.ObservePayment,
	}
	router, _ := api.Router(api.Handler{Payments: service, Key: cfg.Key, Queries: store.New(pool), Defaults: cfg.Simulation}, pool.Ping, metrics)
	web := &http.Server{Addr: ":" + cfg.HTTP, Handler: router, ReadHeaderTimeout: 5 * time.Second}
	rpc := grpc.NewServer(grpc.UnaryInterceptor(metrics.Unary))
	pb.RegisterPaymentServiceServer(rpc, &grpcserver.Server{Service: service})
	listener, err := net.Listen("tcp", ":"+cfg.GRPC)
	if err != nil {
		return err
	}
	stopped := make(chan error, 2)
	go func() { stopped <- rpc.Serve(listener) }()
	go func() { stopped <- web.ListenAndServe() }()
	slog.Info("listening", "requestId", "", "http", cfg.HTTP, "grpc", cfg.GRPC)
	select {
	case <-ctx.Done():
	case err = <-stopped:
	}
	drain, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	done := make(chan struct{})
	go func() { rpc.GracefulStop(); close(done) }()
	if e := web.Shutdown(drain); e != nil {
		_ = web.Close()
	}
	select {
	case <-done:
	case <-drain.Done():
		rpc.Stop()
	}
	return err
}
