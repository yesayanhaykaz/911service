package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

const graphAPIVersion = "v21.0"

var (
	eventIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)
	fbpPattern     = regexp.MustCompile(`^fb\.[0-9]\.[0-9]{10,16}\.[0-9]{1,32}$`)
	fbcPattern     = regexp.MustCompile(`^fb\.[0-9]\.[0-9]{10,16}\.[A-Za-z0-9_-]{1,500}$`)
)

// eventTracking is sent by the browser after the visitor accepts marketing cookies.
// EventID matches the Pixel's eventID so Meta keeps only one copy of each event.
type eventTracking struct {
	EventID string `json:"eventId"`
	URL     string `json:"url"`
	Fbp     string `json:"fbp"`
	Fbc     string `json:"fbc"`
}

type serverEvent struct {
	Name, EventID, URL, IP, UserAgent, Fbp, Fbc, Phone string
	Time                                               time.Time
}

func (a *app) validEventURL(value string) bool {
	u, err := url.Parse(value)
	return err == nil && len(value) <= 2000 && strings.EqualFold(u.Scheme+"://"+u.Host, a.origin) && u.User == nil
}

// normalizePhone produces the E.164 digits Meta expects before hashing.
func normalizePhone(phone string) string {
	digits := digitsOnly.ReplaceAllString(phone, "")
	if strings.HasPrefix(digits, "00") {
		digits = digits[2:]
	} else if len(digits) == 9 && strings.HasPrefix(digits, "0") {
		digits = "374" + digits[1:]
	}
	return digits
}

func sha256Hex(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

// metaEventPayload builds the Conversions API request body.
func metaEventPayload(ev serverEvent, token, testCode string) ([]byte, error) {
	user := map[string]any{"client_ip_address": ev.IP, "client_user_agent": ev.UserAgent}
	if fbpPattern.MatchString(ev.Fbp) {
		user["fbp"] = ev.Fbp
	}
	if fbcPattern.MatchString(ev.Fbc) {
		user["fbc"] = ev.Fbc
	}
	if phone := normalizePhone(ev.Phone); len(phone) >= 7 {
		user["ph"] = []string{sha256Hex(phone)}
	}
	body := map[string]any{
		"data": []map[string]any{{
			"event_name": ev.Name, "event_time": ev.Time.Unix(), "event_id": ev.EventID,
			"action_source": "website", "event_source_url": ev.URL, "user_data": user,
		}},
		"access_token": token,
	}
	if testCode != "" {
		body["test_event_code"] = testCode
	}
	return json.Marshal(body)
}

// sendServerEvent forwards an event to the Meta Conversions API in the background.
func (a *app) sendServerEvent(ctx context.Context, ev serverEvent) {
	snap, err := a.seoState(ctx)
	if err != nil || snap.effective.MetaPixel == "" || snap.token == "" {
		return
	}
	select {
	case a.eventSlots <- struct{}{}:
	default:
		slog.Warn("dropping server event because the queue is full")
		return
	}
	pixel, token, testCode := snap.effective.MetaPixel, snap.token, snap.effective.MetaTestEventCode
	go func() {
		defer func() { <-a.eventSlots }()
		body, err := metaEventPayload(ev, token, testCode)
		if err != nil {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		defer cancel()
		req, err := http.NewRequestWithContext(ctx, "POST", a.graphURL+"/"+graphAPIVersion+"/"+pixel+"/events", bytes.NewReader(body))
		if err != nil {
			return
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := a.client.Do(req)
		if err != nil {
			slog.Warn("Meta Conversions API request failed", "event", ev.Name)
			return
		}
		defer res.Body.Close()
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 64*1024))
		if res.StatusCode >= 300 {
			slog.Warn("Meta Conversions API rejected an event", "event", ev.Name, "status", res.StatusCode)
		}
	}()
}

func (a *app) trackedEvent(r *http.Request, name string, t *eventTracking, phone string) (serverEvent, bool) {
	if t == nil || !eventIDPattern.MatchString(t.EventID) || !a.validEventURL(t.URL) {
		return serverEvent{}, false
	}
	ua := r.Header.Get("User-Agent")
	if len(ua) > 512 {
		ua = ua[:512]
	}
	return serverEvent{Name: name, EventID: t.EventID, URL: t.URL, IP: a.ip(r), UserAgent: ua,
		Fbp: t.Fbp, Fbc: t.Fbc, Phone: phone, Time: time.Now()}, true
}

// publicEvent accepts browser events (phone or WhatsApp contact) to mirror server-side.
func (a *app) publicEvent(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Event string `json:"event"`
		eventTracking
	}
	if !decode(w, r, &in, 4096) {
		return
	}
	if in.Event != "Contact" {
		problem(w, 422, "Unsupported event")
		return
	}
	if !a.allow(w, r, "event-ip:"+a.ip(r), 60, 3600) {
		return
	}
	ev, ok := a.trackedEvent(r, in.Event, &in.eventTracking, "")
	if !ok {
		problem(w, 422, "Invalid event")
		return
	}
	a.sendServerEvent(r.Context(), ev)
	w.WriteHeader(204)
}

// submitIndexNow notifies IndexNow-enabled search engines (Bing, Yandex and others) about changed URLs.
func (a *app) submitIndexNow(w http.ResponseWriter, r *http.Request, u staff) {
	var in struct {
		URLs []string `json:"urls"`
	}
	if !decode(w, r, &in, 1024*1024) {
		return
	}
	if !a.allow(w, r, fmt.Sprintf("indexnow:%d", u.ID), 30, 3600) {
		return
	}
	snap, err := a.seoState(r.Context())
	if err != nil {
		failure(w, r, err)
		return
	}
	key := snap.effective.IndexNowKey
	if key == "" {
		writeJSON(w, 422, map[string]string{"error": "Generate an IndexNow key first", "field": "indexNowKey"})
		return
	}
	var urls []string
	seen := map[string]bool{}
	for i, raw := range in.URLs {
		value, err := sitemapURL(raw, a.origin)
		if err != nil {
			writeJSON(w, 422, map[string]string{"error": fmt.Sprintf("URL %d: %q %s", i+1, truncate(raw, 80), err), "field": "indexNowURLs"})
			return
		}
		if !seen[value] {
			seen[value] = true
			urls = append(urls, value)
		}
	}
	if len(urls) == 0 || len(urls) > 10000 {
		writeJSON(w, 422, map[string]string{"error": "Submit between 1 and 10,000 URLs", "field": "indexNowURLs"})
		return
	}
	origin, _ := url.Parse(a.origin)
	body, err := json.Marshal(map[string]any{"host": origin.Hostname(), "key": key, "keyLocation": a.origin + "/indexnow.txt", "urlList": urls})
	if err != nil {
		failure(w, r, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 7*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "POST", a.indexNowURL, bytes.NewReader(body))
	if err != nil {
		failure(w, r, err)
		return
	}
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	result := indexNowResult{At: time.Now().UTC(), Count: len(urls)}
	res, err := a.client.Do(req)
	if err != nil {
		result.Message = "IndexNow could not be reached. Try again later"
	} else {
		reply, _ := io.ReadAll(io.LimitReader(res.Body, 2048))
		res.Body.Close()
		result.Status = res.StatusCode
		switch res.StatusCode {
		case 200, 202:
			result.Message = "Accepted by IndexNow"
		case 400:
			result.Message = "IndexNow rejected the request format"
		case 403:
			result.Message = "IndexNow could not verify the key. Check that " + a.origin + "/indexnow.txt is reachable"
		case 422:
			result.Message = "IndexNow rejected URLs that do not belong to this host"
		case 429:
			result.Message = "IndexNow is rate limiting this site. Try again later"
		default:
			result.Message = "IndexNow returned status " + res.Status + " " + truncate(strings.TrimSpace(string(reply)), 200)
		}
	}
	if _, err := a.db.Exec(r.Context(), `UPDATE seo_settings SET data=jsonb_set(data,'{indexNowLast}',$1::jsonb) WHERE id=1`, result); err != nil {
		failure(w, r, err)
		return
	}
	_ = auditNoTx(r.Context(), a, u.ID, "indexnow_submitted", fmt.Sprintf("%d URLs", len(urls)))
	a.seo.invalidate()
	status := 200
	if result.Status != 200 && result.Status != 202 {
		status = 502
		writeJSON(w, status, map[string]any{"error": result.Message, "result": result})
		return
	}
	writeJSON(w, status, map[string]any{"result": result})
}

func auditNoTx(ctx context.Context, a *app, actor int64, action, target string) error {
	_, err := a.db.Exec(ctx, "INSERT INTO audit(actor,action,target) VALUES ($1,$2,$3)", actor, action, target)
	return err
}
