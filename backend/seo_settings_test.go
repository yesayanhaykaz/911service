package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

const testOrigin = "https://911service.am"

func TestParseMetaTag(t *testing.T) {
	for _, tc := range []struct{ in, name, content string }{
		{`<meta name="google-site-verification" content="abcDEF123_-xyz789" />`, "google-site-verification", "abcDEF123_-xyz789"},
		{`<META NAME='msvalidate.01' CONTENT='0123456789ABCDEF0123456789ABCDEF'>`, "msvalidate.01", "0123456789ABCDEF0123456789ABCDEF"},
		{`<meta content="x1" property="fb:app_id">`, "fb:app_id", "x1"},
		{`<meta name=yandex-verification content=0123456789abcdef>`, "yandex-verification", "0123456789abcdef"},
	} {
		name, content, ok := parseMetaTag(tc.in)
		if !ok || name != tc.name || content != tc.content {
			t.Errorf("parseMetaTag(%q) = %q, %q, %v", tc.in, name, content, ok)
		}
	}
	for _, bad := range []string{`meta name="x" content="y"`, `<meta name="x">`, `<meta name="x" content="y"><script>`, `<meta name="x" content="y"`} {
		if _, _, ok := parseMetaTag(bad); ok {
			t.Errorf("parseMetaTag accepted %q", bad)
		}
	}
}

func TestVerificationCodes(t *testing.T) {
	codes, err := googleCodes("abcDEF123_-xyz789abc\n<meta name=\"google-site-verification\" content=\"second-code_ABCDEFGHIJ\" />, \nabcDEF123_-xyz789abc")
	if err != nil || len(codes) != 2 || codes[1] != "second-code_ABCDEFGHIJ" {
		t.Fatalf("google codes: %v %v", codes, err)
	}
	if _, err := googleCodes("short"); err == nil || err.Field != "googleVerification" {
		t.Fatal("short Google code accepted")
	}
	if _, err := googleCodes(`<meta name="msvalidate.01" content="0123456789ABCDEF0123456789ABCDEF" />`); err == nil || !strings.Contains(err.Message, "msvalidate.01") {
		t.Fatalf("Bing tag in Google field: %v", err)
	}
	if _, err := googleCodes(strings.Repeat("abcdefghijklmnop\n", 1) + strings.Join(func() []string {
		var out []string
		for i := 0; i < 11; i++ {
			out = append(out, "code-number-"+strings.Repeat("x", i+1))
		}
		return out
	}(), "\n")); err == nil {
		t.Fatal("more than 10 Google codes accepted")
	}
	for _, tc := range []struct {
		raw     string
		pattern interface{ MatchString(string) bool }
		names   []string
		want    string
		ok      bool
	}{
		{"0123456789ABCDEF0123456789ABCDEF", bingCode, []string{"msvalidate.01"}, "0123456789ABCDEF0123456789ABCDEF", true},
		{`<meta name="msvalidate.01" content="0123456789ABCDEF0123456789ABCDEF" />`, bingCode, []string{"msvalidate.01"}, "0123456789ABCDEF0123456789ABCDEF", true},
		{"0123456789ABCDEF", bingCode, []string{"msvalidate.01"}, "", false},
		{"0123456789abcdef", yandexCode, []string{"yandex-verification"}, "0123456789abcdef", true},
		{"zzzz456789abcdef", yandexCode, []string{"yandex-verification"}, "", false},
		{`<meta name="p:domain_verify" content="0123456789abcdef0123456789abcdef"/>`, pinterestCode, []string{"p:domain_verify"}, "0123456789abcdef0123456789abcdef", true},
		{"abcdefghijklmnopqrstuvwxyz1234", facebookCode, []string{"facebook-domain-verification"}, "abcdefghijklmnopqrstuvwxyz1234", true},
		{"has spaces in it but long enough", facebookCode, []string{"facebook-domain-verification"}, "", false},
		{"", bingCode, nil, "", true},
	} {
		got, err := verificationCode("f", "Label", tc.raw, tc.names, tc.pattern)
		if (err == nil) != tc.ok || got != tc.want {
			t.Errorf("verificationCode(%q) = %q, %v", tc.raw, got, err)
		}
	}
}

func TestOtherMeta(t *testing.T) {
	tags, err := parseOtherMeta("norton-safeweb-site-verification = abc123\n<meta name=\"ahrefs-site-verification\" content=\"xyz\">\n\n")
	if err != nil || len(tags) != 2 || tags[0].Name != "norton-safeweb-site-verification" || tags[1].Content != "xyz" {
		t.Fatalf("other meta: %v %v", tags, err)
	}
	for _, bad := range []string{"no equals sign", "robots = noindex", "og:title = Hi", "bad name! = x", "name = ", "x = <script>", `<meta content="no name">`} {
		if _, err := parseOtherMeta(bad); err == nil || err.Field != "otherMeta" {
			t.Errorf("other meta accepted %q", bad)
		}
	}
}

func TestVerificationFiles(t *testing.T) {
	for _, path := range []string{"/google1234567890abcdef.html", "/BingSiteAuth.xml", "/.well-known/apple-developer-merchantid-domain-association", "/.well-known/apple-app-site-association", "/yandex_0123456789abcdef.html"} {
		if err := validVerificationPath(path); err != nil {
			t.Errorf("safe path %q rejected: %v", path, err)
		}
	}
	for _, path := range []string{"/", "/../etc/passwd", "/a/../b", "/admin/x.html", "/API/x", "/_next/x.js", "/robots.txt", "/sitemap.xml", "/SITEMAP.XML", "/indexnow.txt",
		"/en/x.html", "/a//b", "/a/", "relative.html", "/a b.html", "/a%2fb", "/.well-known", "/.well-known/openai-apps-challenge", "/a/b/c/d/e", "/x?y=1"} {
		if err := validVerificationPath(path); err == nil {
			t.Errorf("unsafe path %q accepted", path)
		}
	}
	files, err := normalizeFiles([]verificationFile{{Path: "google1234567890abcdef.html"}, {Path: " ", Content: " "}, {Path: "/BingSiteAuth.xml", Content: "<?xml version=\"1.0\"?><users><user>ABC</user></users>"}})
	if err != nil || len(files) != 2 || files[0].Path != "/google1234567890abcdef.html" || files[0].Content != "google-site-verification: google1234567890abcdef.html" {
		t.Fatalf("files: %+v %v", files, err)
	}
	if _, err := normalizeFiles([]verificationFile{{Path: "/BingSiteAuth.xml"}}); err == nil {
		t.Fatal("empty non-Google file accepted")
	}
	if _, err := normalizeFiles([]verificationFile{{Path: "/a.txt", Content: "1"}, {Path: "/A.txt", Content: "2"}}); err == nil {
		t.Fatal("duplicate path accepted")
	}
	if got := fileContentType("/.well-known/apple-app-site-association"); got != "application/json" {
		t.Errorf("apple association type %q", got)
	}
	if got := fileContentType("/BingSiteAuth.xml"); !strings.HasPrefix(got, "application/xml") {
		t.Errorf("xml type %q", got)
	}
}

func TestTrackerIDs(t *testing.T) {
	for _, tc := range []struct{ field, in, want string }{
		{"ga4", " g-abc123xyz9 ", "G-ABC123XYZ9"},
		{"gtm", "gtm-abc1234", "GTM-ABC1234"},
		{"metaPixel", "123456789012345", "123456789012345"},
		{"tiktokPixel", "cabcdefghij1234567890", "CABCDEFGHIJ1234567890"},
		{"yandexMetrica", "109126244", "109126244"},
		{"clarity", "ABCD1234EF", "abcd1234ef"},
		{"metaTestEventCode", "test12345", "TEST12345"},
		{"ga4", "", ""},
	} {
		got, err := normalizeTracker(tc.field, tc.in)
		if err != nil || got != tc.want {
			t.Errorf("%s(%q) = %q, %v", tc.field, tc.in, got, err)
		}
	}
	for _, tc := range []struct{ field, in string }{
		{"ga4", "UA-12345-1"}, {"ga4", "G-"}, {"gtm", "GT-1234"}, {"metaPixel", "12345"}, {"metaPixel", "12345678901a"},
		{"tiktokPixel", "short"}, {"yandexMetrica", "12ab"}, {"clarity", "bad id!"}, {"metaTestEventCode", "12345"},
	} {
		if _, err := normalizeTracker(tc.field, tc.in); err == nil || err.Field != tc.field {
			t.Errorf("%s accepted %q", tc.field, tc.in)
		}
	}
	if _, err := normalizeCapiToken("EAAB" + strings.Repeat("x", 60)); err != nil {
		t.Errorf("valid token rejected: %v", err)
	}
	if _, err := normalizeCapiToken("too short"); err == nil {
		t.Error("invalid token accepted")
	}
}

func TestRobotsValidation(t *testing.T) {
	paths, err := robotsPaths("disallowPaths", "Paths", "/private\n/*.pdf$\n/search?q=", 10)
	if err != nil || len(paths) != 3 {
		t.Fatalf("robots paths: %v %v", paths, err)
	}
	for _, bad := range []string{"private", "/with space", "https://x.test/a"} {
		if _, err := robotsPaths("disallowPaths", "Paths", bad, 10); err == nil {
			t.Errorf("robots path %q accepted", bad)
		}
	}
	rules, err := customRobots("# Slow down Yandex\nUser-agent: Yandex\nCrawl-delay: 2\nDisallow: /tmp\n\nSitemap: https://911service.am/extra.xml")
	if err != nil || !strings.Contains(rules, "Crawl-delay: 2") {
		t.Fatalf("custom rules: %q %v", rules, err)
	}
	for _, bad := range []string{"Disallow: /x", "User-agent: *\nNonsense line", "User-agent: *\nCrawl-delay: 100", "Sitemap: http://insecure.test/s.xml", "User-agent:", "User-agent: *\nDisallow: relative"} {
		if _, err := customRobots(bad); err == nil || err.Field != "customRobots" {
			t.Errorf("custom rules accepted %q", bad)
		}
	}
}

func TestSitemapValidation(t *testing.T) {
	urls, err := sitemapURLs("/landing\nhttps://911service.am/en/promo?x=1\nhttps://911SERVICE.am/landing\n/landing", testOrigin)
	if err != nil || len(urls) != 2 || urls[0] != "https://911service.am/landing" {
		t.Fatalf("sitemap urls: %v %v", urls, err)
	}
	for _, bad := range []string{"https://other.test/page", "//other.test/x", "http://911service.am/x", "/admin/users", "/api/public/catalog", "javascript:alert(1)", "/a#frag", "/a b"} {
		if _, err := sitemapURLs(bad, testOrigin); err == nil {
			t.Errorf("sitemap URL %q accepted", bad)
		}
	}
	excludes, err := sitemapExcludes("/pricing\n/en/services/*")
	if err != nil || len(excludes) != 2 {
		t.Fatalf("excludes: %v %v", excludes, err)
	}
	for _, bad := range []string{"pricing", "*", "/a*b", "/a?b"} {
		if _, err := sitemapExcludes(bad); err == nil {
			t.Errorf("exclude %q accepted", bad)
		}
	}
}

func TestBrandValidation(t *testing.T) {
	profiles, err := socialProfiles("https://www.facebook.com/911service\nhttps://instagram.com/911service\nhttps://www.facebook.com/911service")
	if err != nil || len(profiles) != 2 {
		t.Fatalf("profiles: %v %v", profiles, err)
	}
	for _, bad := range []string{"facebook.com/x", "http://facebook.com/x", "javascript:alert(1)"} {
		if _, err := socialProfiles(bad); err == nil {
			t.Errorf("profile %q accepted", bad)
		}
	}
	for _, ok := range []string{"", "/logo.jpg", "/api/public/media/12", "https://cdn.example.com/share.png"} {
		if _, err := shareImage(ok); err != nil {
			t.Errorf("share image %q rejected: %v", ok, err)
		}
	}
	for _, bad := range []string{"//evil.test/x.png", "javascript:alert(1)", "http://x.test/a.png", "/a\\b.png"} {
		if _, err := shareImage(bad); err == nil {
			t.Errorf("share image %q accepted", bad)
		}
	}
	if shareImageSize(1200, 630) != nil || shareImageSize(2400, 1260) != nil {
		t.Error("1.91:1 image rejected")
	}
	if shareImageSize(1080, 1080) == nil || shareImageSize(800, 418) == nil {
		t.Error("wrong share image size accepted")
	}
	hours, err := openingHours("Mo-Sa 09:00-21:00\nSu   10:00-18:00\nMo,We,Fr 08:30-12:00")
	if err != nil || len(hours) != 3 || hours[1] != "Su 10:00-18:00" {
		t.Fatalf("hours: %v %v", hours, err)
	}
	for _, bad := range []string{"Monday 9-5", "Mo-Sa 9:00-21:00", "Mo 25:00-26:00"} {
		if _, err := openingHours(bad); err == nil {
			t.Errorf("hours %q accepted", bad)
		}
	}
	if v, err := coordinate("latitude", "Latitude", " 40.1811 ", 90); err != nil || v != "40.1811" {
		t.Errorf("latitude: %q %v", v, err)
	}
	if _, err := coordinate("latitude", "Latitude", "91", 90); err == nil {
		t.Error("latitude 91 accepted")
	}
}

func TestNormalizeSEOInput(t *testing.T) {
	doc, token, err := normalizeSEOInput(seoInput{
		GoogleVerification: "abcDEF123_-xyz789abc", GA4: "g-test1234", TwitterHandle: "service911",
		Latitude: "40.18", Longitude: "44.51", MetaCapiToken: "EAAB" + strings.Repeat("y", 60),
		Files: []verificationFile{{Path: "/google1234567890abcdef.html"}}, HideSite: true,
	}, testOrigin)
	if err != nil || doc.GA4 != "G-TEST1234" || doc.TwitterHandle != "@service911" || token == "" || !doc.HideSite || len(doc.Files) != 1 {
		t.Fatalf("normalize: %+v %q %v", doc, token, err)
	}
	if _, _, err := normalizeSEOInput(seoInput{Latitude: "40.1"}, testOrigin); err == nil || err.Field != "latitude" {
		t.Fatalf("lone latitude accepted: %v", err)
	}
	if _, _, err := normalizeSEOInput(seoInput{Clarity: "!!"}, testOrigin); err == nil || err.Field != "clarity" || !strings.Contains(err.Message, "Clarity") {
		t.Fatalf("clarity error: %v", err)
	}
}

func TestResolveSEOEnvironment(t *testing.T) {
	env := map[string]string{
		"GA4_MEASUREMENT_ID": "G-ENVVALUE1", "META_PIXEL_ID": "123456789012345", "META_CAPI_TOKEN": "EAAB" + strings.Repeat("z", 60),
		"GOOGLE_SITE_VERIFICATION": "envcode-one-123456,envcode-two-123456", "CLARITY_PROJECT_ID": "not valid!",
	}
	getenv := func(k string) string { return env[k] }
	eff, token, status, shown := resolveSEO(seoDoc{GA4: "G-SAVED1234"}, "", getenv)
	if eff.GA4 != "G-SAVED1234" || status["ga4"] != "active" {
		t.Errorf("saved value should win: %q %q", eff.GA4, status["ga4"])
	}
	if eff.MetaPixel != "123456789012345" || status["metaPixel"] != "env" || token == "" || status["serverEvents"] != "env" {
		t.Errorf("env pixel/token: %q %q %q", eff.MetaPixel, status["metaPixel"], status["serverEvents"])
	}
	if _, leaked := shown["metaCapiToken"]; leaked {
		t.Error("token exposed in env values")
	}
	if len(eff.GoogleVerification) != 2 || status["googleVerification"] != "env" {
		t.Errorf("google env: %v", eff.GoogleVerification)
	}
	if eff.Clarity != "" || status["clarity"] != "off" || status["tiktokPixel"] != "off" {
		t.Error("invalid env value used")
	}
	public, err := json.Marshal(publicSEO(eff, true))
	if err != nil || strings.Contains(string(public), strings.Repeat("z", 60)) {
		t.Fatal("public settings expose the Conversions API token")
	}
}

func TestPublicFilesAndEvents(t *testing.T) {
	pub := publicSEO(seoDoc{OpenAIChallenge: "token-123456", IndexNowKey: "0123456789abcdef", Files: []verificationFile{{"/BingSiteAuth.xml", "<x/>"}}}, false)
	paths := map[string]string{}
	for _, f := range pub.Files {
		paths[f.Path] = f.ContentType
	}
	if paths["/.well-known/openai-apps-challenge"] == "" || !strings.HasPrefix(paths["/indexnow.txt"], "text/plain") || paths["/0123456789abcdef.txt"] == "" || !strings.HasPrefix(paths["/BingSiteAuth.xml"], "application/xml") {
		t.Fatalf("public files: %v", paths)
	}
	if normalizePhone("055 72-17-77") != "37455721777" || normalizePhone("+374 55 721777") != "37455721777" || normalizePhone("0037455721777") != "37455721777" {
		t.Error("phone normalization")
	}
	body, err := metaEventPayload(serverEvent{Name: "Lead", EventID: "evt_12345678", URL: testOrigin + "/contact", IP: "203.0.113.1", Phone: "055721777", Fbp: "fb.1.1700000000000.123456", Fbc: "bad fbc"}, "secret-token", "TEST1")
	if err != nil {
		t.Fatal(err)
	}
	s := string(body)
	if !strings.Contains(s, `"event_id":"evt_12345678"`) || !strings.Contains(s, sha256Hex("37455721777")) || strings.Contains(s, "055721777") ||
		!strings.Contains(s, `"fbp"`) || strings.Contains(s, "bad fbc") || !strings.Contains(s, `"test_event_code":"TEST1"`) {
		t.Fatalf("payload: %s", s)
	}
}

type apiCall func(method, path, body string, cookie *http.Cookie, status int) *httptest.ResponseRecorder

// testSEOSettings runs inside the PostgreSQL integration suite.
func testSEOSettings(t *testing.T, call apiCall, specialist, editor, operator *http.Cookie) {
	t.Helper()
	call("GET", "/api/admin/seo/settings", "", editor, 403)
	call("GET", "/api/admin/seo/settings", "", operator, 403)
	view := call("GET", "/api/admin/seo/settings", "", specialist, 200).Body.String()
	if !strings.Contains(view, `"yandexMetrica":"109126244"`) || !strings.Contains(view, `"metaCapiTokenSet":false`) {
		t.Fatalf("migrated SEO settings: %s", view)
	}
	bad := call("PUT", "/api/admin/seo/settings", `{"ga4":"UA-1234-1"}`, specialist, 422).Body.String()
	if !strings.Contains(bad, `"field":"ga4"`) || !strings.Contains(bad, "Google Analytics 4") {
		t.Fatalf("field error: %s", bad)
	}
	call("PUT", "/api/admin/seo/settings", `{"files":[{"path":"/admin/x.html","content":"x"}]}`, specialist, 422)
	call("PUT", "/api/admin/seo/settings", `{"shareImage":"/api/public/media/999999"}`, specialist, 422)
	secret := "EAAB" + strings.Repeat("s", 60)
	saved := call("PUT", "/api/admin/seo/settings", `{"googleVerification":"<meta name=\"google-site-verification\" content=\"abcDEF123_-xyz789abc\" />",
		"ga4":"g-test1234","metaPixel":"123456789012345","metaCapiToken":"`+secret+`","yandexMetrica":"109126244",
		"files":[{"path":"/google1234567890abcdef.html","content":""}],"openaiChallenge":"challenge-token-1",
		"blockAITraining":true,"disallowPaths":"/private","sitemapExtraURLs":"/landing","openingHours":"Mo-Sa 09:00-21:00"}`, specialist, 200).Body.String()
	if strings.Contains(saved, secret) || !strings.Contains(saved, `"metaCapiTokenSet":true`) || !strings.Contains(saved, `"serverEvents":"active"`) {
		t.Fatalf("saved view: %s", saved)
	}
	public := call("GET", "/api/public/seo-settings", "", nil, 200).Body.String()
	for _, want := range []string{`"abcDEF123_-xyz789abc"`, `"G-TEST1234"`, `google-site-verification: google1234567890abcdef.html`, `/.well-known/openai-apps-challenge`, `"serverEvents":true`, `"https://911.test/landing"`} {
		if !strings.Contains(public, want) {
			t.Fatalf("public settings missing %s: %s", want, public)
		}
	}
	if strings.Contains(public, secret) {
		t.Fatal("public settings leak the Conversions API token")
	}
	// Saving without a token keeps it; the remove flag deletes it.
	call("PUT", "/api/admin/seo/settings", `{"metaPixel":"123456789012345"}`, specialist, 200)
	if v := call("GET", "/api/admin/seo/settings", "", specialist, 200).Body.String(); !strings.Contains(v, `"metaCapiTokenSet":true`) {
		t.Fatal("token was not kept")
	}
	if v := call("PUT", "/api/admin/seo/settings", `{"metaPixel":"123456789012345","removeMetaCapiToken":true}`, specialist, 200).Body.String(); !strings.Contains(v, `"metaCapiTokenSet":false`) {
		t.Fatal("token was not removed")
	}
	call("POST", "/api/admin/seo/indexnow", `{"urls":["/"]}`, specialist, 422)
	key := call("POST", "/api/admin/seo/indexnow/key", "", specialist, 200).Body.String()
	if !regexp.MustCompile(`"indexNowKey":"[0-9a-f]{32}"`).MatchString(key) {
		t.Fatalf("IndexNow key: %s", key)
	}
	call("POST", "/api/admin/seo/indexnow", `{"urls":["https://other.test/"]}`, specialist, 422)
	call("PUT", "/api/admin/seo/indexing", `{"siteIndexable":false}`, specialist, 200)
	if site := call("GET", "/api/public/site/en", "", nil, 200).Body.String(); !strings.Contains(site, `"siteIndexable":false`) {
		t.Fatal("hide-site switch not reflected in public settings")
	}
	call("PUT", "/api/admin/seo/indexing", `{"siteIndexable":true}`, specialist, 200)
	call("POST", "/api/public/events", `{"event":"Purchase","eventId":"abcdefgh12","url":"https://911.test/"}`, nil, 422)
	call("POST", "/api/public/events", `{"event":"Contact","eventId":"abcdefgh12","url":"https://evil.test/"}`, nil, 422)
	call("POST", "/api/public/events", `{"event":"Contact","eventId":"abcdefgh12","url":"https://911.test/contact"}`, nil, 204)
	call("PUT", "/api/admin/seo/settings", `{"yandexMetrica":"109126244"}`, specialist, 200)
}
