package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestRedirectPath(t *testing.T) {
	for _, pathname := range []string{"/", "/services/repair", "/en/terms", "/former-page.html"} {
		if !validRedirectPath(pathname) {
			t.Errorf("ordinary public path %q rejected", pathname)
		}
	}
	for _, pathname := range []string{
		"https://example.com", "//example.com", "/admin", "/API/bookings",
		"/_next/static", "/hy/about", "/sitemaps/en.xml", "/logo.jpg",
		"/one/../two", "/one/%2e%2e/two", "/one%2ftwo", "/one?query=1",
		"/one#anchor", "/one\\two", "/one/", "/one//two",
	} {
		if validRedirectPath(pathname) {
			t.Errorf("unsafe or reserved path %q accepted", pathname)
		}
	}
}

func TestSEOImageValidation(t *testing.T) {
	var imageBytes bytes.Buffer
	if err := png.Encode(&imageBytes, image.NewRGBA(image.Rect(0, 0, 5, 7))); err != nil {
		t.Fatal(err)
	}
	mime, dims, err := validateSEOImage(imageBytes.Bytes())
	if err != nil || mime != "image/png" || dims.Width != 5 || dims.Height != 7 {
		t.Fatalf("expected a 5×7 PNG, got %q, %v, %v", mime, dims, err)
	}
	for _, invalid := range [][]byte{
		[]byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`),
		imageBytes.Bytes()[:33],
	} {
		if _, _, err := validateSEOImage(invalid); err == nil {
			t.Fatal("invalid image was accepted")
		}
	}
}

func TestSEOAssets(t *testing.T) {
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
	schema := fmt.Sprintf("test_seo_%d", time.Now().UnixNano())
	if _, err := db.Exec(ctx, "create schema "+schema); err != nil {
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
	if err := migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	const origin = "https://911.test"
	const password = "an seo workspace password"
	if err := provision(ctx, pool, "seo-admin@example.com", password); err != nil {
		t.Fatal(err)
	}
	handler := newApp(pool, origin, true)
	var session *http.Cookie
	call := func(method, path, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, origin+path, strings.NewReader(body))
		if method != "GET" {
			req.Header.Set("Origin", origin)
			req.Header.Set("Content-Type", "application/json")
		}
		if session != nil {
			req.AddCookie(session)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("%s %s: want %d, got %d %s", method, path, status, w.Code, w.Body)
		}
		return w
	}
	call("GET", "/api/admin/seo/media", "", 401)
	session = call("POST", "/api/auth/login",
		`{"email":"seo-admin@example.com","password":"`+password+`"}`, 200).Result().Cookies()[0]
	call("POST", "/api/admin/users",
		`{"email":"seo-specialist@example.com","password":"`+password+`","role":"seo"}`, 201)
	session = call("POST", "/api/auth/login",
		`{"email":"seo-specialist@example.com","password":"`+password+`"}`, 200).Result().Cookies()[0]
	call("GET", "/api/admin/users", "", 403)

	var imageBytes bytes.Buffer
	if err := png.Encode(&imageBytes, image.NewRGBA(image.Rect(0, 0, 3, 4))); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("POST", origin+"/api/admin/seo/media", &imageBytes)
	req.Header.Set("Origin", origin)
	req.Header.Set("Content-Type", "image/png")
	req.Header.Set("X-Filename", url.PathEscape("Երևան.png"))
	req.AddCookie(session)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	var asset seoMedia
	if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &asset) != nil ||
		asset.Name != "Երևան.png" || asset.Height != 4 ||
		asset.URL != fmt.Sprintf("/api/public/media/%d", asset.ID) {
		t.Fatalf("unexpected asset upload response: %d %s", w.Code, w.Body)
	}
	media := call("GET", asset.URL, "", 200)
	if media.Header().Get("Content-Type") != "image/png" || media.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("unexpected media headers: %v", media.Header())
	}
	adminURL := fmt.Sprintf("/api/admin/seo/media/%d", asset.ID)
	call("PUT", adminURL, `{"name":"Storefront","alt":"Yerevan storefront"}`, 200)
	if mediaList := call("GET", "/api/admin/seo/media", "", 200); !strings.Contains(mediaList.Body.String(), "Yerevan storefront") {
		t.Fatal("media alt text was not saved")
	}
	call("PUT", "/api/admin/seo/about/en", `{"ogImage":"`+asset.URL+`"}`, 200)
	call("DELETE", adminURL, "", 409)
	call("DELETE", "/api/admin/seo/about/en", "", 200)
	call("DELETE", adminURL, "", 204)
	call("GET", asset.URL, "", 404)

	created := call("POST", "/api/admin/seo/redirects",
		`{"fromPath":"/old-about","toPath":"/about","statusCode":301,"enabled":true}`, 201)
	var redirect seoRedirect
	if err := json.Unmarshal(created.Body.Bytes(), &redirect); err != nil || redirect.ID == 0 {
		t.Fatalf("unexpected redirect response: %s", created.Body)
	}
	call("POST", "/api/admin/seo/redirects",
		`{"fromPath":"/about","toPath":"/old-about","statusCode":301,"enabled":true}`, 409)
	call("POST", "/api/admin/seo/redirects",
		`{"fromPath":"/another","toPath":"/old-about","statusCode":302,"enabled":true}`, 409)
	if found := call("GET", "/api/public/redirect?path=%2Fold-about", "", 200); !strings.Contains(found.Body.String(), "/about") {
		t.Fatalf("expected published redirect target: %s", found.Body)
	}
	redirects := call("GET", "/api/admin/seo/redirects", "", 200)
	var records []seoRedirect
	if err := json.Unmarshal(redirects.Body.Bytes(), &records); err != nil {
		t.Fatal(err)
	}
	hits := map[string]int64{}
	for _, record := range records {
		hits[record.FromPath] = record.Hits
	}
	if hits["/old-about"] != 1 || hits["/services/coffee-machine"] != 0 {
		t.Fatalf("expected one redirect hit: %s", redirects.Body)
	}
	if active := call("GET", "/api/public/redirects", "", 200); !strings.Contains(active.Body.String(), "/old-about") {
		t.Fatalf("expected active redirect source: %s", active.Body)
	}
	redirectURL := fmt.Sprintf("/api/admin/seo/redirects/%d", redirect.ID)
	call("PUT", redirectURL,
		`{"fromPath":"/old-about","toPath":"/about","statusCode":302,"enabled":false}`, 200)
	call("GET", "/api/public/redirect?path=%2Fold-about", "", 404)
	call("DELETE", redirectURL, "", 200)

	// Moving a service page keeps its SEO settings and redirects the old addresses, with no chain left behind.
	call("PUT", "/api/admin/seo/services.kofei-aparatneri-veranorogum/en", `{"title":"Coffee machine repair in Yerevan","description":"Repairs at home."}`, 200)
	call("PUT", "/api/admin/seo/pages/kofei-aparatneri-veranorogum/address", `{"slug":"about"}`, 422)
	call("PUT", "/api/admin/seo/pages/kofei-aparatneri-veranorogum/address", `{"slug":"Bad Slug"}`, 422)
	call("PUT", "/api/admin/seo/pages/kofei-aparatneri-veranorogum/address", `{"slug":"elektriki-carayutyun"}`, 409)
	call("PUT", "/api/admin/seo/pages/no-such-page/address", `{"slug":"another-page"}`, 404)
	call("PUT", "/api/admin/seo/pages/kofei-aparatneri-veranorogum/address", `{"slug":"surch-meqenaner"}`, 200)
	for from, to := range map[string]string{"/kofei-aparatneri-veranorogum": "/surch-meqenaner", "/en/kofei-aparatneri-veranorogum": "/en/surch-meqenaner",
		"/services/coffee-machine": "/surch-meqenaner"} {
		if found := call("GET", "/api/public/redirect?path="+url.QueryEscape(from), "", 200); !strings.Contains(found.Body.String(), `"`+to+`"`) {
			t.Fatalf("expected %s to redirect to %s: %s", from, to, found.Body)
		}
	}
	if seo := call("GET", "/api/public/seo?page=services.surch-meqenaner", "", 200); !strings.Contains(seo.Body.String(), "Coffee machine repair in Yerevan") {
		t.Fatalf("expected the SEO settings to follow the page: %s", seo.Body)
	}
	call("PUT", "/api/admin/seo/pages/surch-meqenaner/address", `{"slug":"kofei-aparatneri-veranorogum"}`, 200)
	call("GET", "/api/public/redirect?path=%2Fkofei-aparatneri-veranorogum", "", 404)

	// The header and footer menus.
	nav := `{"home":"Home","menu":[{"label":"Repairs","href":"services"},{"label":"Prices","href":"/contact#request"},{"label":"Partner","href":"https://example.com/"}],
	  "request":{"label":"Book","href":"/contact#request"},"serviceLabels":[{"slug":"kofei-aparatneri-veranorogum","label":"Coffee"}],
	  "footer":{"servicesTitle":"S","companyTitle":"C","contactTitle":"K","links":[{"label":"Terms","href":"/terms"}]}}`
	call("PUT", "/api/admin/navigation/en", nav, 200)
	if site := call("GET", "/api/public/site/en", "", 200); !strings.Contains(site.Body.String(), `"label":"Repairs"`) || !strings.Contains(site.Body.String(), `"label":"Coffee"`) {
		t.Fatalf("expected the saved menus: %s", site.Body)
	}
	for _, bad := range []string{
		strings.Replace(nav, `"href":"https://example.com/"`, `"href":"javascript:alert(1)"`, 1),
		strings.Replace(nav, `"href":"https://example.com/"`, `"href":"//evil.example"`, 1),
		strings.Replace(nav, `"label":"Repairs"`, `"label":" "`, 1),
		strings.Replace(nav, `"links":[{"label":"Terms","href":"/terms"}]`, `"links":[{"label":"Terms","href":"services"}]`, 1),
		strings.Replace(nav, `"slug":"kofei-aparatneri-veranorogum"`, `"slug":"Not a slug"`, 1),
	} {
		call("PUT", "/api/admin/navigation/en", bad, 422)
	}
	call("PUT", "/api/admin/navigation/xx", nav, 404)
}
