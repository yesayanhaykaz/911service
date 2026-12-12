package main

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/*
var files embed.FS

func migrate(ctx context.Context, db *pgxpool.Pool) error {
	return pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(9110001)"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"); err != nil {
			return err
		}
		names, err := fs.Glob(files, "migrations/*.sql")
		if err != nil {
			return err
		}
		for _, name := range names {
			var applied bool
			if err := tx.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version=$1)", name).Scan(&applied); err != nil {
				return err
			}
			if applied {
				continue
			}
			sql, err := files.ReadFile(name)
			if err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, string(sql)); err != nil {
				return fmt.Errorf("%s: %w", name, err)
			}
			if name == "migrations/001_initial.sql" {
				if err := seed(ctx, tx); err != nil {
					return err
				}
			}
			if _, err := tx.Exec(ctx, "INSERT INTO schema_migrations(version) VALUES ($1)", name); err != nil {
				return err
			}
		}
		return addContentSections(ctx, tx)
	})
}

// addContentSections adds website copy sections that are new in locales.json.
// Sections staff have already published are kept as they are.
func addContentSections(ctx context.Context, tx pgx.Tx) error {
	data, err := files.ReadFile("migrations/locales.json")
	if err != nil {
		return err
	}
	var all map[string]map[string]json.RawMessage
	if err := json.Unmarshal(data, &all); err != nil {
		return err
	}
	for locale, sections := range all {
		for section, data := range sections {
			if _, err := tx.Exec(ctx, "INSERT INTO content(locale,section,data) VALUES ($1,$2,$3) ON CONFLICT (locale,section) DO NOTHING", locale, section, data); err != nil {
				return err
			}
		}
	}
	return nil
}

// seed loads the original 2024 website copy, which later migrations build on.
func seed(ctx context.Context, tx pgx.Tx) error {
	data, err := files.ReadFile("migrations/legacy-locales.json")
	if err != nil {
		return err
	}
	var all map[string]map[string]json.RawMessage
	if err := json.Unmarshal(data, &all); err != nil {
		return err
	}
	for locale, sections := range all {
		for section, data := range sections {
			if _, err := tx.Exec(ctx, "INSERT INTO content(locale,section,data) VALUES ($1,$2,$3)", locale, section, data); err != nil {
				return err
			}
		}
	}
	settings, err := files.ReadFile("migrations/settings.json")
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, "INSERT INTO settings(id,data) VALUES (1,$1)", json.RawMessage(settings))
	return err
}

func audit(ctx context.Context, tx pgx.Tx, actor int64, action, target string) error {
	_, err := tx.Exec(ctx, "INSERT INTO audit(actor,action,target) VALUES ($1,$2,$3)", actor, action, target)
	return err
}

func provision(ctx context.Context, db *pgxpool.Pool, email, password string) error {
	email = strings.ToLower(strings.TrimSpace(email))
	if !validEmail(email) || !validPassword(password) {
		return fmt.Errorf("use a valid email and a password of 12 to 128 bytes")
	}
	hash := hashPassword(password)
	_, err := db.Exec(ctx, "INSERT INTO staff(email,password_hash,role) VALUES ($1,$2,'admin')", email, hash)
	return err
}
