package main

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Reports for /admin/analytics. Every query reads analytics_sessions filtered by
// the chosen date range (Yerevan days) and dimensions, and the events of those sessions.

const contactList = `('call','whatsapp','viber','telegram','email','vcard')`
const tz = `'Asia/Yerevan'`

type reportFilter struct {
	start, end, prevStart    time.Time
	device, channel, locale  string
	country, landing, source string
	bucket                   string
}

func parseReportFilter(r *http.Request) (reportFilter, bool) {
	q := r.URL.Query()
	now := time.Now().In(yerevan)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, yerevan)
	f := reportFilter{start: today.AddDate(0, 0, -6), end: today.AddDate(0, 0, 1)}
	if v := q.Get("from"); v != "" {
		d, err := time.ParseInLocation("2006-01-02", v, yerevan)
		if err != nil {
			return f, false
		}
		f.start = d
	}
	if v := q.Get("to"); v != "" {
		d, err := time.ParseInLocation("2006-01-02", v, yerevan)
		if err != nil {
			return f, false
		}
		f.end = d.AddDate(0, 0, 1)
	}
	if !f.end.After(f.start) || f.end.Sub(f.start) > 800*24*time.Hour {
		return f, false
	}
	f.prevStart = f.start.Add(-f.end.Sub(f.start))
	f.device, f.channel, f.locale = clip(q.Get("device"), 20), clip(q.Get("channel"), 30), clip(q.Get("locale"), 5)
	f.country, f.landing, f.source = clip(q.Get("country"), 2), clip(q.Get("landing"), 300), clip(q.Get("source"), 120)
	f.bucket = "day"
	if f.end.Sub(f.start) <= 2*24*time.Hour {
		f.bucket = "hour"
	}
	return f, true
}

// sessionWhere filters analytics_sessions aliased s; arguments $4 to $9.
const sessionWhere = `($4='' OR s.device=$4) AND ($5='' OR s.channel=$5) AND ($6='' OR s.locale=$6) AND ($7='' OR s.country=$7)
 AND ($8='' OR s.landing=$8) AND ($9='' OR s.referrer_host=$9 OR s.utm_source=$9)`

func (f reportFilter) args() []any {
	return []any{f.start, f.end, f.prevStart, f.device, f.channel, f.locale, f.country, f.landing, f.source}
}

func list(query string) string {
	return "(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (" + query + ") x)"
}
func one(query string) string {
	return "(SELECT to_jsonb(x) FROM (" + query + ") x)"
}

// dimension lists sessions grouped by one session column.
func dimension(expr string, limit int) string {
	return list(`SELECT ` + expr + ` AS k, count(*) AS sessions, count(DISTINCT visitor) AS visitors,
	 count(*) FILTER (WHERE contacts>0 OR leads>0) AS converted, sum(leads) AS leads, round(avg(engaged_ms)/1000.0) AS engaged
	 FROM cs GROUP BY 1 ORDER BY 2 DESC LIMIT ` + strconv.Itoa(limit))
}

func (a *app) analyticsReport(w http.ResponseWriter, r *http.Request, _ staff) {
	f, ok := parseReportFilter(r)
	if !ok {
		problem(w, 422, "Choose a valid date range")
		return
	}
	parts := []struct{ name, sql string }{
		{"kpis", list(`SELECT cur, count(DISTINCT visitor) AS visitors, count(*) AS sessions, coalesce(sum(pageviews),0) AS pageviews,
			round(coalesce(avg(engaged_ms),0)/1000.0) AS avg_engaged, round(coalesce(avg(engaged::int),0)*100,1) AS engaged_rate,
			round(coalesce(avg(pageviews),0),2) AS pages_per_session,
			count(*) FILTER (WHERE contacts>0 OR leads>0) AS converted, coalesce(sum(contacts),0) AS contacts, coalesce(sum(leads),0) AS leads,
			count(DISTINCT visitor) FILTER (WHERE NOT is_returning) AS new_visitors,
			coalesce((SELECT count(*) FROM analytics_events e JOIN ss s2 ON s2.id=e.session_id WHERE s2.cur=ss.cur AND e.type='call'),0) AS calls,
			coalesce((SELECT count(*) FROM analytics_events e JOIN ss s2 ON s2.id=e.session_id WHERE s2.cur=ss.cur AND e.type='whatsapp'),0) AS whatsapp,
			coalesce((SELECT count(*) FROM analytics_events e JOIN ss s2 ON s2.id=e.session_id WHERE s2.cur=ss.cur AND e.type='form_start'),0) AS form_starts
			FROM ss GROUP BY cur`)},
		{"series", list(`WITH b AS (SELECT generate_series(date_trunc('` + f.bucket + `', $1 AT TIME ZONE ` + tz + `), ($2 AT TIME ZONE ` + tz + `) - interval '1 second', interval '1 ` + f.bucket + `') AS b),
			s AS (SELECT date_trunc('` + f.bucket + `', started_at AT TIME ZONE ` + tz + `) AS b, count(DISTINCT visitor) AS visitors, count(*) AS sessions,
			  sum(pageviews) AS pageviews, sum(leads) AS leads FROM cs GROUP BY 1),
			e AS (SELECT date_trunc('` + f.bucket + `', at AT TIME ZONE ` + tz + `) AS b, count(*) FILTER (WHERE type='call') AS calls,
			  count(*) FILTER (WHERE type='whatsapp') AS whatsapp, count(*) FILTER (WHERE type IN ` + contactList + `) AS contacts FROM ev GROUP BY 1)
			SELECT to_char(b.b,'YYYY-MM-DD"T"HH24:MI') AS t, coalesce(s.visitors,0) AS visitors, coalesce(s.sessions,0) AS sessions, coalesce(s.pageviews,0) AS pageviews,
			  coalesce(s.leads,0) AS leads, coalesce(e.calls,0) AS calls, coalesce(e.whatsapp,0) AS whatsapp, coalesce(e.contacts,0) AS contacts
			FROM b LEFT JOIN s USING (b) LEFT JOIN e USING (b) ORDER BY b.b`)},
		{"funnel", one(`SELECT count(*) AS visits, count(*) FILTER (WHERE engaged) AS engaged,
			count(*) FILTER (WHERE engaged AND (sf.interested OR sf.intent OR contacts>0 OR leads>0)) AS interested,
			count(*) FILTER (WHERE contacts>0 OR leads>0 OR sf.intent) AS intent,
			count(*) FILTER (WHERE contacts>0 OR leads>0) AS converted, count(*) FILTER (WHERE leads>0) AS leads
			FROM cs LEFT JOIN sf ON sf.session_id=cs.id`)},
		{"methods", list(`SELECT type AS k, count(*) AS n, count(DISTINCT session_id) AS sessions FROM ev
			WHERE type IN ('call','whatsapp','viber','telegram','email','vcard','cta','map','social','lead','form_start') GROUP BY 1 ORDER BY 2 DESC`)},
		{"contactZones", list(`SELECT type, CASE WHEN zone='' THEN 'content' ELSE zone END AS zone, count(*) AS n FROM ev WHERE type IN ` + contactList + ` OR type='cta' GROUP BY 1,2 ORDER BY 3 DESC`)},
		{"contactPages", list(`SELECT path AS k, count(*) AS n, count(*) FILTER (WHERE type='call') AS calls, count(*) FILTER (WHERE type='whatsapp') AS whatsapp,
			count(*) FILTER (WHERE type NOT IN ('call','whatsapp')) AS other FROM ev WHERE type IN ` + contactList + ` GROUP BY 1 ORDER BY 2 DESC LIMIT 20`)},
		{"contactButtons", list(`SELECT type, label, CASE WHEN zone='' THEN 'content' ELSE zone END AS zone, count(*) AS n FROM ev
			WHERE type IN ` + contactList + ` OR type='cta' GROUP BY 1,2,3 ORDER BY 4 DESC LIMIT 25`)},
		{"callStats", list(`SELECT type AS k, count(*) AS n, count(DISTINCT session_id) AS sessions,
			round(percentile_cont(0.5) WITHIN GROUP (ORDER BY before_s)::numeric) AS median_before,
			round(percentile_cont(0.5) WITHIN GROUP (ORDER BY after_s)::numeric) AS median_after,
			round(avg(continued::int)*100,1) AS continued_rate,
			round(avg(first_page::int)*100,1) AS first_page_rate
			FROM cc GROUP BY 1 ORDER BY 2 DESC`)},
		{"returns", list(`SELECT label AS k, count(*) AS n, round((percentile_cont(0.5) WITHIN GROUP (ORDER BY value)/1000)::numeric) AS median_away,
			round((avg(value)/1000)::numeric) AS avg_away,
			count(*) FILTER (WHERE value<30000) AS b30, count(*) FILTER (WHERE value>=30000 AND value<120000) AS b120,
			count(*) FILTER (WHERE value>=120000 AND value<300000) AS b300, count(*) FILTER (WHERE value>=300000) AS b300plus
			FROM ev WHERE type='return' AND value IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`)},
		{"afterContact", list(`SELECT src, nxt, count(*) AS n FROM (SELECT c.type AS src, coalesce((SELECT x.type FROM analytics_events x WHERE x.session_id=c.session_id AND x.at>c.at
			AND x.type NOT IN ('return','vital','error','click','rage','copy','form_field','consent') ORDER BY x.at LIMIT 1),'left') AS nxt FROM cc c) y GROUP BY 1,2 ORDER BY 3 DESC`)},
		{"heat", list(`SELECT extract(isodow FROM at AT TIME ZONE ` + tz + `)::int AS d, extract(hour FROM at AT TIME ZONE ` + tz + `)::int AS h,
			count(*) FILTER (WHERE type='pageview') AS views, count(*) FILTER (WHERE type IN ` + contactList + ` OR type='lead') AS contacts FROM ev GROUP BY 1,2`)},
		{"channels", dimension("channel", 20)},
		{"referrers", dimension("CASE WHEN referrer_host='' THEN '(none)' ELSE referrer_host END", 25)},
		{"campaigns", list(`SELECT utm_source AS source, utm_medium AS medium, utm_campaign AS campaign, count(*) AS sessions, count(*) FILTER (WHERE contacts>0 OR leads>0) AS converted,
			sum(leads) AS leads FROM cs WHERE utm_source<>'' OR utm_medium<>'' OR utm_campaign<>'' GROUP BY 1,2,3 ORDER BY 4 DESC LIMIT 25`)},
		{"terms", list(`SELECT utm_term AS k, count(*) AS sessions, count(*) FILTER (WHERE contacts>0 OR leads>0) AS converted FROM cs WHERE utm_term<>'' GROUP BY 1 ORDER BY 2 DESC LIMIT 20`)},
		{"clickIds", list(`SELECT click_id AS k, count(*) AS sessions FROM cs WHERE click_id<>'' GROUP BY 1 ORDER BY 2 DESC`)},
		{"landings", list(`SELECT landing AS k, count(*) AS sessions, round(avg((NOT engaged)::int)*100,1) AS bounce,
			count(*) FILTER (WHERE contacts>0 OR leads>0) AS converted, round(avg(engaged_ms)/1000.0) AS engaged FROM cs GROUP BY 1 ORDER BY 2 DESC LIMIT 25`)},
		{"pages", list(`WITH v AS (SELECT path, count(*) AS views, count(DISTINCT session_id) AS uniq, round(avg(engaged_ms)/1000.0) AS engaged, round(avg(scroll)) AS scroll,
			  max(title) AS title, max(label) AS kind FROM ev WHERE type='pageview' GROUP BY 1),
			en AS (SELECT landing AS path, count(*) AS entries FROM cs GROUP BY 1), ex AS (SELECT exit_path AS path, count(*) AS exits FROM cs GROUP BY 1),
			c AS (SELECT path, count(*) AS contacts, count(DISTINCT session_id) AS contact_sessions FROM ev WHERE type IN ` + contactList + ` OR type='lead' GROUP BY 1)
			SELECT v.*, coalesce(en.entries,0) AS entries, coalesce(ex.exits,0) AS exits, coalesce(c.contacts,0) AS contacts,
			  round(coalesce(c.contact_sessions,0)*100.0/greatest(v.uniq,1),1) AS contact_rate
			FROM v LEFT JOIN en USING (path) LEFT JOIN ex USING (path) LEFT JOIN c USING (path) ORDER BY v.views DESC LIMIT 60`)},
		{"exits", list(`SELECT exit_path AS k, count(*) AS sessions FROM cs WHERE exit_path<>'' GROUP BY 1 ORDER BY 2 DESC LIMIT 15`)},
		{"devices", dimension("device", 5)},
		{"browsers", dimension("browser", 12)},
		{"os", dimension("os", 10)},
		{"countries", dimension("CASE WHEN country='' THEN '??' ELSE country END", 20)},
		{"cities", dimension("CASE WHEN city='' THEN '(unknown)' ELSE city END", 15)},
		{"locales", dimension("CASE WHEN locale='' THEN '?' ELSE locale END", 5)},
		{"browserLangs", dimension("CASE WHEN browser_lang='' THEN '?' ELSE lower(split_part(browser_lang,'-',1)) END", 12)},
		{"screens", dimension("CASE WHEN screen='' THEN '?' ELSE screen END", 12)},
		{"timezones", dimension("CASE WHEN timezone='' THEN '?' ELSE timezone END", 12)},
		{"visitorTypes", dimension("CASE WHEN is_returning THEN 'returning' WHEN visitor LIKE 'v:%' THEN 'new' ELSE 'anonymous' END", 3)},
		{"engagementBuckets", list(`SELECT k, count(*) AS sessions FROM (SELECT CASE WHEN engaged_ms<10000 THEN 1 WHEN engaged_ms<30000 THEN 2 WHEN engaged_ms<60000 THEN 3
			WHEN engaged_ms<180000 THEN 4 WHEN engaged_ms<600000 THEN 5 ELSE 6 END AS k FROM cs) y GROUP BY 1 ORDER BY 1`)},
		{"depthBuckets", list(`SELECT least(pageviews,6) AS k, count(*) AS sessions FROM cs GROUP BY 1 ORDER BY 1`)},
		{"scrollBuckets", list(`SELECT CASE WHEN scroll<25 THEN 0 WHEN scroll<50 THEN 25 WHEN scroll<75 THEN 50 WHEN scroll<100 THEN 75 ELSE 100 END AS k, count(*) AS views
			FROM ev WHERE type='pageview' GROUP BY 1 ORDER BY 1`)},
		{"clicks", list(`SELECT type, label, CASE WHEN zone='' THEN 'content' ELSE zone END AS zone, count(*) AS n, count(DISTINCT session_id) AS sessions FROM ev
			WHERE type IN ('click','cta','call','whatsapp','viber','telegram','email','map','social','outbound','lang','vcard','share') AND label<>''
			GROUP BY 1,2,3 ORDER BY 4 DESC LIMIT 40`)},
		{"rage", list(`SELECT path, label, count(*) AS n FROM ev WHERE type='rage' GROUP BY 1,2 ORDER BY 3 DESC LIMIT 20`)},
		{"outbound", list(`SELECT type, target AS k, count(*) AS n FROM ev WHERE type IN ('outbound','social','map') GROUP BY 1,2 ORDER BY 3 DESC LIMIT 20`)},
		{"copies", list(`SELECT label AS k, count(*) AS n FROM ev WHERE type='copy' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`)},
		{"form", one(`SELECT count(*) FILTER (WHERE form_started OR form_submitted OR cs.leads>0) AS started, count(*) FILTER (WHERE form_submitted OR cs.leads>0) AS submitted,
			count(*) FILTER (WHERE cs.leads>0) AS leads, count(*) FILTER (WHERE form_error) AS errored, count(*) FILTER (WHERE photo) AS with_photos,
			(SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY secs)::numeric) FROM (SELECT extract(epoch FROM min(at) FILTER (WHERE type='lead') - min(at) FILTER (WHERE type='form_start')) AS secs
			  FROM ev WHERE type IN ('lead','form_start') GROUP BY session_id) t WHERE secs>=0) AS median_seconds
			FROM cs JOIN sf ON sf.session_id=cs.id`)},
		{"formFields", list(`SELECT label AS k, count(DISTINCT session_id) AS sessions FROM ev WHERE type='form_field' GROUP BY 1 ORDER BY 2 DESC LIMIT 15`)},
		{"formErrors", list(`SELECT label AS k, count(*) AS n FROM ev WHERE type='form_error' GROUP BY 1 ORDER BY 2 DESC LIMIT 15`)},
		{"consent", list(`SELECT label AS k, count(*) AS n FROM ev WHERE type='consent' GROUP BY 1 ORDER BY 2 DESC`)},
		{"langSwitch", list(`SELECT label AS k, count(*) AS n FROM ev WHERE type='lang' GROUP BY 1 ORDER BY 2 DESC`)},
		{"vitals", list(`SELECT label AS k, d.device, count(*) AS n, round(percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::numeric, 3) AS p75,
			round(avg(CASE WHEN value <= g THEN 1 ELSE 0 END)*100,1) AS good, round(avg(CASE WHEN value > p THEN 1 ELSE 0 END)*100,1) AS poor
			FROM ev JOIN (VALUES ('LCP',2500,4000),('INP',200,500),('CLS',0.1,0.25),('FCP',1800,3000),('TTFB',800,1800)) AS th(m,g,p) ON th.m=ev.label
			JOIN LATERAL (SELECT 'all'::text AS device UNION ALL SELECT s.device FROM cs s WHERE s.id=ev.session_id) d ON true
			WHERE type='vital' AND value IS NOT NULL GROUP BY 1,2 ORDER BY 1,2`)},
		{"slowPages", list(`SELECT path AS k, count(*) AS n, round(percentile_cont(0.75) WITHIN GROUP (ORDER BY value)::numeric) AS p75 FROM ev
			WHERE type='vital' AND label='LCP' GROUP BY 1 ORDER BY 3 DESC LIMIT 15`)},
		{"errors", list(`SELECT label AS message, target AS source, count(*) AS n, count(DISTINCT session_id) AS sessions, max(at) AS last, max(path) AS path FROM ev
			WHERE type='error' GROUP BY 1,2 ORDER BY 3 DESC LIMIT 30`)},
		{"meta", one(`SELECT (SELECT min(started_at) FROM analytics_sessions) AS first_data, $1::timestamptz AS start, $2::timestamptz AS "end", '` + f.bucket + `' AS bucket,
			(SELECT count(*) FROM ev) AS events`)},
	}
	var b strings.Builder
	b.WriteString(`WITH ss AS MATERIALIZED (SELECT s.*, s.started_at >= $1 AS cur,
	  (s.engaged_ms >= 10000 OR s.pageviews >= 2 OR s.contacts > 0 OR s.leads > 0) AS engaged
	  FROM analytics_sessions s WHERE s.started_at >= $3 AND s.started_at < $2 AND ` + sessionWhere + `),
	cs AS MATERIALIZED (SELECT * FROM ss WHERE cur),
	ev AS MATERIALIZED (SELECT e.* FROM analytics_events e JOIN cs ON cs.id=e.session_id),
	sf AS MATERIALIZED (SELECT session_id, bool_or(type='pageview' AND label IN ('service','contact')) AS interested, bool_or(type IN ('form_start','cta')) AS intent,
	  bool_or(type='form_start') AS form_started, bool_or(type='form_submit') AS form_submitted, bool_or(type='form_error') AS form_error, bool_or(type='photo') AS photo
	  FROM ev GROUP BY 1),
	cc AS MATERIALIZED (SELECT e.type, e.at, e.session_id, extract(epoch FROM e.at - s.started_at) AS before_s, extract(epoch FROM s.last_seen - e.at) AS after_s,
	  EXISTS(SELECT 1 FROM analytics_events x WHERE x.session_id=e.session_id AND x.at>e.at AND x.type IN ('pageview','call','whatsapp','viber','telegram','lead','form_start','cta','click')) AS continued,
	  NOT EXISTS(SELECT 1 FROM analytics_events x WHERE x.session_id=e.session_id AND x.at<e.at AND x.type='pageview' AND x.pv<>e.pv) AS first_page
	  FROM ev e JOIN cs s ON s.id=e.session_id WHERE e.type IN ('call','whatsapp','viber','telegram'))
	SELECT jsonb_build_object(`)
	for i, p := range parts {
		if i > 0 {
			b.WriteString(",\n")
		}
		b.WriteString("'" + p.name + "', " + p.sql)
	}
	b.WriteString(")")
	var result json.RawMessage
	if err := a.db.QueryRow(r.Context(), b.String(), f.args()...).Scan(&result); err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, result)
}

func (a *app) analyticsLive(w http.ResponseWriter, r *http.Request, _ staff) {
	rowsJSON(w, r, a.db, `WITH act AS (SELECT s.*, (SELECT e.path FROM analytics_events e WHERE e.session_id=s.id AND e.type='pageview' ORDER BY e.at DESC LIMIT 1) AS current
	  FROM analytics_sessions s WHERE s.last_seen > now() - interval '5 minutes')
	SELECT jsonb_build_object(
	 'active', (SELECT count(*) FROM act),
	 'last30', (SELECT count(*) FROM analytics_sessions WHERE last_seen > now() - interval '30 minutes'),
	 'sessions', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.last_seen DESC),'[]') FROM (SELECT id, current, device, browser, os, country, city, channel, referrer_host,
	   landing, started_at, last_seen, pageviews, contacts, leads, engaged_ms, locale, is_returning FROM act ORDER BY last_seen DESC LIMIT 100) x),
	 'pages', (SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT current AS k, count(*) AS n FROM act WHERE current IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 10) x),
	 'minutes', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.t),'[]') FROM (SELECT to_char(m AT TIME ZONE 'Asia/Yerevan','HH24:MI') AS t, m,
	   (SELECT count(*) FROM analytics_events e WHERE e.type='pageview' AND e.at>=m AND e.at<m+interval '1 minute') AS views,
	   (SELECT count(DISTINCT e.session_id) FROM analytics_events e WHERE e.at>=m AND e.at<m+interval '1 minute') AS visitors
	   FROM generate_series(date_trunc('minute', now()) - interval '29 minutes', date_trunc('minute', now()), interval '1 minute') m) x),
	 'today', (SELECT to_jsonb(x) FROM (SELECT count(DISTINCT visitor) AS visitors, count(*) AS sessions, coalesce(sum(pageviews),0) AS pageviews,
	   coalesce(sum(contacts),0) AS contacts, coalesce(sum(leads),0) AS leads FROM analytics_sessions
	   WHERE started_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Yerevan') AT TIME ZONE 'Asia/Yerevan') x),
	 'events', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.at DESC),'[]') FROM (SELECT e.id, e.session_id, e.at, e.type, e.path, e.label, e.zone, e.value, s.device, s.country, s.city, s.channel
	   FROM analytics_events e JOIN analytics_sessions s ON s.id=e.session_id WHERE e.at > now() - interval '2 hours' AND e.type NOT IN ('vital','form_field')
	   ORDER BY e.at DESC LIMIT 60) x))`)
}

func (a *app) analyticsSessions(w http.ResponseWriter, r *http.Request, _ staff) {
	f, ok := parseReportFilter(r)
	if !ok {
		problem(w, 422, "Choose a valid date range")
		return
	}
	q := r.URL.Query()
	only := q.Get("only")
	before := time.Now().Add(time.Hour)
	if v := q.Get("before"); v != "" {
		t, err := time.Parse(time.RFC3339Nano, v)
		if err != nil {
			problem(w, 422, "Invalid cursor")
			return
		}
		before = t
	}
	search := clip(q.Get("q"), 100)
	args := append(f.args(), only, before, search)
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.started_at DESC),'[]') FROM (
	 SELECT s.id, s.visitor LIKE 'v:%' AS known, s.is_returning, s.started_at, s.last_seen, extract(epoch FROM s.last_seen - s.started_at)::int AS duration,
	  s.engaged_ms, s.pageviews, s.events, s.contacts, s.leads, s.booking_id, s.device, s.browser, s.os, s.country, s.city, s.channel, s.referrer_host,
	  s.landing, s.exit_path, s.utm_source, s.utm_campaign, s.locale,
	  (SELECT count(*) FROM analytics_sessions p WHERE p.visitor=s.visitor AND p.started_at<=s.started_at) AS visit_number,
	  (SELECT coalesce(array_agg(DISTINCT e.type),'{}') FROM analytics_events e WHERE e.session_id=s.id AND e.type IN `+contactList+`) AS contact_types
	 FROM analytics_sessions s WHERE s.started_at >= $1 AND s.started_at < $2 AND s.started_at < $11 AND `+sessionWhere+`
	  AND ($10='' OR ($10='converted' AND (s.contacts>0 OR s.leads>0)) OR ($10='leads' AND s.leads>0) OR ($10='calls' AND s.contacts>0)
	    OR ($10='returning' AND s.is_returning) OR ($10='engaged' AND (s.engaged_ms>=10000 OR s.pageviews>=2)) OR ($10='bounced' AND s.engaged_ms<10000 AND s.pageviews<2 AND s.contacts=0 AND s.leads=0))
	  AND ($12='' OR s.landing ILIKE '%'||$12||'%' OR s.exit_path ILIKE '%'||$12||'%' OR s.referrer_host ILIKE '%'||$12||'%' OR s.utm_campaign ILIKE '%'||$12||'%' OR s.id=$12)
	  AND $3::timestamptz IS NOT NULL
	 ORDER BY s.started_at DESC LIMIT 50) x`, args...)
}

func (a *app) analyticsSession(w http.ResponseWriter, r *http.Request, _ staff) {
	id := r.PathValue("id")
	if !analyticsID.MatchString(id) {
		problem(w, 404, "Visit not found")
		return
	}
	var result json.RawMessage
	err := a.db.QueryRow(r.Context(), `SELECT jsonb_build_object(
	 'session', to_jsonb(s) - 'visitor' || jsonb_build_object('known', s.visitor LIKE 'v:%', 'duration', extract(epoch FROM s.last_seen - s.started_at)::int,
	   'visit_number', (SELECT count(*) FROM analytics_sessions p WHERE p.visitor=s.visitor AND p.started_at<=s.started_at)),
	 'events', (SELECT coalesce(jsonb_agg(to_jsonb(e) - 'session_id' ORDER BY e.at, e.id),'[]') FROM analytics_events e WHERE e.session_id=s.id),
	 'booking', (SELECT to_jsonb(b) FROM (SELECT id, device, fault, status, created_at FROM bookings WHERE id=s.booking_id) b),
	 'history', (SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.started_at DESC),'[]') FROM (SELECT id, started_at, pageviews, contacts, leads, channel, landing, engaged_ms
	   FROM analytics_sessions p WHERE p.visitor=s.visitor AND p.id<>s.id ORDER BY started_at DESC LIMIT 20) h))
	FROM analytics_sessions s WHERE s.id=$1`, id).Scan(&result)
	if isMissing(err) {
		problem(w, 404, "Visit not found")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, result)
}

func (a *app) analyticsHeatmap(w http.ResponseWriter, r *http.Request, _ staff) {
	f, ok := parseReportFilter(r)
	if !ok {
		problem(w, 422, "Choose a valid date range")
		return
	}
	path := cleanPath(r.URL.Query().Get("path"))
	if path == "" {
		path = "/"
	}
	args := append(f.args(), path)
	rowsJSON(w, r, a.db, `WITH cs AS MATERIALIZED (SELECT s.* FROM analytics_sessions s WHERE s.started_at >= $1 AND s.started_at < $2 AND `+sessionWhere+` AND $3::timestamptz IS NOT NULL),
	 ev AS MATERIALIZED (SELECT e.* FROM analytics_events e JOIN cs ON cs.id=e.session_id WHERE e.path=$10)
	SELECT jsonb_build_object(
	 'pages', (SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT e.path AS k, count(*) AS n FROM analytics_events e JOIN cs ON cs.id=e.session_id
	   WHERE e.type='pageview' GROUP BY 1 ORDER BY 2 DESC LIMIT 60) x),
	 'views', (SELECT count(*) FROM ev WHERE type='pageview'),
	 'engaged', (SELECT round(avg(engaged_ms)/1000.0) FROM ev WHERE type='pageview'),
	 'points', (SELECT coalesce(jsonb_agg(jsonb_build_array(round(x::numeric,4), round(y::numeric), dh, vw, type)),'[]') FROM (SELECT * FROM ev WHERE x IS NOT NULL ORDER BY at DESC LIMIT 20000) p),
	 'elements', (SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT type, label, CASE WHEN zone='' THEN 'content' ELSE zone END AS zone, count(*) AS n FROM ev
	   WHERE x IS NOT NULL AND label<>'' GROUP BY 1,2,3 ORDER BY 4 DESC LIMIT 30) x),
	 'scroll', (SELECT coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', (SELECT count(*) FROM ev WHERE type='pageview' AND scroll>=k)) ORDER BY k),'[]')
	   FROM generate_series(10,100,10) k))`, args...)
}
