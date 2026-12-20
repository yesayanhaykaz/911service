package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type app struct {
	db            *pgxpool.Pool
	origin        string
	secure        bool
	trustProxy    bool
	passwordSlots chan struct{}
	dummyHash     string
	seo           *seoStore
	getenv        func(string) string
	client        *http.Client
	graphURL      string
	indexNowURL   string
	eventSlots    chan struct{}
}

type staff struct {
	ID     int64  `json:"id"`
	Email  string `json:"email"`
	Role   string `json:"role"`
	Active bool   `json:"active"`
}

func newApp(db *pgxpool.Pool, origin string, secure bool, proxy ...bool) http.Handler {
	a := &app{db: db, origin: origin, secure: secure, trustProxy: len(proxy) > 0 && proxy[0], passwordSlots: make(chan struct{}, 4), dummyHash: hashPassword("dummy credential"),
		seo: &seoStore{}, getenv: os.Getenv, client: &http.Client{Timeout: 10 * time.Second},
		graphURL: "https://graph.facebook.com", indexNowURL: "https://api.indexnow.org/indexnow", eventSlots: make(chan struct{}, 8)}
	m := http.NewServeMux()
	m.HandleFunc("GET /health/live", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, map[string]string{"status": "ok"}) })
	m.HandleFunc("GET /health/ready", func(w http.ResponseWriter, r *http.Request) {
		if err := a.db.Ping(r.Context()); err != nil {
			problem(w, 503, "Database unavailable")
			return
		}
		writeJSON(w, 200, map[string]string{"status": "ok"})
	})
	m.HandleFunc("GET /api/public/site/{locale}", a.site)
	m.HandleFunc("GET /api/public/seo", a.listSEO)
	m.HandleFunc("GET /api/public/catalog", a.publicCatalog)
	m.HandleFunc("GET /api/public/posts", a.publicPosts)
	m.HandleFunc("GET /api/public/posts/{kind}/{slug}", a.publicPost)
	m.HandleFunc("GET /api/public/post-categories", a.publicPostCategories)
	m.HandleFunc("GET /api/public/media/{id}", a.serveSEOMedia)
	m.HandleFunc("GET /api/public/redirect", a.lookupSEORedirect)
	m.HandleFunc("GET /api/public/redirects", a.listPublicSEORedirects)
	m.HandleFunc("GET /api/public/vcard", a.vcard)
	m.HandleFunc("GET /api/public/seo-settings", a.publicSEOSettings)
	m.HandleFunc("POST /api/public/events", a.publicEvent)
	m.HandleFunc("POST /api/public/collect", a.collect)
	m.HandleFunc("GET /api/admin/analytics/report", a.require("analytics", a.analyticsReport))
	m.HandleFunc("GET /api/admin/analytics/live", a.require("analytics", a.analyticsLive))
	m.HandleFunc("GET /api/admin/analytics/sessions", a.require("analytics", a.analyticsSessions))
	m.HandleFunc("GET /api/admin/analytics/sessions/{id}", a.require("analytics", a.analyticsSession))
	m.HandleFunc("GET /api/admin/analytics/heatmap", a.require("analytics", a.analyticsHeatmap))
	m.HandleFunc("POST /api/public/bookings", a.createBooking)
	m.HandleFunc("POST /api/public/booking-photos", a.addBookingPhoto)
	m.HandleFunc("POST /api/auth/login", a.login)
	m.HandleFunc("GET /api/auth/me", a.require("", func(w http.ResponseWriter, r *http.Request, u staff) { writeJSON(w, 200, u) }))
	m.HandleFunc("POST /api/auth/logout", a.require("", a.logout))
	m.HandleFunc("PUT /api/auth/password", a.require("", a.changePassword))
	m.HandleFunc("GET /api/admin/users", a.require("users", a.listUsers))
	m.HandleFunc("POST /api/admin/users", a.require("users", a.createUser))
	m.HandleFunc("PATCH /api/admin/users/{id}", a.require("users", a.updateUser))
	m.HandleFunc("GET /api/admin/audit", a.require("users", a.listAudit))
	m.HandleFunc("GET /api/admin/bookings", a.require("bookings", a.listBookings))
	m.HandleFunc("PATCH /api/admin/bookings/{id}", a.require("bookings", a.updateBooking))
	m.HandleFunc("GET /api/admin/bookings/{id}/photos/{photo}", a.require("bookings", a.bookingPhoto))
	m.HandleFunc("PUT /api/admin/content/{locale}/{section}", a.require("content", a.updateContent))
	m.HandleFunc("PUT /api/admin/settings", a.require("content", a.updateSettings))
	m.HandleFunc("GET /api/admin/products", a.require("products", a.listProducts))
	m.HandleFunc("POST /api/admin/products", a.require("products", a.createProduct))
	m.HandleFunc("PUT /api/admin/products/{id}", a.require("products", a.updateProduct))
	m.HandleFunc("DELETE /api/admin/products/{id}", a.require("products", a.deleteProduct))
	m.HandleFunc("GET /api/admin/posts", a.require("seo", a.listPosts))
	m.HandleFunc("POST /api/admin/posts", a.require("seo", a.createPost))
	m.HandleFunc("PUT /api/admin/posts/{id}", a.require("seo", a.updatePost))
	m.HandleFunc("DELETE /api/admin/posts/{id}", a.require("seo", a.deletePost))
	m.HandleFunc("GET /api/admin/post-categories", a.require("seo", a.listPostCategories))
	m.HandleFunc("POST /api/admin/post-categories", a.require("seo", a.createPostCategory))
	m.HandleFunc("PUT /api/admin/post-categories/{id}", a.require("seo", a.updatePostCategory))
	m.HandleFunc("DELETE /api/admin/post-categories/{id}", a.require("seo", a.deletePostCategory))
	m.HandleFunc("GET /api/admin/seo/pages", a.require("seo", a.seoPages))
	m.HandleFunc("PUT /api/admin/seo/pages/{slug}/address", a.require("seo", a.changeServiceAddress))
	m.HandleFunc("PUT /api/admin/navigation/{locale}", a.require("seo", a.updateNavigation))
	m.HandleFunc("GET /api/admin/seo/overrides", a.require("seo", a.listSEOOverrides))
	m.HandleFunc("PUT /api/admin/seo/indexing", a.require("seoSettings", a.updateIndexing))
	m.HandleFunc("GET /api/admin/seo/settings", a.require("seoSettings", a.getSEOSettings))
	m.HandleFunc("PUT /api/admin/seo/settings", a.require("seoSettings", a.updateSEOSettings))
	m.HandleFunc("POST /api/admin/seo/indexnow/key", a.require("seoSettings", a.generateIndexNowKey))
	m.HandleFunc("POST /api/admin/seo/indexnow", a.require("seoSettings", a.submitIndexNow))
	m.HandleFunc("PUT /api/admin/seo/{page}/{locale}", a.require("seo", a.updateSEO))
	m.HandleFunc("PATCH /api/admin/seo/{page}/{locale}", a.require("seo", a.patchSEO))
	m.HandleFunc("DELETE /api/admin/seo/{page}/{locale}", a.require("seo", a.deleteSEO))
	m.HandleFunc("GET /api/admin/seo/media", a.require("seo", a.listSEOMedia))
	m.HandleFunc("POST /api/admin/seo/media", a.require("seo", a.createSEOMedia))
	m.HandleFunc("PUT /api/admin/seo/media/{id}", a.require("seo", a.updateSEOMedia))
	m.HandleFunc("DELETE /api/admin/seo/media/{id}", a.require("seo", a.deleteSEOMedia))
	m.HandleFunc("GET /api/admin/seo/redirects", a.require("seo", a.listSEORedirects))
	m.HandleFunc("POST /api/admin/seo/redirects", a.require("seo", a.createSEORedirect))
	m.HandleFunc("PUT /api/admin/seo/redirects/{id}", a.require("seo", a.updateSEORedirect))
	m.HandleFunc("DELETE /api/admin/seo/redirects/{id}", a.require("seo", a.deleteSEORedirect))
	m.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) { problem(w, 404, "Endpoint not found") })
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Robots-Tag", "noindex")
		if r.Method != "GET" && r.Method != "HEAD" && r.Header.Get("Origin") != a.origin {
			problem(w, 403, "Request origin is not allowed")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		m.ServeHTTP(w, r.WithContext(ctx))
	})
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(data); err != nil {
		slog.Error("encode response", "error", err)
	}
}
func problem(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
func failure(w http.ResponseWriter, r *http.Request, err error) {
	// Database errors can include submitted credentials or personal data in their detail.
	slog.Error("request failed", "method", r.Method, "route", r.Pattern, "error_type", fmt.Sprintf("%T", err))
	problem(w, 500, "An unexpected error occurred")
}
func decode(w http.ResponseWriter, r *http.Request, out any, limit int64) bool {
	kind, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if kind != "application/json" {
		problem(w, 415, "Expected application/json")
		return false
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	d.DisallowUnknownFields()
	err := d.Decode(out)
	if err == nil {
		if tail := d.Decode(new(any)); tail == io.EOF {
			return true
		} else {
			err = tail
		}
	}
	var size *http.MaxBytesError
	if errors.As(err, &size) {
		problem(w, 413, "Request is too large")
	} else {
		problem(w, 400, "Invalid JSON request")
	}
	return false
}
func parseID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id < 1 {
		problem(w, 404, "Record not found")
		return 0, false
	}
	return id, true
}
func (a *app) ip(r *http.Request) string {
	if a.trustProxy {
		if ip := net.ParseIP(r.Header.Get("X-Real-IP")); ip != nil {
			return ip.String()
		}
	}
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	return ip
}
func (a *app) allow(w http.ResponseWriter, r *http.Request, key string, limit, seconds int) bool {
	sum := fmt.Sprintf("%x", sha256.Sum256([]byte(key)))
	var hits int
	err := a.db.QueryRow(r.Context(), `INSERT INTO request_limits(key,hits,expires_at) VALUES ($1,1,now()+make_interval(secs=>$2))
 ON CONFLICT (key) DO UPDATE SET hits=CASE WHEN request_limits.expires_at<=now() THEN 1 ELSE least(request_limits.hits,$3)+1 END,
 expires_at=CASE WHEN request_limits.expires_at<=now() THEN excluded.expires_at ELSE request_limits.expires_at END RETURNING hits`, sum, seconds, limit).Scan(&hits)
	if err != nil {
		failure(w, r, err)
		return false
	}
	if hits > limit {
		w.Header().Set("Retry-After", strconv.Itoa(seconds))
		problem(w, 429, "Too many requests. Try again later")
		return false
	}
	return true
}
func rowsJSON(w http.ResponseWriter, r *http.Request, db *pgxpool.Pool, query string, args ...any) {
	var result json.RawMessage
	if err := db.QueryRow(r.Context(), query, args...).Scan(&result); err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, result)
}
func isMissing(err error) bool { return errors.Is(err, pgx.ErrNoRows) }
