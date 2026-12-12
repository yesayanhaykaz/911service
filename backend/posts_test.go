package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPostValidation(t *testing.T) {
	base := func() postInput {
		return postInput{Kind: "guide", Slug: "descale-coffee-machine", Status: "published",
			Translations: map[string]postTranslation{"en": {Title: "How to descale", Tags: []string{"Coffee", "coffee", " "}}}}
	}
	in := base()
	if err := validatePost(&in); err != nil || in.PublishedAt == nil || len(in.Translations["en"].Tags) != 1 {
		t.Fatalf("valid post rejected or not normalized: %v %#v", err, in)
	}
	for name, change := range map[string]func(*postInput){
		"kind":       func(p *postInput) { p.Kind = "page" },
		"slug":       func(p *postInput) { p.Slug = "Bad Slug" },
		"status":     func(p *postInput) { p.Status = "scheduled" },
		"no title":   func(p *postInput) { p.Translations = map[string]postTranslation{"en": {Body: "text"}} },
		"empty":      func(p *postInput) { p.Translations = map[string]postTranslation{} },
		"locale":     func(p *postInput) { p.Translations["de"] = postTranslation{Title: "Hallo"} },
		"cover":      func(p *postInput) { p.CoverImage = "https://unsupported.example/a.jpg" },
		"source":     func(p *postInput) { p.Sources = []postSource{{Title: "x", URL: "javascript:alert(1)"}} },
		"title line": func(p *postInput) { p.Translations["en"] = postTranslation{Title: "a\nb"} },
	} {
		in := base()
		change(&in)
		if validatePost(&in) == nil {
			t.Errorf("%s: invalid post accepted", name)
		}
	}
	if readingMinutes("") != 0 || readingMinutes(strings.Repeat("word ", 201)) != 2 {
		t.Fatal("reading time is wrong")
	}
}

func TestPostsCRUD(t *testing.T) {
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
	schema := fmt.Sprintf("posts_test_%d", time.Now().UnixNano())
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
	decodeInto := func(w *httptest.ResponseRecorder, out any) {
		t.Helper()
		if err := json.Unmarshal(w.Body.Bytes(), out); err != nil {
			t.Fatal(err)
		}
	}

	owner := call("POST", "/api/auth/login", map[string]string{"email": "owner@example.com", "password": password}, nil, 200).Result().Cookies()[0]
	call("POST", "/api/admin/users", map[string]string{"email": "seo@example.com", "password": password, "role": "seo"}, owner, 201)
	call("POST", "/api/admin/users", map[string]string{"email": "ops@example.com", "password": password, "role": "operator"}, owner, 201)
	seo := call("POST", "/api/auth/login", map[string]string{"email": "seo@example.com", "password": password}, nil, 200).Result().Cookies()[0]
	ops := call("POST", "/api/auth/login", map[string]string{"email": "ops@example.com", "password": password}, nil, 200).Result().Cookies()[0]
	call("GET", "/api/admin/posts", nil, nil, 401)
	call("GET", "/api/admin/posts", nil, ops, 403)

	category := map[string]any{"slug": "coffee", "sortOrder": 10, "names": map[string]string{"hy": "Սուրճ", "ru": "Кофе", "en": "Coffee"}}
	var cat postCategory
	decodeInto(call("POST", "/api/admin/post-categories", category, seo, 201), &cat)
	call("POST", "/api/admin/post-categories", category, seo, 409)

	draft := map[string]any{
		"kind": "guide", "slug": "descale-coffee-machine", "status": "draft", "categoryId": cat.ID, "author": "Vardan",
		"productSlugs": []string{"kofei-aparatneri-veranorogum"}, "sources": []map[string]string{{"title": "Manual", "url": "https://example.com/manual"}},
		"translations": map[string]any{
			"en": map[string]any{"title": "How to descale a coffee machine", "excerpt": "Step by step.", "body": "## Why\n\nScale blocks water.", "tags": []string{"Coffee"}},
			"hy": map[string]any{"title": "Ինչպես մաքրել սուրճի մեքենան", "body": "## Ինչու"},
		},
	}
	var created post
	decodeInto(call("POST", "/api/admin/posts", draft, seo, 201), &created)
	if created.Category == nil || created.Category.Slug != "coffee" || created.PublishedAt != nil {
		t.Fatalf("created post is wrong: %#v", created)
	}
	call("POST", "/api/admin/posts", draft, seo, 409)
	var public []post
	decodeInto(call("GET", "/api/public/posts", nil, nil, 200), &public)
	if len(public) != 0 {
		t.Fatal("draft is public")
	}
	call("GET", "/api/public/posts/guide/descale-coffee-machine", nil, nil, 404)

	url := fmt.Sprintf("/api/admin/posts/%d", created.ID)
	draft["status"] = "published"
	draft["publishedAt"] = time.Now().Add(48 * time.Hour).UTC().Format(time.RFC3339)
	call("PUT", url, draft, seo, 200)
	call("GET", "/api/public/posts/guide/descale-coffee-machine", nil, nil, 404) // scheduled for later
	draft["publishedAt"] = nil
	call("PUT", url, draft, seo, 200)
	var detail post
	decodeInto(call("GET", "/api/public/posts/guide/descale-coffee-machine", nil, nil, 200), &detail)
	if detail.Translations["en"].Body == "" || detail.Translations["en"].ReadingMinutes != 1 || detail.PublishedAt == nil {
		t.Fatalf("public post incomplete: %#v", detail)
	}
	decodeInto(call("GET", "/api/public/posts", nil, nil, 200), &public)
	if len(public) != 1 || public[0].Translations["en"].Body != "" || public[0].Translations["en"].ReadingMinutes != 1 {
		t.Fatalf("public listing should omit bodies: %#v", public)
	}

	// Moving a published post leaves permanent redirects at its earlier addresses.
	draft["kind"] = "blog"
	draft["slug"] = "coffee-machine-descaling"
	call("PUT", url, draft, seo, 200)
	var target struct {
		ToPath     string `json:"toPath"`
		StatusCode int    `json:"statusCode"`
	}
	decodeInto(call("GET", "/api/public/redirect?path=/en/guides/descale-coffee-machine", nil, nil, 200), &target)
	if target.ToPath != "/en/blog/coffee-machine-descaling" || target.StatusCode != 301 {
		t.Fatalf("missing redirect after move: %#v", target)
	}
	call("GET", "/api/public/posts/blog/coffee-machine-descaling", nil, nil, 200)

	draft["productSlugs"] = []string{"missing-product"}
	call("PUT", url, draft, seo, 422)
	draft["productSlugs"] = []string{}
	call("DELETE", fmt.Sprintf("/api/admin/post-categories/%d", cat.ID), nil, seo, 204)
	var updated post
	decodeInto(call("PUT", url, func() map[string]any { d := draft; delete(d, "categoryId"); return d }(), seo, 200), &updated)
	if updated.Category != nil {
		t.Fatal("deleted category is still linked")
	}
	call("DELETE", url, nil, seo, 204)
	call("DELETE", url, nil, seo, 404)
	if !strings.Contains(call("GET", "/api/admin/audit", nil, owner, 200).Body.String(), "post_deleted") {
		t.Fatal("post deletion was not audited")
	}
}
