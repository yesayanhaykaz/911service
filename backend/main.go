package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stderr, nil)))
	if err := run(); err != nil {
		slog.Error("application stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return errors.New("DATABASE_URL is required")
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	setup, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return errors.New("invalid DATABASE_URL")
	}
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	pool, err := pgxpool.NewWithConfig(setup, cfg)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := migrate(setup, pool); err != nil {
		return fmt.Errorf("apply migrations: %w", err)
	}
	if len(os.Args) > 1 {
		switch {
		case len(os.Args) == 2 && os.Args[1] == "migrate":
			return nil
		case len(os.Args) == 3 && os.Args[1] == "create-admin":
			data, err := io.ReadAll(io.LimitReader(os.Stdin, 132))
			if err != nil {
				return err
			}
			return provision(setup, pool, os.Args[2], strings.TrimSuffix(strings.TrimSuffix(string(data), "\n"), "\r"))
		default:
			return errors.New("usage: service911 [migrate | create-admin EMAIL]")
		}
	}
	origin := os.Getenv("PUBLIC_ORIGIN")
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.User != nil || u.ForceQuery {
		return errors.New("PUBLIC_ORIGIN must be an HTTP origin without a trailing slash")
	}
	secure := u.Scheme == "https"
	if !secure && (u.Scheme != "http" || u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1") {
		return errors.New("PUBLIC_ORIGIN must use HTTPS outside localhost")
	}
	addr := os.Getenv("HTTP_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	server := &http.Server{Addr: addr, Handler: newApp(pool, origin, secure, os.Getenv("TRUST_EDGE_IP") == "true"), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32 * 1024}
	go cleanExpired(ctx, pool)
	done := make(chan error, 1)
	go func() { slog.Info("API listening", "address", addr); done <- server.ListenAndServe() }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}

func cleanExpired(ctx context.Context, db *pgxpool.Pool) {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		if _, err := db.Exec(ctx, "DELETE FROM sessions WHERE expires_at<=now(); DELETE FROM request_limits WHERE expires_at<=now()"+
			"; DELETE FROM analytics_salts WHERE day < (now() AT TIME ZONE 'Asia/Yerevan')::date"+
			"; DELETE FROM analytics_sessions WHERE started_at < now() - interval '400 days'"); err != nil && ctx.Err() == nil {
			slog.Warn("expired authentication data cleanup failed")
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
