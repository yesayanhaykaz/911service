package main

import (
	"bytes"
	"context"
	"encoding/base64"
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

func TestApplication(t *testing.T) {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL is required for the PostgreSQL integration suite")
	}
	ctx := context.Background()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	schema := fmt.Sprintf("test_%d", time.Now().UnixNano())
	if _, err = db.Exec(ctx, "create schema "+schema); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(ctx, "drop schema "+schema+" cascade")
	cfg := db.Config()
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	for i := 0; i < 2; i++ {
		if err := migrate(ctx, pool); err != nil {
			t.Fatal(err)
		}
	}
	const origin = "https://911.test"
	const password = "a very long test password"
	if err := provision(ctx, pool, "owner@example.com", password); err != nil {
		t.Fatal(err)
	}
	handler := newApp(pool, origin, true)
	call := func(method, path, body string, cookie *http.Cookie, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, origin+path, bytes.NewBufferString(body))
		req.RemoteAddr = "127.0.0.1:53421"
		if method != "GET" {
			req.Header.Set("Origin", origin)
			req.Header.Set("Content-Type", "application/json")
		}
		if cookie != nil {
			req.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("%s %s: want %d, got %d %s", method, path, status, w.Code, w.Body.String())
		}
		return w
	}
	call("GET", "/health/ready", "", nil, 200)
	site := call("GET", "/api/public/site/hy", "", nil, 200)
	if !strings.Contains(site.Body.String(), `"requestForm"`) || strings.Contains(site.Body.String(), `"servicePages"`) {
		t.Fatal("the redesigned website copy is missing")
	}
	if catalog := call("GET", "/api/public/catalog", "", nil, 200).Body.String(); !strings.Contains(catalog, "kofei-aparatneri-veranorogum") ||
		!strings.Contains(catalog, "Pump replacement") || !strings.Contains(catalog, "Coffee Machine Repair") {
		t.Fatal("missing seeded services, or the redesign lost their repair lists")
	}
	if catalog := call("GET", "/api/public/catalog", "", nil, 200).Body.String(); !strings.Contains(catalog, "Սրճեփ մեքենաների վերանորոգում") ||
		strings.Contains(catalog, "ապարատ") || !strings.Contains(catalog, "Roborock") || !strings.Contains(catalog, "Power upgrade from 7 kW to 22 kW") {
		t.Fatal("the service texts were not updated")
	}
	if hy := call("GET", "/api/public/site/hy", "", nil, 200).Body.String(); !strings.Contains(hy, "Սրճեփ մեքենաներ") || strings.Contains(hy, "ապարատ") {
		t.Fatal("the Armenian site texts were not updated")
	}
	call("GET", "/api/admin/users", "", nil, 401)
	call("POST", "/api/public/bookings", `{"name":"A","phone":"invalid","locale":"hy"}`, nil, 422)
	call("POST", "/api/public/bookings", `{"name":"Ani","phone":"+374 55 123 456","locale":"hy"}`, nil, 422)
	bookingBody := `{"name":"Ani","phone":"+374 55 123 456","device":"Iron","problem":"No steam","locale":"hy","requestKey":"ca6df8cb-768d-45e4-bbe5-2c4dc53b1d2a"}`
	booking := call("POST", "/api/public/bookings", bookingBody, nil, 201)
	retry := call("POST", "/api/public/bookings", bookingBody, nil, 201)
	if retry.Body.String() != booking.Body.String() {
		t.Fatal("the booking was duplicated on retry")
	}
	call("POST", "/api/public/bookings", strings.Replace(bookingBody, "No steam", "No power", 1), nil, 409)
	var item struct{ ID int }
	if err := json.Unmarshal(booking.Body.Bytes(), &item); err != nil || item.ID < 1 {
		t.Fatal("missing booking ID", err)
	}
	// The name is optional, and a request can carry the fault type and address.
	call("POST", "/api/public/bookings", `{"phone":"+374 55 123 457","device":"Coffee machine","fault":"Not heating","address":"Arabkir","locale":"en"}`, nil, 201)
	pixel, _ := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=")
	upload := func(key string, data []byte, status int) {
		t.Helper()
		req := httptest.NewRequest("POST", origin+"/api/public/booking-photos?key="+key, bytes.NewReader(data))
		req.RemoteAddr = "127.0.0.1:53421"
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "image/png")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("photo upload: want %d, got %d %s", status, w.Code, w.Body.String())
		}
	}
	const bookingKey = "ca6df8cb-768d-45e4-bbe5-2c4dc53b1d2a"
	upload(bookingKey, []byte("not an image"), 422)
	upload("1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", pixel, 404)
	for range 3 {
		upload(bookingKey, pixel, 201)
	}
	upload(bookingKey, pixel, 422)

	call("POST", "/api/auth/login", `{"email":"owner@example.com","password":"incorrect"}`, nil, 401)
	owner := call("POST", "/api/auth/login", `{"email":"owner@example.com","password":"`+password+`"}`, nil, 200).Result().Cookies()[0]
	if !owner.HttpOnly || !owner.Secure || owner.SameSite != http.SameSiteLaxMode {
		t.Fatal("insecure session cookie")
	}
	call("POST", "/api/admin/users", `{"email":"editor@example.com","password":"`+password+`","role":"editor"}`, owner, 201)
	call("POST", "/api/admin/users", `{"email":"operator@example.com","password":"`+password+`","role":"operator"}`, owner, 201)
	editor := call("POST", "/api/auth/login", `{"email":"editor@example.com","password":"`+password+`"}`, nil, 200).Result().Cookies()[0]
	operator := call("POST", "/api/auth/login", `{"email":"operator@example.com","password":"`+password+`"}`, nil, 200).Result().Cookies()[0]
	call("POST", "/api/admin/users", `{"email":"seo@example.com","password":"`+password+`","role":"seo"}`, owner, 201)
	specialist := call("POST", "/api/auth/login", `{"email":"seo@example.com","password":"`+password+`"}`, nil, 200).Result().Cookies()[0]
	call("GET", "/api/admin/seo/pages", "", specialist, 200)
	call("GET", "/api/admin/products", "", specialist, 403)
	call("GET", "/api/admin/users", "", specialist, 403)
	call("GET", "/api/admin/bookings", "", specialist, 403)
	call("PUT", "/api/admin/settings", `{}`, specialist, 403)
	call("PATCH", "/api/admin/seo/contact/en", `{"bodyMarkdown":"## Contact help","h1":"Helpful heading"}`, specialist, 200)
	call("PATCH", "/api/admin/seo/contact/en", `{"title":"Contact metadata","focusKeyword":"repair"}`, specialist, 200)
	call("PATCH", "/api/admin/seo/contact/en", `{"unexpected":true}`, specialist, 400)
	group := call("GET", "/api/public/seo?page=contact", "", nil, 200).Body.String()
	if !strings.Contains(group, "Helpful heading") || !strings.Contains(group, "Contact metadata") || !strings.Contains(group, "## Contact help") {
		t.Fatal("Saving metadata overwrote the page text")
	}
	call("PUT", "/api/admin/seo/indexing", `{"siteIndexable":true}`, specialist, 200)
	testSEOSettings(t, call, specialist, editor, operator)
	call("GET", "/api/admin/users", "", editor, 403)
	call("GET", "/api/admin/bookings", "", editor, 403)
	call("GET", "/api/admin/bookings", "", operator, 200)
	path := fmt.Sprintf("/api/admin/bookings/%d", item.ID)
	call("PATCH", path, `{"status":"confirmed","notes":"Called customer"}`, operator, 200)
	call("PATCH", path, `{"status":"invalid","notes":""}`, operator, 422)
	call("PUT", "/api/admin/seo/about/en", `{"title":"Managed SEO","noindex":true}`, operator, 403)
	call("PUT", "/api/admin/seo/about/en", `{"title":"Managed SEO","noindex":true,"faqs":[{"question":"Warranty?","answer":"Six months"}]}`, editor, 200)
	call("PUT", "/api/admin/seo/about/en", `{"canonical":"javascript:alert(1)"}`, editor, 422)
	seo := call("GET", "/api/public/seo", "", nil, 200)
	if !strings.Contains(seo.Body.String(), "Managed SEO") {
		t.Fatal("published SEO missing")
	}
	call("PUT", "/api/admin/content/en/home", `{"title":"Broken content"}`, editor, 422)
	call("PUT", "/api/admin/content/en/hero", `{"title":"Retired section"}`, editor, 404)
	full := call("GET", "/api/public/site/en", "", nil, 200)
	var siteData struct {
		Content  map[string]json.RawMessage
		Settings settings
	}
	if err := json.Unmarshal(full.Body.Bytes(), &siteData); err != nil {
		t.Fatal(err)
	}
	var contact map[string]json.RawMessage
	if err := json.Unmarshal(siteData.Content["contactPage"], &contact); err != nil {
		t.Fatal(err)
	}
	contact["title"], err = json.Marshal("Test heading")
	if err != nil {
		t.Fatal(err)
	}
	updated, err := json.Marshal(contact)
	if err != nil {
		t.Fatal(err)
	}
	call("PUT", "/api/admin/content/en/contactPage", string(updated), editor, 200)
	if !strings.Contains(call("GET", "/api/public/site/en", "", nil, 200).Body.String(), "Test heading") {
		t.Fatal("content edit not published")
	}
	*siteData.Settings.BookingEnabled = false
	payload, err := json.Marshal(siteData.Settings)
	if err != nil {
		t.Fatal(err)
	}
	call("PUT", "/api/admin/settings", string(payload), editor, 200)
	call("POST", "/api/public/bookings", strings.Replace(bookingBody, "ca6df8cb", "ba6df8cb", 1), nil, 503)
	call("POST", "/api/public/bookings", bookingBody, nil, 201)
	if filtered := call("GET", "/api/public/seo?page=contact", "", nil, 200).Body.String(); strings.Contains(filtered, "Managed SEO") {
		t.Fatal("page filtering is ignored")
	}
	if summary := call("GET", "/api/public/seo?summary=1", "", nil, 200).Body.String(); !strings.Contains(summary, "noindex") || strings.Contains(summary, "Managed SEO") {
		t.Fatal("SEO index fields invalid")
	}
	var member staff
	if err := json.Unmarshal(call("GET", "/api/auth/me", "", operator, 200).Body.Bytes(), &member); err != nil {
		t.Fatal(err)
	}
	call("PATCH", fmt.Sprintf("/api/admin/users/%d", member.ID), `{"role":"operator","active":false}`, owner, 200)
	call("GET", "/api/auth/me", "", operator, 401)
	call("PUT", "/api/auth/password", `{"current":"`+password+`","password":"replacement-long-password"}`, editor, 204)
	call("GET", "/api/auth/me", "", editor, 401)
	call("GET", "/api/admin/audit", "", owner, 200)
	req := httptest.NewRequest("POST", origin+"/api/auth/logout", nil)
	req.Header.Set("Origin", "https://other.test")
	req.AddCookie(owner)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != 403 {
		t.Fatalf("cross-site mutation status %d", w.Code)
	}
	call("POST", "/api/auth/logout", "", owner, 204)
	call("GET", "/api/auth/me", "", owner, 401)
}
