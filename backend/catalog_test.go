package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestCatalogCRUD(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL is required for the PostgreSQL integration suite")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	schema := fmt.Sprintf("catalog_test_%d", time.Now().UnixNano())
	if _, err := pool.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE")
	cfg := pool.Config()
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	// Simulate the existing production data before applying the catalog migration.
	err = pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		migration, err := files.ReadFile("migrations/001_initial.sql")
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, string(migration)); err != nil {
			return err
		}
		if err := seed(ctx, tx); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `CREATE TABLE schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
			INSERT INTO schema_migrations (version) VALUES ('migrations/001_initial.sql');
			UPDATE content SET data=jsonb_set(data, '{coffeeMachine,name}', '"Existing custom name"') WHERE locale='en' AND section='services_list';
			UPDATE settings SET data=jsonb_set(data, '{serviceImages,coffeeMachine}', '"/existing-photo.jpg"') WHERE id=1;`)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	const origin = "https://911.test"
	const password = "a very long test password"
	if err := provision(ctx, db, "owner@example.com", password); err != nil {
		t.Fatal(err)
	}
	handler := newApp(db, origin, true)
	call := func(method, path string, body any, cookie *http.Cookie, want int) *httptest.ResponseRecorder {
		t.Helper()
		payload, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(method, origin+path, bytes.NewReader(payload))
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		if cookie != nil {
			req.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s %s: want %d, got %d %s", method, path, want, w.Code, w.Body.String())
		}
		return w
	}
	type item struct {
		ID           int64
		Slug         string
		LegacyKey    string
		Image        string
		Translations map[string]struct {
			Name string
		}
	}
	items := func(path string, cookie *http.Cookie) []item {
		t.Helper()
		var rows []item
		if err := json.Unmarshal(call("GET", path, nil, cookie, 200).Body.Bytes(), &rows); err != nil {
			t.Fatal(err)
		}
		return rows
	}
	public := "/api/public/catalog"
	admin := "/api/admin/products"
	rows := items(public, nil)
	// The 2026 redesign keeps five main services at new addresses and the uploaded photo.
	if len(rows) != 5 || rows[0].Slug != "kofei-aparatneri-veranorogum" || rows[0].LegacyKey != "coffeeMachine" ||
		rows[0].Image != "/existing-photo.jpg" || rows[0].Translations["en"].Name != "Coffee Machine Repair" || rows[4].Slug != "tesaxcikneri-texadrum" {
		t.Fatalf("current production edits did not migrate: %#v", rows)
	}
	call("GET", admin, nil, nil, 401)
	owner := call("POST", "/api/auth/login", map[string]string{"email": "owner@example.com", "password": password}, nil, 200).Result().Cookies()[0]
	call("POST", "/api/admin/users", map[string]string{"email": "seo@example.com", "password": password, "role": "seo"}, owner, 201)
	seo := call("POST", "/api/auth/login", map[string]string{"email": "seo@example.com", "password": password}, nil, 200).Result().Cookies()[0]
	call("GET", admin, nil, seo, 403)
	product := map[string]any{
		"slug": "new-model", "image": "", "price": "5000 AMD", "sortOrder": 0, "published": false,
		"translations": map[string]any{
			"hy": map[string]string{"name": "Սարք"}, "ru": map[string]string{"name": "Устройство"}, "en": map[string]string{"name": "Device"},
		},
	}
	call("POST", admin, product, seo, 403)
	product["slug"] = "invalid/slug"
	call("POST", admin, product, owner, 422)
	product["slug"] = "about" // service pages share the top level with the fixed pages
	call("POST", admin, product, owner, 422)
	product["slug"] = "new-model"
	product["image"] = "https://unsupported.example/photo.jpg"
	call("POST", admin, product, owner, 422)
	product["image"] = ""
	var created item
	if err := json.Unmarshal(call("POST", admin, product, owner, 201).Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.ID < 1 || created.Image != "/logo.jpg" || len(items(public, nil)) != 5 || len(items(admin, owner)) != 11 {
		t.Fatalf("new draft visibility or default image incorrect: %#v", created)
	}
	call("POST", admin, product, owner, 409)
	url := fmt.Sprintf("%s/%d", admin, created.ID)
	product["published"] = true
	call("PUT", url, product, owner, 200)
	if rows := items(public, nil); len(rows) != 6 || rows[0].ID != created.ID {
		t.Fatalf("published product missing or out of order: %#v", rows)
	}
	product["slug"] = "changed-slug"
	call("PUT", url, product, owner, 409)
	call("DELETE", url, nil, owner, 204)
	call("DELETE", url, nil, owner, 404)
	if len(items(public, nil)) != 5 {
		t.Fatal("deleted product is still public")
	}
}
