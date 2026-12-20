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

func TestClassify(t *testing.T) {
	cases := []struct{ landing, ref, want string }{
		{"https://911.test/", "", "direct"},
		{"https://911.test/", "https://www.google.com/", "organic"},
		{"https://911.test/?gclid=abc", "https://www.google.com/", "paid_search"},
		{"https://911.test/?utm_source=facebook&utm_medium=cpc", "", "paid_social"},
		{"https://911.test/", "https://l.facebook.com/", "social"},
		{"https://911.test/", "https://chatgpt.com/", "ai"},
		{"https://911.test/?utm_medium=email", "", "email"},
		{"https://911.test/", "https://example.org/list", "referral"},
		{"https://911.test/", "https://911.test/contact", "direct"},
	}
	for _, c := range cases {
		if got := classify(c.landing, c.ref, "911.test").channel; got != c.want {
			t.Errorf("classify(%q, %q) = %q, want %q", c.landing, c.ref, got, c.want)
		}
	}
	if c := parseAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"); c.device != "mobile" || c.os != "iOS" || c.browser != "Safari" {
		t.Errorf("iPhone parsed as %+v", c)
	}
	if c := parseAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0"); c.device != "desktop" || c.os != "Windows" || c.browser != "Edge" {
		t.Errorf("Edge parsed as %+v", c)
	}
}

func TestAnalytics(t *testing.T) {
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
	schema := fmt.Sprintf("test_analytics_%d", time.Now().UnixNano())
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
	if err := migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	const origin = "https://911.test"
	const password = "a very long test password"
	if err := provision(ctx, pool, "owner@example.com", password); err != nil {
		t.Fatal(err)
	}
	handler := newApp(pool, origin, true)
	const phone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1"
	call := func(method, path, body, agent string, cookie *http.Cookie, status int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, origin+path, bytes.NewBufferString(body))
		req.RemoteAddr = "127.0.0.1:53421"
		req.Header.Set("User-Agent", agent)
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
	now := time.Now().UnixMilli()
	batch := fmt.Sprintf(`{"sid":"sessionAAAAAAAAAAAA1","now":%d,"ctx":{"url":"https://911.test/coffee?utm_source=google&utm_medium=cpc","ref":"https://www.google.com/","lang":"ru","tz":"Asia/Yerevan","sw":390,"sh":844},
	 "e":[{"t":"pageview","ts":%d,"p":"/coffee","pv":"pv01","ti":"Coffee","l":"service"},{"t":"engage","pv":"pv01","ms":42000,"s":75},
	 {"t":"call","ts":%d,"p":"/coffee","pv":"pv01","l":"Call","g":"tel:+37400","z":"sticky","x":0.3,"y":900,"vw":390,"dh":2400},
	 {"t":"return","ts":%d,"p":"/coffee","l":"call","v":120000},{"t":"unknown","p":"/"}]}`, now, now-90000, now-30000, now)
	call("POST", "/api/public/collect", batch, phone, nil, 204)
	call("POST", "/api/public/collect", `{"sid":"bad","e":[{"t":"pageview"}]}`, phone, nil, 422)
	call("POST", "/api/public/collect", strings.Replace(batch, "sessionAAAAAAAAAAAA1", "sessionBOTBOTBOTBOT1", 1), "Googlebot/2.1", nil, 204)

	var channel, device string
	var pageviews, contacts int
	var engaged int64
	if err := pool.QueryRow(ctx, `SELECT channel,device,pageviews,contacts,engaged_ms FROM analytics_sessions WHERE id='sessionAAAAAAAAAAAA1'`).Scan(&channel, &device, &pageviews, &contacts, &engaged); err != nil {
		t.Fatal(err)
	}
	if channel != "paid_search" || device != "mobile" || pageviews != 1 || contacts != 1 || engaged != 42000 {
		t.Fatalf("session recorded as %s %s %d %d %d", channel, device, pageviews, contacts, engaged)
	}
	var bots int
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM analytics_sessions WHERE id='sessionBOTBOTBOTBOT1'`).Scan(&bots)
	if bots != 0 {
		t.Fatal("bot traffic was recorded")
	}

	call("GET", "/api/admin/analytics/report", "", phone, nil, 401)
	login := call("POST", "/api/auth/login", `{"email":"owner@example.com","password":"`+password+`"}`, phone, nil, 200)
	cookie := login.Result().Cookies()[0]
	// Staff browsing the site is not counted.
	call("POST", "/api/public/collect", strings.Replace(batch, "sessionAAAAAAAAAAAA1", "sessionSTAFFSTAFFSTA", 1), phone, cookie, 204)
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM analytics_sessions WHERE id='sessionSTAFFSTAFFSTA'`).Scan(&bots)
	if bots != 0 {
		t.Fatal("staff traffic was recorded")
	}
	var report map[string]json.RawMessage
	if err := json.Unmarshal(call("GET", "/api/admin/analytics/report", "", phone, cookie, 200).Body.Bytes(), &report); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"kpis", "series", "funnel", "callStats", "returns", "pages", "channels", "vitals", "form"} {
		if _, ok := report[key]; !ok {
			t.Fatalf("report is missing %s", key)
		}
	}
	if !strings.Contains(string(report["callStats"]), `"k":"call"`) || !strings.Contains(string(report["returns"]), `"median_away":120`) {
		t.Fatalf("call statistics are wrong: %s %s", report["callStats"], report["returns"])
	}
	call("GET", "/api/admin/analytics/report?from=2026-13-01", "", phone, cookie, 422)
	call("GET", "/api/admin/analytics/live", "", phone, cookie, 200)
	if body := call("GET", "/api/admin/analytics/sessions?only=calls", "", phone, cookie, 200).Body.String(); !strings.Contains(body, "sessionAAAAAAAAAAAA1") {
		t.Fatal("the visit list is missing the call session")
	}
	if body := call("GET", "/api/admin/analytics/sessions/sessionAAAAAAAAAAAA1", "", phone, cookie, 200).Body.String(); !strings.Contains(body, `"type":"call"`) || strings.Contains(body, `"visitor"`) {
		t.Fatal("the visit journey is wrong")
	}
	call("GET", "/api/admin/analytics/sessions/missingmissingmissing", "", phone, cookie, 404)
	if body := call("GET", "/api/admin/analytics/heatmap?path=/coffee", "", phone, cookie, 200).Body.String(); !strings.Contains(body, `"call"`) {
		t.Fatal("the heatmap is missing the click")
	}
}
