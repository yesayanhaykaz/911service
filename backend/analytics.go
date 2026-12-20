package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

// The browser tracker (components/Analytics.tsx) posts batches of events here.
// Nothing in a batch identifies a person: no IP address or full user agent is
// stored, only the derived device, browser, OS and the country from Cloudflare.

var (
	analyticsID  = regexp.MustCompile(`^[A-Za-z0-9_-]{16,40}$`)
	analyticsPV  = regexp.MustCompile(`^[A-Za-z0-9_-]{4,24}$`)
	botAgent     = regexp.MustCompile(`(?i)bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly|quora link|whatsapp/|telegrambot|vkshare|curl|wget|python|go-http|java/|okhttp|axios|node-fetch|phantom|selenium|puppeteer|playwright|monitor|uptime|pingdom|semrush|ahrefs|mj12|dotbot|petalbot|bytespider|gptbot|claudebot|perplexity|ccbot`)
	countryCode  = regexp.MustCompile(`^[A-Z]{2}$`)
	searchHosts  = regexp.MustCompile(`(^|\.)(google\.[a-z.]+|bing\.com|yandex\.[a-z.]+|ya\.ru|duckduckgo\.com|search\.yahoo\.com|yahoo\.com|baidu\.com|ecosia\.org|naver\.com|seznam\.cz|qwant\.com|startpage\.com|search\.brave\.com|mail\.ru|rambler\.ru)$`)
	socialHosts  = regexp.MustCompile(`(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|t\.co|twitter\.com|x\.com|linkedin\.com|lnkd\.in|tiktok\.com|vk\.com|vk\.ru|ok\.ru|youtube\.com|youtu\.be|pinterest\.[a-z.]+|reddit\.com|t\.me|telegram\.org|whatsapp\.com|wa\.me|threads\.net|snapchat\.com|viber\.com|list\.am)$`)
	aiHosts      = regexp.MustCompile(`(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|bard\.google\.com|copilot\.microsoft\.com|you\.com|phind\.com|deepseek\.com|grok\.com|meta\.ai)$`)
	mapHosts     = regexp.MustCompile(`(^|\.)(maps\.google\.[a-z.]+|maps\.app\.goo\.gl|yandex\.[a-z.]+/maps|2gis\.[a-z.]+|maps\.apple\.com)$`)
	tabletAgent  = regexp.MustCompile(`(?i)ipad|tablet|kindle|silk|playbook`)
	mobileAgent  = regexp.MustCompile(`(?i)mobi|iphone|ipod|android|windows phone|opera mini`)
	paidMedium   = regexp.MustCompile(`^(cpc|ppc|paid|paidsearch|paid_search|cpm|cpv|display|banner|ads?|paid[-_ ]?social|retargeting|remarketing)$`)
	socialWords  = regexp.MustCompile(`social|facebook|instagram|tiktok|fb|ig|meta|vk`)
	aiWords      = regexp.MustCompile(`chatgpt|openai|perplexity|claude|gemini|copilot`)
	socialSource = regexp.MustCompile(`^(facebook|instagram|fb|ig|tiktok|telegram|vk|youtube|linkedin|twitter|x)$`)
	contactTypes = map[string]bool{"call": true, "whatsapp": true, "viber": true, "telegram": true, "email": true, "vcard": true}
	eventTypes   = map[string]bool{"pageview": true, "engage": true, "call": true, "whatsapp": true, "viber": true, "telegram": true, "email": true, "vcard": true,
		"map": true, "social": true, "outbound": true, "cta": true, "click": true, "lang": true, "return": true, "form_start": true, "form_field": true,
		"form_submit": true, "form_error": true, "lead": true, "photo": true, "copy": true, "rage": true, "error": true, "vital": true, "consent": true, "share": true}
)

type collectEvent struct {
	T  string   `json:"t"`
	Ts int64    `json:"ts"`
	P  string   `json:"p"`
	PV string   `json:"pv"`
	Ti string   `json:"ti"`
	L  string   `json:"l"`
	G  string   `json:"g"`
	Z  string   `json:"z"`
	V  *float64 `json:"v"`
	X  *float64 `json:"x"`
	Y  *float64 `json:"y"`
	VW *int     `json:"vw"`
	DH *int     `json:"dh"`
	MS int      `json:"ms"`
	S  int      `json:"s"`
}

type collectContext struct {
	URL  string `json:"url"`
	Ref  string `json:"ref"`
	Lang string `json:"lang"`
	TZ   string `json:"tz"`
	BL   string `json:"bl"`
	SW   int    `json:"sw"`
	SH   int    `json:"sh"`
}

type collectBody struct {
	SID    string          `json:"sid"`
	VID    string          `json:"vid"`
	Now    int64           `json:"now"`
	Ctx    *collectContext `json:"ctx"`
	Events []collectEvent  `json:"e"`
}

type clientInfo struct{ device, browser, os string }

func clip(s string, n int) string {
	s = strings.TrimSpace(strings.ToValidUTF8(strings.ReplaceAll(s, "\x00", ""), ""))
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

// cleanPath keeps the path of a same-site URL without its query or fragment.
func cleanPath(p string) string {
	if i := strings.IndexAny(p, "?#"); i >= 0 {
		p = p[:i]
	}
	if !strings.HasPrefix(p, "/") || strings.HasPrefix(p, "//") {
		return ""
	}
	return clip(p, 300)
}

func parseAgent(ua string) clientInfo {
	var c clientInfo
	switch {
	case tabletAgent.MatchString(ua) || strings.Contains(ua, "Android") && !strings.Contains(ua, "Mobile"):
		c.device = "tablet"
	case mobileAgent.MatchString(ua):
		c.device = "mobile"
	default:
		c.device = "desktop"
	}
	switch {
	case strings.Contains(ua, "Instagram"):
		c.browser = "Instagram app"
	case strings.Contains(ua, "FBAN") || strings.Contains(ua, "FBAV") || strings.Contains(ua, "FB_IAB"):
		c.browser = "Facebook app"
	case strings.Contains(ua, "Telegram"):
		c.browser = "Telegram app"
	case strings.Contains(ua, "TikTok") || strings.Contains(ua, "musical_ly"):
		c.browser = "TikTok app"
	case strings.Contains(ua, "Edg/") || strings.Contains(ua, "EdgA/") || strings.Contains(ua, "EdgiOS/"):
		c.browser = "Edge"
	case strings.Contains(ua, "OPR/") || strings.Contains(ua, "Opera"):
		c.browser = "Opera"
	case strings.Contains(ua, "YaBrowser"):
		c.browser = "Yandex Browser"
	case strings.Contains(ua, "SamsungBrowser"):
		c.browser = "Samsung Internet"
	case strings.Contains(ua, "Firefox/") || strings.Contains(ua, "FxiOS/"):
		c.browser = "Firefox"
	case strings.Contains(ua, "Chrome/") || strings.Contains(ua, "CriOS/"):
		c.browser = "Chrome"
	case strings.Contains(ua, "Safari/"):
		c.browser = "Safari"
	default:
		c.browser = "Other"
	}
	switch {
	case strings.Contains(ua, "Windows"):
		c.os = "Windows"
	case strings.Contains(ua, "iPhone") || strings.Contains(ua, "iPad") || strings.Contains(ua, "iPod"):
		c.os = "iOS"
	case strings.Contains(ua, "Android"):
		c.os = "Android"
	case strings.Contains(ua, "CrOS"):
		c.os = "ChromeOS"
	case strings.Contains(ua, "Mac OS X") || strings.Contains(ua, "Macintosh"):
		c.os = "macOS"
	case strings.Contains(ua, "Linux"):
		c.os = "Linux"
	default:
		c.os = "Other"
	}
	return c
}

type acquisition struct {
	referrer, host, channel                 string
	source, medium, campaign, term, content string
	clickID                                 string
}

// classify works out where a session came from, from its landing URL and referrer.
func classify(landing, referrer, ownHost string) acquisition {
	var a acquisition
	if ref, err := url.Parse(referrer); err == nil && ref.Host != "" && (ref.Scheme == "http" || ref.Scheme == "https" || ref.Scheme == "android-app") {
		host := strings.TrimPrefix(strings.ToLower(ref.Hostname()), "www.")
		if host != strings.TrimPrefix(ownHost, "www.") {
			a.host = clip(host, 120)
			a.referrer = clip(host+ref.EscapedPath(), 300)
		}
	}
	if u, err := url.Parse(landing); err == nil {
		q := u.Query()
		a.source, a.medium, a.campaign = clip(strings.ToLower(q.Get("utm_source")), 100), clip(strings.ToLower(q.Get("utm_medium")), 100), clip(q.Get("utm_campaign"), 150)
		a.term, a.content = clip(q.Get("utm_term"), 150), clip(q.Get("utm_content"), 150)
		for _, id := range []string{"gclid", "gbraid", "wbraid", "msclkid", "yclid", "ttclid", "fbclid", "twclid", "li_fat_id"} {
			if q.Has(id) {
				a.clickID = id
				break
			}
		}
	}
	medium, source := a.medium, a.source
	switch {
	case paidMedium.MatchString(medium) ||
		a.clickID == "gclid" || a.clickID == "gbraid" || a.clickID == "wbraid" || a.clickID == "msclkid" || a.clickID == "yclid" || a.clickID == "ttclid":
		if socialWords.MatchString(medium+" "+source) || a.clickID == "ttclid" || socialHosts.MatchString(a.host) {
			a.channel = "paid_social"
		} else {
			a.channel = "paid_search"
		}
	case medium == "email" || medium == "newsletter" || source == "newsletter":
		a.channel = "email"
	case medium == "sms" || source == "sms":
		a.channel = "sms"
	case medium == "qr" || source == "qr":
		a.channel = "qr"
	case aiHosts.MatchString(a.host) || aiWords.MatchString(source):
		a.channel = "ai"
	case mapHosts.MatchString(a.host) || source == "gbp" || source == "google_my_business" || medium == "maps" || source == "maps":
		a.channel = "maps"
	case medium == "social" || medium == "social-network" || medium == "sm" || socialHosts.MatchString(a.host) || socialSource.MatchString(source):
		a.channel = "social"
	case searchHosts.MatchString(a.host) || medium == "organic":
		a.channel = "organic"
	case a.host != "" || medium == "referral":
		a.channel = "referral"
	case source != "":
		a.channel = "campaign"
	default:
		a.channel = "direct"
	}
	return a
}

type saltCache struct {
	mu   sync.Mutex
	day  string
	salt string
}

var analyticsSalt saltCache

// dailySalt returns today's salt for anonymous visitor hashes, creating it once.
// Earlier salts are deleted by cleanExpired, so old hashes can never be recomputed.
func (a *app) dailySalt(ctx context.Context) (string, error) {
	day := time.Now().In(yerevan).Format("2006-01-02")
	analyticsSalt.mu.Lock()
	defer analyticsSalt.mu.Unlock()
	if analyticsSalt.day == day {
		return analyticsSalt.salt, nil
	}
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	var salt string
	if err := a.db.QueryRow(ctx, `INSERT INTO analytics_salts(day,salt) VALUES ($1::date,$2) ON CONFLICT (day) DO UPDATE SET day=excluded.day RETURNING salt`, day, hex.EncodeToString(b)).Scan(&salt); err != nil {
		return "", err
	}
	analyticsSalt.day, analyticsSalt.salt = day, salt
	return salt, nil
}

var yerevan = func() *time.Location {
	if loc, err := time.LoadLocation("Asia/Yerevan"); err == nil {
		return loc
	}
	return time.FixedZone("AMT", 4*3600)
}()

// isStaff reports whether the request carries a signed-in staff session, so the team's own visits are not counted.
func (a *app) isStaff(r *http.Request) bool {
	token := a.session(r)
	if token == nil {
		return false
	}
	var ok bool
	_ = a.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM sessions WHERE token_hash=$1 AND expires_at>now())`, token).Scan(&ok)
	return ok
}

func (a *app) collect(w http.ResponseWriter, r *http.Request) {
	var in collectBody
	if !decode(w, r, &in, 64*1024) {
		return
	}
	if !analyticsID.MatchString(in.SID) || in.VID != "" && !analyticsID.MatchString(in.VID) || len(in.Events) == 0 || len(in.Events) > 60 {
		problem(w, 422, "Invalid analytics batch")
		return
	}
	ua := r.Header.Get("User-Agent")
	if ua == "" || botAgent.MatchString(ua) || a.isStaff(r) {
		w.WriteHeader(204)
		return
	}
	ip := a.ip(r)
	if !a.allow(w, r, "collect-ip:"+ip, 6000, 3600) {
		return
	}
	ctx := r.Context()
	visitor := "v:" + in.VID
	if in.VID == "" {
		salt, err := a.dailySalt(ctx)
		if err != nil {
			failure(w, r, err)
			return
		}
		visitor = "h:" + sha256Hex(salt + "|" + ip + "|" + ua)[:20]
	}
	info := parseAgent(ua)
	origin, _ := url.Parse(a.origin)
	c := collectContext{}
	if in.Ctx != nil {
		c = *in.Ctx
	}
	acq := classify(c.URL, c.Ref, strings.ToLower(origin.Hostname()))
	country, city := "", ""
	if a.trustProxy {
		if cc := strings.ToUpper(r.Header.Get("CF-IPCountry")); countryCode.MatchString(cc) && cc != "XX" && cc != "T1" {
			country = cc
		}
		city = clip(r.Header.Get("CF-IPCity"), 80)
	}
	if country == "" && c.TZ == "Asia/Yerevan" {
		country = "AM"
	}
	locale := ""
	if validLocale(c.Lang) {
		locale = c.Lang
	}
	screen := ""
	if c.SW > 0 && c.SW < 10000 && c.SH > 0 && c.SH < 10000 {
		screen = strconv.Itoa(c.SW) + "x" + strconv.Itoa(c.SH)
	}
	landing := ""
	if u, err := url.Parse(c.URL); err == nil {
		landing = cleanPath(u.EscapedPath())
		if p, err := url.PathUnescape(landing); err == nil {
			landing = clip(p, 300)
		}
	}
	serverNow := time.Now()
	at := func(ts int64) time.Time {
		if in.Now <= 0 || ts <= 0 {
			return serverNow
		}
		ago := time.Duration(in.Now-ts) * time.Millisecond
		if ago < 0 {
			ago = 0
		}
		if ago > 2*time.Hour {
			ago = 2 * time.Hour
		}
		return serverNow.Add(-ago)
	}
	first := serverNow
	for _, e := range in.Events {
		if t := at(e.Ts); t.Before(first) {
			first = t
		}
	}
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		returning := false
		if in.VID != "" {
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM analytics_sessions WHERE visitor=$1 AND id<>$2)`, visitor, in.SID).Scan(&returning); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, `INSERT INTO analytics_sessions(id,visitor,is_returning,locale,landing,referrer,referrer_host,channel,utm_source,utm_medium,utm_campaign,utm_term,utm_content,
			click_id,device,browser,os,country,city,timezone,browser_lang,screen,started_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
			ON CONFLICT (id) DO UPDATE SET last_seen=now(), locale=CASE WHEN excluded.locale<>'' THEN excluded.locale ELSE analytics_sessions.locale END`,
			in.SID, visitor, returning, locale, landing, acq.referrer, acq.host, acq.channel, acq.source, acq.medium, acq.campaign, acq.term, acq.content,
			acq.clickID, info.device, info.browser, info.os, country, city, clip(c.TZ, 60), clip(c.BL, 20), screen, first)
		if err != nil {
			return err
		}
		var pageviews, contacts, leads, count int
		var engaged int64
		exit := ""
		var booking *int64
		for _, e := range in.Events {
			if !eventTypes[e.T] {
				continue
			}
			path := cleanPath(e.P)
			pv := ""
			if analyticsPV.MatchString(e.PV) {
				pv = e.PV
			}
			if e.T == "engage" {
				ms := min(max(e.MS, 0), 10*60*1000)
				scroll := min(max(e.S, 0), 100)
				if pv == "" || ms == 0 && scroll == 0 {
					continue
				}
				if _, err := tx.Exec(ctx, `UPDATE analytics_events SET engaged_ms=least(engaged_ms+$3,3600000), scroll=greatest(scroll,$4)
					WHERE session_id=$1 AND pv=$2 AND type='pageview'`, in.SID, pv, ms, scroll); err != nil {
					return err
				}
				engaged += int64(ms)
				continue
			}
			var x, y *float64
			var vw, dh *int
			if e.X != nil && e.Y != nil && *e.X >= 0 && *e.X <= 1 && *e.Y >= 0 && *e.Y < 200000 {
				x, y = e.X, e.Y
				if e.VW != nil && *e.VW > 0 && *e.VW < 10000 {
					vw = e.VW
				}
				if e.DH != nil && *e.DH > 0 && *e.DH < 500000 {
					dh = e.DH
				}
			}
			var value *float64
			if e.V != nil && *e.V > -1e9 && *e.V < 1e12 {
				value = e.V
			}
			target := clip(e.G, 300)
			if _, err := tx.Exec(ctx, `INSERT INTO analytics_events(session_id,at,type,path,pv,title,label,target,zone,value,x,y,vw,dh)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
				in.SID, at(e.Ts), e.T, path, pv, clip(e.Ti, 200), clip(e.L, 200), target, clip(e.Z, 40), value, x, y, vw, dh); err != nil {
				return err
			}
			count++
			switch {
			case e.T == "pageview":
				pageviews++
				if path != "" {
					exit = path
				}
			case contactTypes[e.T]:
				contacts++
			case e.T == "lead":
				leads++
				if id, err := strconv.ParseInt(target, 10, 64); err == nil && id > 0 {
					booking = &id
				}
			}
		}
		_, err = tx.Exec(ctx, `UPDATE analytics_sessions SET last_seen=now(), pageviews=pageviews+$2, contacts=contacts+$3, leads=leads+$4, events=events+$5,
			engaged_ms=least(engaged_ms+$6, 86400000), exit_path=CASE WHEN $7<>'' THEN $7 ELSE exit_path END,
			landing=CASE WHEN landing='' THEN $7 ELSE landing END WHERE id=$1`, in.SID, pageviews, contacts, leads, count, engaged, exit)
		if err != nil {
			return err
		}
		if booking != nil {
			// Only a request made in the last hour that no other visit claimed can be linked.
			_, err = tx.Exec(ctx, `UPDATE analytics_sessions SET booking_id=$2 WHERE id=$1 AND booking_id IS NULL
				AND EXISTS(SELECT 1 FROM bookings WHERE id=$2 AND created_at > now() - interval '1 hour')
				AND NOT EXISTS(SELECT 1 FROM analytics_sessions WHERE booking_id=$2)`, in.SID, *booking)
		}
		return err
	})
	if err != nil {
		failure(w, r, err)
		return
	}
	w.WriteHeader(204)
}
