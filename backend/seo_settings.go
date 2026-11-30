package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
)

const seoCacheTTL = 15 * time.Second

type indexNowResult struct {
	At      time.Time `json:"at"`
	Count   int       `json:"count"`
	Status  int       `json:"status"`
	Message string    `json:"message"`
}

// seoDoc is the stored "seo" settings document.
type seoDoc struct {
	GoogleVerification         []string           `json:"googleVerification"`
	BingVerification           string             `json:"bingVerification"`
	YandexVerification         string             `json:"yandexVerification"`
	PinterestVerification      string             `json:"pinterestVerification"`
	FacebookDomainVerification string             `json:"facebookDomainVerification"`
	OpenAIChallenge            string             `json:"openaiChallenge"`
	OtherMeta                  []metaTag          `json:"otherMeta"`
	Files                      []verificationFile `json:"files"`

	GA4               string `json:"ga4"`
	GTM               string `json:"gtm"`
	MetaPixel         string `json:"metaPixel"`
	TikTokPixel       string `json:"tiktokPixel"`
	YandexMetrica     string `json:"yandexMetrica"`
	Clarity           string `json:"clarity"`
	MetaTestEventCode string `json:"metaTestEventCode"`

	ShareImage     string   `json:"shareImage"`
	SocialProfiles []string `json:"socialProfiles"`
	TwitterHandle  string   `json:"twitterHandle"`
	StreetAddress  string   `json:"streetAddress"`
	PostalCode     string   `json:"postalCode"`
	Latitude       string   `json:"latitude"`
	Longitude      string   `json:"longitude"`
	PriceRange     string   `json:"priceRange"`
	OpeningHours   []string `json:"openingHours"`

	HideSite        bool     `json:"hideSite"`
	BlockAITraining bool     `json:"blockAITraining"`
	DisallowPaths   []string `json:"disallowPaths"`
	CustomRobots    string   `json:"customRobots"`

	SitemapExtraURLs    []string `json:"sitemapExtraURLs"`
	SitemapExcludePaths []string `json:"sitemapExcludePaths"`

	IndexNowKey  string          `json:"indexNowKey"`
	IndexNowLast *indexNowResult `json:"indexNowLast,omitempty"`
}

// seoInput is what the console submits. Lists are edited as one entry per line.
type seoInput struct {
	GoogleVerification         string             `json:"googleVerification"`
	BingVerification           string             `json:"bingVerification"`
	YandexVerification         string             `json:"yandexVerification"`
	PinterestVerification      string             `json:"pinterestVerification"`
	FacebookDomainVerification string             `json:"facebookDomainVerification"`
	OpenAIChallenge            string             `json:"openaiChallenge"`
	OtherMeta                  string             `json:"otherMeta"`
	Files                      []verificationFile `json:"files"`

	GA4                 string `json:"ga4"`
	GTM                 string `json:"gtm"`
	MetaPixel           string `json:"metaPixel"`
	TikTokPixel         string `json:"tiktokPixel"`
	YandexMetrica       string `json:"yandexMetrica"`
	Clarity             string `json:"clarity"`
	MetaTestEventCode   string `json:"metaTestEventCode"`
	MetaCapiToken       string `json:"metaCapiToken"`
	RemoveMetaCapiToken bool   `json:"removeMetaCapiToken"`

	ShareImage     string `json:"shareImage"`
	SocialProfiles string `json:"socialProfiles"`
	TwitterHandle  string `json:"twitterHandle"`
	StreetAddress  string `json:"streetAddress"`
	PostalCode     string `json:"postalCode"`
	Latitude       string `json:"latitude"`
	Longitude      string `json:"longitude"`
	PriceRange     string `json:"priceRange"`
	OpeningHours   string `json:"openingHours"`

	HideSite        bool   `json:"hideSite"`
	BlockAITraining bool   `json:"blockAITraining"`
	DisallowPaths   string `json:"disallowPaths"`
	CustomRobots    string `json:"customRobots"`

	SitemapExtraURLs    string `json:"sitemapExtraURLs"`
	SitemapExcludePaths string `json:"sitemapExcludePaths"`
}

// normalizeSEOInput validates every field and returns the document to store.
func normalizeSEOInput(in seoInput, origin string) (seoDoc, string, *fieldError) {
	var doc seoDoc
	var err *fieldError
	if doc.GoogleVerification, err = googleCodes(in.GoogleVerification); err != nil {
		return doc, "", err
	}
	checks := []struct {
		target            *string
		field, label, raw string
		names             []string
		pattern           interface{ MatchString(string) bool }
	}{
		{&doc.BingVerification, "bingVerification", "Bing code", in.BingVerification, []string{"msvalidate.01"}, bingCode},
		{&doc.YandexVerification, "yandexVerification", "Yandex code", in.YandexVerification, []string{"yandex-verification"}, yandexCode},
		{&doc.PinterestVerification, "pinterestVerification", "Pinterest code", in.PinterestVerification, []string{"p:domain_verify"}, pinterestCode},
		{&doc.FacebookDomainVerification, "facebookDomainVerification", "Facebook domain code", in.FacebookDomainVerification, []string{"facebook-domain-verification"}, facebookCode},
	}
	for _, c := range checks {
		if *c.target, err = verificationCode(c.field, c.label, c.raw, c.names, c.pattern); err != nil {
			return doc, "", err
		}
	}
	doc.OpenAIChallenge = strings.TrimSpace(in.OpenAIChallenge)
	if doc.OpenAIChallenge != "" && !openAIToken.MatchString(doc.OpenAIChallenge) {
		return doc, "", fieldErr("openaiChallenge", "ChatGPT / OpenAI token: paste only the token text (8–512 letters, digits or -_.:=+/)")
	}
	if doc.OtherMeta, err = parseOtherMeta(in.OtherMeta); err != nil {
		return doc, "", err
	}
	if doc.Files, err = normalizeFiles(in.Files); err != nil {
		return doc, "", err
	}
	for _, t := range []struct {
		target *string
		field  string
		raw    string
	}{
		{&doc.GA4, "ga4", in.GA4}, {&doc.GTM, "gtm", in.GTM}, {&doc.MetaPixel, "metaPixel", in.MetaPixel},
		{&doc.TikTokPixel, "tiktokPixel", in.TikTokPixel}, {&doc.YandexMetrica, "yandexMetrica", in.YandexMetrica},
		{&doc.Clarity, "clarity", in.Clarity}, {&doc.MetaTestEventCode, "metaTestEventCode", in.MetaTestEventCode},
	} {
		if *t.target, err = normalizeTracker(t.field, t.raw); err != nil {
			return doc, "", err
		}
	}
	token, err := normalizeCapiToken(in.MetaCapiToken)
	if err != nil {
		return doc, "", err
	}
	if doc.ShareImage, err = shareImage(in.ShareImage); err != nil {
		return doc, "", err
	}
	if doc.SocialProfiles, err = socialProfiles(in.SocialProfiles); err != nil {
		return doc, "", err
	}
	doc.TwitterHandle = strings.TrimSpace(in.TwitterHandle)
	if doc.TwitterHandle != "" {
		if !twitterHandle.MatchString(doc.TwitterHandle) {
			return doc, "", fieldErr("twitterHandle", "X (Twitter) handle must be 1–15 letters, digits or underscores, for example @service911")
		}
		doc.TwitterHandle = "@" + strings.TrimPrefix(doc.TwitterHandle, "@")
	}
	for _, t := range []struct {
		target            *string
		field, label, raw string
		max               int
	}{
		{&doc.StreetAddress, "streetAddress", "Street address", in.StreetAddress, 200},
		{&doc.PostalCode, "postalCode", "Postal code", in.PostalCode, 20},
		{&doc.PriceRange, "priceRange", "Price range", in.PriceRange, 30},
	} {
		*t.target = strings.Join(strings.Fields(t.raw), " ")
		if !validText(*t.target, t.max) || !cleanText(*t.target) || strings.ContainsAny(*t.target, "<>") {
			return doc, "", fieldErr(t.field, "%s must be plain text up to %d characters", t.label, t.max)
		}
	}
	if doc.Latitude, err = coordinate("latitude", "Latitude", in.Latitude, 90); err != nil {
		return doc, "", err
	}
	if doc.Longitude, err = coordinate("longitude", "Longitude", in.Longitude, 180); err != nil {
		return doc, "", err
	}
	if (doc.Latitude == "") != (doc.Longitude == "") {
		return doc, "", fieldErr("latitude", "Enter both latitude and longitude, or leave both empty")
	}
	if doc.OpeningHours, err = openingHours(in.OpeningHours); err != nil {
		return doc, "", err
	}
	doc.HideSite, doc.BlockAITraining = in.HideSite, in.BlockAITraining
	if doc.DisallowPaths, err = robotsPaths("disallowPaths", "Extra disallowed paths", in.DisallowPaths, 100); err != nil {
		return doc, "", err
	}
	if doc.CustomRobots, err = customRobots(in.CustomRobots); err != nil {
		return doc, "", err
	}
	if doc.SitemapExtraURLs, err = sitemapURLs(in.SitemapExtraURLs, origin); err != nil {
		return doc, "", err
	}
	if doc.SitemapExcludePaths, err = sitemapExcludes(in.SitemapExcludePaths); err != nil {
		return doc, "", err
	}
	return doc, token, nil
}

// Environment variables supply defaults. A value saved in the console wins.
var seoEnvNames = map[string]string{
	"googleVerification":         "GOOGLE_SITE_VERIFICATION",
	"bingVerification":           "BING_SITE_VERIFICATION",
	"yandexVerification":         "YANDEX_VERIFICATION",
	"pinterestVerification":      "PINTEREST_VERIFICATION",
	"facebookDomainVerification": "FACEBOOK_DOMAIN_VERIFICATION",
	"openaiChallenge":            "OPENAI_APPS_CHALLENGE",
	"ga4":                        "GA4_MEASUREMENT_ID",
	"gtm":                        "GTM_CONTAINER_ID",
	"metaPixel":                  "META_PIXEL_ID",
	"tiktokPixel":                "TIKTOK_PIXEL_ID",
	"yandexMetrica":              "YANDEX_METRICA_ID",
	"clarity":                    "CLARITY_PROJECT_ID",
	"metaTestEventCode":          "META_TEST_EVENT_CODE",
	"metaCapiToken":              "META_CAPI_TOKEN",
	"indexNowKey":                "INDEXNOW_KEY",
}

type seoSnapshot struct {
	stored    seoDoc
	tokenSet  bool
	updatedAt time.Time
	effective seoDoc
	token     string
	status    map[string]string
	env       map[string]string
	public    []byte
}

type seoStore struct {
	mu      sync.Mutex
	value   *seoSnapshot
	expires time.Time
}

func (s *seoStore) invalidate() {
	s.mu.Lock()
	s.value = nil
	s.mu.Unlock()
}

// resolveSEO applies environment defaults to empty saved values and reports where each value came from.
func resolveSEO(stored seoDoc, token string, getenv func(string) string) (seoDoc, string, map[string]string, map[string]string) {
	eff := stored
	status := map[string]string{}
	env := map[string]string{}
	read := func(field string) string {
		value := strings.TrimSpace(getenv(seoEnvNames[field]))
		return value
	}
	pick := func(field string, target *string, normalize func(string) (string, *fieldError)) {
		if *target != "" {
			status[field] = "active"
			return
		}
		raw := read(field)
		if raw == "" {
			status[field] = "off"
			return
		}
		value, err := normalize(raw)
		if err != nil || value == "" {
			slog.Warn("ignoring invalid SEO environment variable", "variable", seoEnvNames[field])
			status[field] = "off"
			return
		}
		*target = value
		status[field] = "env"
		if field != "metaCapiToken" {
			env[field] = value
		}
	}
	codes := func(field, label string, names []string, pattern interface{ MatchString(string) bool }) func(string) (string, *fieldError) {
		return func(v string) (string, *fieldError) { return verificationCode(field, label, v, names, pattern) }
	}
	if len(eff.GoogleVerification) > 0 {
		status["googleVerification"] = "active"
	} else if raw := read("googleVerification"); raw == "" {
		status["googleVerification"] = "off"
	} else if list, err := googleCodes(strings.ReplaceAll(raw, ",", "\n")); err != nil || len(list) == 0 {
		slog.Warn("ignoring invalid SEO environment variable", "variable", seoEnvNames["googleVerification"])
		status["googleVerification"] = "off"
	} else {
		eff.GoogleVerification = list
		status["googleVerification"] = "env"
		env["googleVerification"] = strings.Join(list, "\n")
	}
	pick("bingVerification", &eff.BingVerification, codes("bingVerification", "Bing code", []string{"msvalidate.01"}, bingCode))
	pick("yandexVerification", &eff.YandexVerification, codes("yandexVerification", "Yandex code", []string{"yandex-verification"}, yandexCode))
	pick("pinterestVerification", &eff.PinterestVerification, codes("pinterestVerification", "Pinterest code", []string{"p:domain_verify"}, pinterestCode))
	pick("facebookDomainVerification", &eff.FacebookDomainVerification, codes("facebookDomainVerification", "Facebook code", []string{"facebook-domain-verification"}, facebookCode))
	pick("openaiChallenge", &eff.OpenAIChallenge, func(v string) (string, *fieldError) {
		if !openAIToken.MatchString(v) {
			return "", fieldErr("openaiChallenge", "invalid")
		}
		return v, nil
	})
	for _, spec := range trackerSpecs {
		var target *string
		switch spec.field {
		case "ga4":
			target = &eff.GA4
		case "gtm":
			target = &eff.GTM
		case "metaPixel":
			target = &eff.MetaPixel
		case "tiktokPixel":
			target = &eff.TikTokPixel
		case "yandexMetrica":
			target = &eff.YandexMetrica
		case "clarity":
			target = &eff.Clarity
		case "metaTestEventCode":
			target = &eff.MetaTestEventCode
		}
		field := spec.field
		pick(field, target, func(v string) (string, *fieldError) { return normalizeTracker(field, v) })
	}
	effectiveToken := token
	pick("metaCapiToken", &effectiveToken, normalizeCapiToken)
	pick("indexNowKey", &eff.IndexNowKey, func(v string) (string, *fieldError) {
		if !indexNowKeyPattern.MatchString(v) {
			return "", fieldErr("indexNowKey", "invalid")
		}
		return v, nil
	})
	// Server events need both a pixel and a token.
	if eff.MetaPixel == "" || effectiveToken == "" {
		status["serverEvents"] = "off"
	} else if status["metaCapiToken"] == "env" || status["metaPixel"] == "env" {
		status["serverEvents"] = "env"
	} else {
		status["serverEvents"] = "active"
	}
	return eff, effectiveToken, status, env
}

type publicFile struct {
	Path        string `json:"path"`
	Content     string `json:"content"`
	ContentType string `json:"contentType"`
}

type seoPublic struct {
	seoDoc
	Files        []publicFile `json:"files"`
	ServerEvents bool         `json:"serverEvents"`
}

func publicSEO(eff seoDoc, serverEvents bool) seoPublic {
	out := seoPublic{seoDoc: eff, ServerEvents: serverEvents}
	out.IndexNowLast = nil
	out.MetaTestEventCode = ""
	for _, f := range eff.Files {
		out.Files = append(out.Files, publicFile{f.Path, f.Content, fileContentType(f.Path)})
	}
	if eff.OpenAIChallenge != "" {
		out.Files = append(out.Files, publicFile{"/.well-known/openai-apps-challenge", eff.OpenAIChallenge, "text/plain; charset=utf-8"})
	}
	if eff.IndexNowKey != "" {
		out.Files = append(out.Files,
			publicFile{"/indexnow.txt", eff.IndexNowKey, "text/plain; charset=utf-8"},
			publicFile{"/" + eff.IndexNowKey + ".txt", eff.IndexNowKey, "text/plain; charset=utf-8"})
	}
	if out.Files == nil {
		out.Files = []publicFile{}
	}
	return out
}

func (a *app) seoState(ctx context.Context) (*seoSnapshot, error) {
	a.seo.mu.Lock()
	defer a.seo.mu.Unlock()
	if a.seo.value != nil && time.Now().Before(a.seo.expires) {
		return a.seo.value, nil
	}
	var stored seoDoc
	var secrets struct {
		MetaCapiToken string `json:"metaCapiToken"`
	}
	snap := &seoSnapshot{}
	err := a.db.QueryRow(ctx, "SELECT data,secrets,updated_at FROM seo_settings WHERE id=1").Scan(&stored, &secrets, &snap.updatedAt)
	if err != nil {
		return nil, err
	}
	snap.stored, snap.tokenSet = stored, secrets.MetaCapiToken != ""
	snap.effective, snap.token, snap.status, snap.env = resolveSEO(stored, secrets.MetaCapiToken, a.getenv)
	if snap.public, err = json.Marshal(publicSEO(snap.effective, snap.status["serverEvents"] != "off")); err != nil {
		return nil, err
	}
	a.seo.value, a.seo.expires = snap, time.Now().Add(seoCacheTTL)
	return snap, nil
}

func (a *app) publicSEOSettings(w http.ResponseWriter, r *http.Request) {
	snap, err := a.seoState(r.Context())
	if err != nil {
		failure(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(snap.public)
}

type seoAdminView struct {
	Settings         seoDoc            `json:"settings"`
	Status           map[string]string `json:"status"`
	Env              map[string]string `json:"env"`
	MetaCapiTokenSet bool              `json:"metaCapiTokenSet"`
	UpdatedAt        time.Time         `json:"updatedAt"`
	Origin           string            `json:"origin"`
}

func (a *app) adminSEOView(snap *seoSnapshot) seoAdminView {
	stored := snap.stored
	for _, list := range []*[]string{&stored.GoogleVerification, &stored.SocialProfiles, &stored.OpeningHours, &stored.DisallowPaths, &stored.SitemapExtraURLs, &stored.SitemapExcludePaths} {
		if *list == nil {
			*list = []string{}
		}
	}
	if stored.OtherMeta == nil {
		stored.OtherMeta = []metaTag{}
	}
	if stored.Files == nil {
		stored.Files = []verificationFile{}
	}
	return seoAdminView{Settings: stored, Status: snap.status, Env: snap.env, MetaCapiTokenSet: snap.tokenSet, UpdatedAt: snap.updatedAt, Origin: a.origin}
}

func (a *app) getSEOSettings(w http.ResponseWriter, r *http.Request, _ staff) {
	snap, err := a.seoState(r.Context())
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, a.adminSEOView(snap))
}

func fieldProblem(w http.ResponseWriter, err *fieldError) {
	writeJSON(w, 422, map[string]string{"error": err.Message, "field": err.Field})
}

// checkShareImage requires library images to have the 1.91:1 shape social networks expect.
func (a *app) checkShareImage(ctx context.Context, tx pgx.Tx, image string) *fieldError {
	u, err := url.Parse(image)
	if image == "" || err != nil || !strings.HasPrefix(u.Path, seoMediaPrefix) || (u.IsAbs() && !strings.EqualFold(u.Scheme+"://"+u.Host, a.origin)) {
		return nil
	}
	if err := lockSEOMedia(ctx, tx, image, a.origin); err != nil {
		return fieldErr("shareImage", "The selected share image no longer exists in the image library")
	}
	id, _ := strconv.ParseInt(strings.TrimPrefix(u.Path, seoMediaPrefix), 10, 64)
	var width, height int
	if err := tx.QueryRow(ctx, "SELECT width,height FROM seo_media WHERE id=$1", id).Scan(&width, &height); err != nil {
		return fieldErr("shareImage", "The selected share image no longer exists in the image library")
	}
	return shareImageSize(width, height)
}

func shareImageSize(width, height int) *fieldError {
	ratio := float64(width) / float64(height)
	if width < 1200 || height < 630 || ratio < 1.85 || ratio > 1.97 {
		return fieldErr("shareImage", "Default share image must be at least 1200×630 pixels with a 1.91:1 shape; the selected image is %d×%d", width, height)
	}
	return nil
}

var errSEOFieldInvalid = errors.New("invalid SEO settings field")

func (a *app) updateSEOSettings(w http.ResponseWriter, r *http.Request, u staff) {
	var in seoInput
	if !decode(w, r, &in, 200*1024) {
		return
	}
	doc, token, ferr := normalizeSEOInput(in, a.origin)
	if ferr != nil {
		fieldProblem(w, ferr)
		return
	}
	ctx := r.Context()
	var imageErr *fieldError
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if imageErr = a.checkShareImage(ctx, tx, doc.ShareImage); imageErr != nil {
			return errSEOFieldInvalid
		}
		var current seoDoc
		if err := tx.QueryRow(ctx, "SELECT data FROM seo_settings WHERE id=1 FOR UPDATE").Scan(&current); err != nil {
			return err
		}
		// IndexNow state is managed by its own actions.
		doc.IndexNowKey, doc.IndexNowLast = current.IndexNowKey, current.IndexNowLast
		secret := "keep"
		if token != "" {
			secret = "set"
		} else if in.RemoveMetaCapiToken {
			secret = "remove"
		}
		if _, err := tx.Exec(ctx, `UPDATE seo_settings SET data=$1, secrets=CASE $2
			WHEN 'set' THEN secrets||jsonb_build_object('metaCapiToken',$3::text)
			WHEN 'remove' THEN secrets-'metaCapiToken' ELSE secrets END, updated_at=now() WHERE id=1`, doc, secret, token); err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "seo_settings_updated", "seo")
	})
	if errors.Is(err, errSEOFieldInvalid) {
		fieldProblem(w, imageErr)
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	a.seo.invalidate()
	a.getSEOSettings(w, r, u)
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
	writeCMS(w, r, a, u, "indexing_updated", "site", `UPDATE seo_settings
		SET data=jsonb_set(data,'{hideSite}',to_jsonb(NOT $1::boolean)),updated_at=now() WHERE id=1`, *in.SiteIndexable)
	a.seo.invalidate()
}

func randomKey() (string, error) {
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return hex.EncodeToString(raw), nil
}

func (a *app) generateIndexNowKey(w http.ResponseWriter, r *http.Request, u staff) {
	key, err := randomKey()
	if err != nil {
		failure(w, r, err)
		return
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE seo_settings SET data=jsonb_set(data,'{indexNowKey}',to_jsonb($1::text))-'indexNowLast',
			updated_at=now() WHERE id=1`, key); err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "indexnow_key_generated", "seo")
	})
	if err != nil {
		failure(w, r, err)
		return
	}
	a.seo.invalidate()
	a.getSEOSettings(w, r, u)
}
