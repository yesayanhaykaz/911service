package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

type settings struct {
	Phone          string            `json:"phone"`
	PhoneLabel     string            `json:"phoneLabel"`
	WhatsApp       string            `json:"whatsapp"`
	BusinessName   string            `json:"businessName"`
	City           string            `json:"city"`
	MapURL         string            `json:"mapURL"`
	SiteIndexable  *bool             `json:"siteIndexable"`
	BookingEnabled *bool             `json:"bookingEnabled"`
	AnalyticsID    string            `json:"analyticsID"`
	ServiceImages  map[string]string `json:"serviceImages"`
}

func (a *app) validPage(w http.ResponseWriter, r *http.Request, page string) bool {
	switch page {
	case "home", "services", "pricing", "about", "contact":
		return true
	}
	slug, ok := strings.CutPrefix(page, "services.")
	if ok {
		var exists bool
		if err := a.db.QueryRow(r.Context(), "SELECT EXISTS(SELECT FROM products WHERE slug=$1)", slug).Scan(&exists); err != nil {
			failure(w, r, err)
			return false
		}
		if exists {
			return true
		}
	}
	problem(w, 404, "Page not found")
	return false
}

func (a *app) seoPages(w http.ResponseWriter, r *http.Request, _ staff) {
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(jsonb_build_object('slug',slug,'name',translations->'en'->>'name',
		'published',published) ORDER BY sort_order,slug),'[]') FROM products`)
}

func (a *app) updateIndexing(w http.ResponseWriter, r *http.Request, u staff) {
	var in struct {
		SiteIndexable *bool `json:"siteIndexable"`
	}
	if !decode(w, r, &in, 4096) {
		return
	}
	if in.SiteIndexable == nil {
		problem(w, 422, "Choose whether to allow indexing")
		return
	}
	writeCMS(w, r, a, u, "indexing_updated", "site", `UPDATE settings
		SET data=jsonb_set(data,'{siteIndexable}',to_jsonb($1::boolean)),updated_at=now() WHERE id=1`, *in.SiteIndexable)
}

func (a *app) site(w http.ResponseWriter, r *http.Request) {
	locale := r.PathValue("locale")
	if !validLocale(locale) {
		problem(w, 404, "Language not found")
		return
	}
	rowsJSON(w, r, a.db, `SELECT jsonb_build_object('content',(SELECT jsonb_object_agg(section,data) FROM content WHERE locale=$1),
 'settings',data,'updatedAt',greatest(updated_at,(SELECT max(updated_at) FROM content WHERE locale=$1))) FROM settings WHERE id=1`, locale)
}

const visibleSEO = `(page_key NOT LIKE 'services.%' OR EXISTS (
	SELECT FROM products WHERE published AND page_key='services.'||slug
))`

const seoRecords = `SELECT coalesce(jsonb_agg(data||jsonb_build_object('page',page_key,
	'locale',locale,'updatedAt',updated_at) ORDER BY page_key,locale),'[]') FROM page_seo`

func (a *app) listSEO(w http.ResponseWriter, r *http.Request) {
	page := r.URL.Query().Get("page")
	if r.URL.Query().Get("summary") == "1" {
		rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(jsonb_build_object('page',page_key,'locale',locale,
		'canonical',data->>'canonical','noindex',data->'noindex','updatedAt',updated_at)),'[]') FROM page_seo WHERE `+visibleSEO)
		return
	}
	rowsJSON(w, r, a.db, seoRecords+` WHERE ($1='' OR page_key=$1) AND `+visibleSEO, page)
}

func (a *app) listSEOOverrides(w http.ResponseWriter, r *http.Request, _ staff) {
	rowsJSON(w, r, a.db, seoRecords)
}

func (a *app) getSettings(r *http.Request) (settings, error) {
	var s settings
	err := a.db.QueryRow(r.Context(), "SELECT data FROM settings WHERE id=1").Scan(&s)
	return s, err
}
func (a *app) vcard(w http.ResponseWriter, r *http.Request) {
	s, err := a.getSettings(r)
	if err != nil {
		failure(w, r, err)
		return
	}
	esc := strings.NewReplacer("\\", "\\\\", "\r", "", "\n", "\\n", ",", "\\,", ";", "\\;")
	name := esc.Replace(s.BusinessName)
	w.Header().Set("Content-Type", "text/vcard; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="vardan-contact.vcf"`)
	_, _ = w.Write([]byte(strings.Join([]string{"BEGIN:VCARD", "VERSION:3.0", "FN:" + name, "ORG:" + name, "TEL;TYPE=CELL:" + s.Phone, "URL:" + a.origin, "END:VCARD", ""}, "\r\n")))
}

func writeCMS(w http.ResponseWriter, r *http.Request, a *app, u staff, action, target, query string, args ...any) {
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, query, args...)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return audit(ctx, tx, u.ID, action, target)
	})
	if isMissing(err) {
		problem(w, 404, "Record not found")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]bool{"saved": true})
}

func (a *app) updateContent(w http.ResponseWriter, r *http.Request, u staff) {
	locale, section := r.PathValue("locale"), r.PathValue("section")
	if !validLocale(locale) || section == "lang" {
		problem(w, 404, "Content section not found")
		return
	}
	var data any
	if !decode(w, r, &data, 96*1024) {
		return
	}
	original, err := files.ReadFile("migrations/locales.json")
	if err != nil {
		failure(w, r, err)
		return
	}
	var all map[string]map[string]any
	if err := json.Unmarshal(original, &all); err != nil {
		failure(w, r, err)
		return
	}
	shape, exists := all[locale][section]
	if !exists {
		problem(w, 404, "Content section not found")
		return
	}
	if !matchesContent(shape, data, section) {
		problem(w, 422, "Check the content fields and list sizes. Prices and device options support up to 50 entries")
		return
	}
	writeCMS(w, r, a, u, "content_updated", locale+"/"+section, "UPDATE content SET data=$3,updated_at=now() WHERE locale=$1 AND section=$2", locale, section, data)
}

var priceItemsPath = regexp.MustCompile(`^pricing/categories/[0-9]+/items$`)

func matchesContent(original, value any, path string) bool {
	switch shape := original.(type) {
	case map[string]any:
		obj, ok := value.(map[string]any)
		if !ok || len(obj) != len(shape) {
			return false
		}
		for k, child := range shape {
			if !matchesContent(child, obj[k], path+"/"+k) {
				return false
			}
		}
		return true
	case []any:
		arr, ok := value.([]any)
		if !ok {
			return false
		}
		flexible := path == "contact/devices" || priceItemsPath.MatchString(path)
		if flexible && (len(arr) == 0 || len(arr) > 50) || !flexible && len(arr) != len(shape) {
			return false
		}
		for i, item := range arr {
			template := i
			if flexible {
				template = 0
			}
			if !matchesContent(shape[template], item, path+"/"+strconv.Itoa(i)) {
				return false
			}
		}
		return true
	case string:
		s, ok := value.(string)
		if !ok || !validText(s, 4000) {
			return false
		}
		// Slugs are shared route identifiers and must stay stable across locales.
		if strings.HasPrefix(path, "contact/devices/") {
			return validText(s, 120) && strings.TrimSpace(s) != ""
		}
		return !strings.HasSuffix(path, "/slug") || s == shape
	default:
		return original == value
	}
}

var e164 = regexp.MustCompile(`^\+[1-9][0-9]{6,14}$`)
var analytics = regexp.MustCompile(`^[0-9]{0,12}$`)

func httpsURL(value string) (*url.URL, bool) {
	u, err := url.Parse(value)
	return u, err == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && u.Port() == "" && !strings.ContainsAny(value, "\\\r\n\t")
}
func allowedImage(value string) bool {
	if strings.HasPrefix(value, "/") && !strings.HasPrefix(value, "//") && !strings.ContainsAny(value, "\\\r\n\t") {
		u, err := url.Parse(value)
		return err == nil && u.Host == "" && u.RawQuery == "" && u.Fragment == "" && !strings.HasPrefix(u.Path, "//") && !strings.Contains(u.Path, "\\")
	}
	u, ok := httpsURL(value)
	return ok && (u.Hostname() == "i.pinimg.com" || u.Hostname() == "images.unsplash.com") && u.Fragment == ""
}
func (a *app) updateSettings(w http.ResponseWriter, r *http.Request, u staff) {
	var in settings
	if !decode(w, r, &in, 32768) {
		return
	}
	if !e164.MatchString(in.Phone) || !e164.MatchString("+"+in.WhatsApp) || !validText(in.PhoneLabel, 48) || strings.TrimSpace(in.PhoneLabel) == "" ||
		!validText(in.BusinessName, 100) || strings.TrimSpace(in.BusinessName) == "" || !validText(in.City, 100) || strings.TrimSpace(in.City) == "" ||
		in.BookingEnabled == nil || !analytics.MatchString(in.AnalyticsID) {
		problem(w, 422, "Check the business name, city, international phone numbers and analytics ID")
		return
	}
	if in.MapURL != "" {
		parsed, ok := httpsURL(in.MapURL)
		if !ok || !validText(in.MapURL, 2000) || parsed.Hostname() != "www.google.com" || parsed.Path != "/maps/embed" {
			problem(w, 422, "Use a Google Maps embed URL")
			return
		}
	}
	current, err := a.getSettings(r)
	if err != nil {
		failure(w, r, err)
		return
	}
	if in.ServiceImages == nil {
		in.ServiceImages = current.ServiceImages
	}
	if len(in.ServiceImages) != len(current.ServiceImages) {
		problem(w, 422, "Enter an image for every service")
		return
	}
	for key := range current.ServiceImages {
		value := in.ServiceImages[key]
		if !validText(value, 1000) || !allowedImage(value) {
			problem(w, 422, "Service images must be a local path, Pinterest or Unsplash URL")
			return
		}
	}
	writeCMS(w, r, a, u, "settings_updated", "site", `UPDATE settings SET data=CASE WHEN $1::jsonb->'siteIndexable'='null'::jsonb
		THEN jsonb_set($1,'{siteIndexable}',data->'siteIndexable') ELSE $1 END,updated_at=now() WHERE id=1`, in)
}

type faq struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}
type seo struct {
	Title         string          `json:"title"`
	Description   string          `json:"description"`
	Canonical     string          `json:"canonical"`
	OGTitle       string          `json:"ogTitle"`
	OGDescription string          `json:"ogDescription"`
	OGImage       string          `json:"ogImage"`
	NoIndex       bool            `json:"noindex"`
	NoFollow      bool            `json:"nofollow"`
	H1            string          `json:"h1"`
	Intro         string          `json:"intro"`
	Body          string          `json:"body"`
	BodyMarkdown  string          `json:"bodyMarkdown,omitempty"`
	FocusKeyword  string          `json:"focusKeyword"`
	JSONLD        json.RawMessage `json:"jsonLd,omitempty"`
	FAQs          []faq           `json:"faqs"`
}

func validateSEO(in seo) error {
	for _, check := range []struct {
		s string
		n int
	}{{in.Title, 180}, {in.Description, 400}, {in.OGTitle, 180}, {in.OGDescription, 400}, {in.H1, 180}, {in.Intro, 1000}, {in.Body, 8000}, {in.BodyMarkdown, 8000}, {in.FocusKeyword, 180}, {in.Canonical, 2000}, {in.OGImage, 2000}} {
		if !validText(check.s, check.n) {
			return errors.New("An SEO field exceeds its maximum length or contains invalid text")
		}
	}
	if in.Canonical != "" {
		u, ok := httpsURL(in.Canonical)
		if !ok || u.Fragment != "" {
			return errors.New("Canonical must be an absolute HTTPS URL without a fragment")
		}
	}
	if in.OGImage != "" && !allowedImage(in.OGImage) {
		if _, ok := httpsURL(in.OGImage); !ok {
			return errors.New("Social image must be a local path or a HTTPS URL")
		}
	}
	if len(in.JSONLD) > 0 && string(in.JSONLD) != "null" {
		if len(in.JSONLD) > 16384 {
			return errors.New("Structured data exceeds 16 KB")
		}
		var value any
		if err := json.Unmarshal(in.JSONLD, &value); err != nil {
			return errors.New("Invalid structured data")
		}
		switch v := value.(type) {
		case map[string]any:
		case []any:
			for _, item := range v {
				if _, ok := item.(map[string]any); !ok {
					return errors.New("Structured data must contain JSON objects")
				}
			}
		default:
			return errors.New("Structured data must be a JSON object or an array of objects")
		}
	}
	if len(in.FAQs) > 20 {
		return errors.New("Enter up to 20 FAQs")
	}
	for _, item := range in.FAQs {
		if strings.TrimSpace(item.Question) == "" || strings.TrimSpace(item.Answer) == "" || !validText(item.Question, 240) || !validText(item.Answer, 1500) {
			return errors.New("Each FAQ requires a question and answer within the field limits")
		}
	}
	return nil
}
func (a *app) updateSEO(w http.ResponseWriter, r *http.Request, u staff) {
	page, locale := r.PathValue("page"), r.PathValue("locale")
	if !validLocale(locale) {
		problem(w, 404, "Language not found")
		return
	}
	if !a.validPage(w, r, page) {
		return
	}
	var in seo
	if !decode(w, r, &in, 128*1024) {
		return
	}
	if err := validateSEO(in); err != nil {
		problem(w, 422, err.Error())
		return
	}
	a.saveSEO(w, r, u, page, locale, in.OGImage, in, false)
}
func (a *app) deleteSEO(w http.ResponseWriter, r *http.Request, u staff) {
	page, locale := r.PathValue("page"), r.PathValue("locale")
	if !validLocale(locale) {
		problem(w, 404, "Language not found")
		return
	}
	if !a.validPage(w, r, page) {
		return
	}
	writeCMS(w, r, a, u, "seo_reset", page+"/"+locale, "DELETE FROM page_seo WHERE page_key=$1 AND locale=$2", page, locale)
}

func (a *app) patchSEO(w http.ResponseWriter, r *http.Request, u staff) {
	page, locale := r.PathValue("page"), r.PathValue("locale")
	if !validLocale(locale) {
		problem(w, 404, "Language not found")
		return
	}
	if !a.validPage(w, r, page) {
		return
	}
	var patch map[string]json.RawMessage
	if !decode(w, r, &patch, 128*1024) {
		return
	}
	if len(patch) == 0 {
		problem(w, 400, "At least one SEO field is required")
		return
	}
	for key := range patch {
		switch key {
		case "title", "description", "canonical", "ogTitle", "ogDescription", "ogImage", "noindex", "nofollow",
			"h1", "intro", "body", "bodyMarkdown", "focusKeyword", "jsonLd", "faqs":
		default:
			problem(w, 400, "Unknown SEO field")
			return
		}
	}
	data, err := json.Marshal(patch)
	if err != nil {
		failure(w, r, err)
		return
	}
	var candidate seo
	if json.Unmarshal(data, &candidate) != nil {
		problem(w, 400, "Invalid SEO fields")
		return
	}
	if err := validateSEO(candidate); err != nil {
		problem(w, 422, err.Error())
		return
	}
	a.saveSEO(w, r, u, page, locale, candidate.OGImage, json.RawMessage(data), true)
}

func (a *app) saveSEO(w http.ResponseWriter, r *http.Request, u staff, page, locale, image string, data any, merge bool) {
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if slug, ok := strings.CutPrefix(page, "services."); ok {
			var id int64
			if err := tx.QueryRow(ctx, "SELECT id FROM products WHERE slug=$1 FOR KEY SHARE", slug).Scan(&id); err != nil {
				return err
			}
		}
		if err := lockSEOMedia(ctx, tx, image, a.origin); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO page_seo(page_key,locale,data) VALUES ($1,$2,$3)
		ON CONFLICT(page_key,locale) DO UPDATE SET data=CASE WHEN $4 THEN page_seo.data||excluded.data
		ELSE excluded.data END,updated_at=now()`, page, locale, data, merge); err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "seo_updated", page+"/"+locale)
	})
	switch {
	case errors.Is(err, errSEOMediaMissing):
		problem(w, 422, "The selected image no longer exists")
	case isMissing(err):
		problem(w, 404, "Page not found")
	case err != nil:
		failure(w, r, err)
	default:
		writeJSON(w, 200, map[string]bool{"saved": true})
	}
}
