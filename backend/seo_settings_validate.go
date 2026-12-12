package main

import (
	"fmt"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// fieldError names the settings field that failed so the console can highlight it.
type fieldError struct {
	Field   string
	Message string
}

func (e *fieldError) Error() string { return e.Message }

func fieldErr(field, format string, args ...any) *fieldError {
	return &fieldError{Field: field, Message: fmt.Sprintf(format, args...)}
}

type metaTag struct {
	Name    string `json:"name"`
	Content string `json:"content"`
}

type verificationFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

var (
	attrPattern        = regexp.MustCompile(`([A-Za-z_:][A-Za-z0-9_:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))`)
	googleCode         = regexp.MustCompile(`^[A-Za-z0-9_-]{10,100}$`)
	bingCode           = regexp.MustCompile(`^[A-Fa-f0-9]{32}$`)
	yandexCode         = regexp.MustCompile(`^[A-Fa-f0-9]{16}$`)
	pinterestCode      = regexp.MustCompile(`^[A-Fa-f0-9]{32}$`)
	facebookCode       = regexp.MustCompile(`^[A-Za-z0-9]{20,64}$`)
	openAIToken        = regexp.MustCompile(`^[A-Za-z0-9_.:=+/-]{8,512}$`)
	metaName           = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9:._-]{0,63}$`)
	ga4Pattern         = regexp.MustCompile(`^G-[A-Z0-9]{4,16}$`)
	gtmPattern         = regexp.MustCompile(`^GTM-[A-Z0-9]{4,12}$`)
	metaPixelPattern   = regexp.MustCompile(`^[0-9]{10,20}$`)
	tiktokPattern      = regexp.MustCompile(`^[A-Z0-9]{15,25}$`)
	yandexPattern      = regexp.MustCompile(`^[0-9]{5,12}$`)
	clarityPattern     = regexp.MustCompile(`^[a-z0-9]{6,16}$`)
	capiTokenPattern   = regexp.MustCompile(`^[A-Za-z0-9_|-]{30,512}$`)
	testEventPattern   = regexp.MustCompile(`^TEST[A-Za-z0-9]{1,16}$`)
	indexNowKeyPattern = regexp.MustCompile(`^[A-Za-z0-9-]{8,128}$`)
	pathSegment        = regexp.MustCompile(`^[A-Za-z0-9._~-]+$`)
	robotsPathPattern  = regexp.MustCompile(`^/[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*\$?$`)
	robotsLine         = regexp.MustCompile(`(?i)^(user-agent|allow|disallow|crawl-delay|sitemap|clean-param|host|content-signal)\s*:\s*(.*)$`)
	twitterHandle      = regexp.MustCompile(`^@?[A-Za-z0-9_]{1,15}$`)
	openingHoursLine   = regexp.MustCompile(`^(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)* (?:[01][0-9]|2[0-3]):[0-5][0-9]-(?:[01][0-9]|2[0-3]|24):[0-5][0-9]$`)
	googleFileName     = regexp.MustCompile(`^/(google[A-Za-z0-9_-]{6,80})\.html$`)
)

// reservedMetaNames are emitted by the site itself and must not be overridden.
var reservedMetaNames = map[string]bool{
	"robots": true, "googlebot": true, "viewport": true, "description": true, "keywords": true,
	"charset": true, "generator": true, "referrer": true, "theme-color": true, "color-scheme": true,
}

func cleanText(s string) bool {
	return utf8.ValidString(s) && strings.IndexFunc(s, func(r rune) bool { return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t' }) == -1
}

// parseMetaTag reads a pasted <meta ...> element and returns its name (or property) and content.
func parseMetaTag(input string) (name, content string, ok bool) {
	s := strings.TrimSpace(input)
	if !strings.HasPrefix(strings.ToLower(s), "<meta") {
		return "", "", false
	}
	end := strings.Index(s, ">")
	if end < 0 || strings.TrimSpace(s[end+1:]) != "" {
		return "", "", false
	}
	found := false
	for _, m := range attrPattern.FindAllStringSubmatch(s[5:end], -1) {
		value := m[2] + m[3] + m[4]
		switch strings.ToLower(m[1]) {
		case "name", "property":
			name = value
		case "content":
			content, found = value, true
		}
	}
	return strings.TrimSpace(name), strings.TrimSpace(content), found
}

// verificationCode accepts a bare code or a pasted meta tag. When a tag names a
// different service the error tells the user which field it belongs to.
func verificationCode(field, label, input string, names []string, pattern interface{ MatchString(string) bool }) (string, *fieldError) {
	value := strings.TrimSpace(input)
	if value == "" {
		return "", nil
	}
	if strings.HasPrefix(value, "<") {
		name, content, ok := parseMetaTag(value)
		if !ok {
			return "", fieldErr(field, "%s: paste a complete <meta ... content=\"...\"> tag or only the code", label)
		}
		if name != "" {
			matched := false
			for _, expected := range names {
				matched = matched || strings.EqualFold(name, expected)
			}
			if !matched {
				return "", fieldErr(field, "%s: this tag is for %q, not %s. Paste it in the matching field", label, name, label)
			}
		}
		value = content
	}
	if !pattern.MatchString(value) {
		return "", fieldErr(field, "%s: %q is not a valid verification code", label, truncate(value, 60))
	}
	return value, nil
}

func truncate(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n]) + "…"
}

func lines(text string) []string {
	var out []string
	for _, line := range strings.FieldsFunc(text, func(r rune) bool { return r == '\n' || r == '\r' }) {
		if line = strings.TrimSpace(line); line != "" {
			out = append(out, line)
		}
	}
	return out
}

func googleCodes(text string) ([]string, *fieldError) {
	var codes []string
	seen := map[string]bool{}
	var parts []string
	for _, line := range lines(text) {
		if strings.HasPrefix(line, "<") {
			parts = append(parts, strings.TrimRight(line, ", ;"))
			continue
		}
		parts = append(parts, strings.FieldsFunc(line, func(r rune) bool { return r == ',' || r == ' ' })...)
	}
	for i, part := range parts {
		code, err := verificationCode("googleVerification", fmt.Sprintf("Google code %d", i+1), part, []string{"google-site-verification"}, googleCode)
		if err != nil {
			return nil, err
		}
		if !seen[code] {
			seen[code] = true
			codes = append(codes, code)
		}
	}
	if len(codes) > 10 {
		return nil, fieldErr("googleVerification", "Enter up to 10 Google verification codes")
	}
	return codes, nil
}

// parseOtherMeta accepts one tag per line as either <meta name="x" content="y"> or "x = y".
func parseOtherMeta(text string) ([]metaTag, *fieldError) {
	var tags []metaTag
	for i, line := range lines(text) {
		var name, content string
		if strings.HasPrefix(line, "<") {
			var ok bool
			name, content, ok = parseMetaTag(line)
			if !ok || name == "" {
				return nil, fieldErr("otherMeta", "Other meta tags, line %d: use <meta name=\"…\" content=\"…\"> or name = content", i+1)
			}
		} else {
			left, right, ok := strings.Cut(line, "=")
			if !ok {
				return nil, fieldErr("otherMeta", "Other meta tags, line %d: use name = content", i+1)
			}
			name, content = strings.TrimSpace(left), strings.TrimSpace(right)
		}
		if !metaName.MatchString(name) {
			return nil, fieldErr("otherMeta", "Other meta tags, line %d: %q is not a valid meta name", i+1, truncate(name, 40))
		}
		if reservedMetaNames[strings.ToLower(name)] || strings.HasPrefix(strings.ToLower(name), "og:") || strings.HasPrefix(strings.ToLower(name), "twitter:") {
			return nil, fieldErr("otherMeta", "Other meta tags, line %d: %q is managed by the page SEO settings", i+1, name)
		}
		if content == "" || !validText(content, 512) || !cleanText(content) || strings.ContainsAny(content, "<>") {
			return nil, fieldErr("otherMeta", "Other meta tags, line %d: content is required, up to 512 characters, without < or >", i+1)
		}
		tags = append(tags, metaTag{Name: name, Content: content})
	}
	if len(tags) > 20 {
		return nil, fieldErr("otherMeta", "Enter up to 20 other meta tags")
	}
	return tags, nil
}

// reservedFirstSegments are application routes that verification files must never shadow.
var reservedFirstSegments = map[string]bool{
	"admin": true, "api": true, "_next": true, "sitemaps": true, "hy": true, "ru": true, "en": true,
	"services": true, "pricing": true, "about": true, "contact": true, "terms": true, "privacy": true,
	"guides": true, "blog": true, "news": true,
	"robots.txt": true, "sitemap.xml": true, "logo.jpg": true, "icon.jpg": true, "favicon.ico": true,
	"vardan-contact.vcf": true, "indexnow.txt": true,
}

func validVerificationPath(path string) error {
	if len(path) < 2 || len(path) > 200 || path[0] != '/' {
		return fmt.Errorf("must start with / and be up to 200 characters")
	}
	if strings.Contains(path, "..") || strings.Contains(path, "//") || strings.HasSuffix(path, "/") {
		return fmt.Errorf("must not contain \"..\", \"//\" or end with /")
	}
	segments := strings.Split(path[1:], "/")
	if len(segments) > 4 {
		return fmt.Errorf("may be at most four segments deep")
	}
	for _, part := range segments {
		if !pathSegment.MatchString(part) {
			return fmt.Errorf("may contain only letters, digits, dot, dash, underscore and ~")
		}
	}
	first := strings.ToLower(segments[0])
	if reservedFirstSegments[first] {
		return fmt.Errorf("is reserved by the website")
	}
	if strings.EqualFold(path, "/.well-known/openai-apps-challenge") {
		return fmt.Errorf("is managed by the ChatGPT / OpenAI field above")
	}
	if first == ".well-known" && len(segments) == 1 {
		return fmt.Errorf("needs a file name after /.well-known/")
	}
	return nil
}

func normalizeFiles(files []verificationFile) ([]verificationFile, *fieldError) {
	if len(files) > 20 {
		return nil, fieldErr("files", "Add up to 20 verification files")
	}
	out := make([]verificationFile, 0, len(files))
	seen := map[string]bool{}
	total := 0
	for i, file := range files {
		path := strings.TrimSpace(file.Path)
		content := strings.TrimSpace(file.Content)
		if path == "" && content == "" {
			continue
		}
		if path != "" && path[0] != '/' {
			path = "/" + path
		}
		if err := validVerificationPath(path); err != nil {
			return nil, fieldErr("files", "Verification file %d: path %q %s", i+1, truncate(path, 60), err)
		}
		if seen[strings.ToLower(path)] {
			return nil, fieldErr("files", "Verification file %d: %s is listed twice", i+1, path)
		}
		seen[strings.ToLower(path)] = true
		if m := googleFileName.FindStringSubmatch(path); m != nil && content == "" {
			content = "google-site-verification: " + m[1] + ".html"
		}
		if content == "" {
			return nil, fieldErr("files", "Verification file %d: enter the file content for %s", i+1, path)
		}
		if !validText(content, 32768) || !cleanText(content) {
			return nil, fieldErr("files", "Verification file %d: content must be plain text up to 32,768 characters", i+1)
		}
		total += len(content)
		out = append(out, verificationFile{Path: path, Content: content})
	}
	if total > 131072 {
		return nil, fieldErr("files", "Verification files may hold up to 128 KB in total")
	}
	return out, nil
}

func fileContentType(path string) string {
	lower := strings.ToLower(path)
	switch {
	case strings.HasSuffix(lower, ".html"), strings.HasSuffix(lower, ".htm"):
		return "text/html; charset=utf-8"
	case strings.HasSuffix(lower, ".xml"):
		return "application/xml; charset=utf-8"
	case strings.HasSuffix(lower, ".json"), strings.HasSuffix(lower, "/apple-app-site-association"), strings.HasSuffix(lower, "/assetlinks.json"):
		return "application/json"
	default:
		return "text/plain; charset=utf-8"
	}
}

type trackerSpec struct {
	field, label, example string
	pattern               *regexp.Regexp
	upper                 bool
}

var trackerSpecs = []trackerSpec{
	{"ga4", "Google Analytics 4 measurement ID", "G-ABC123XYZ9", ga4Pattern, true},
	{"gtm", "Google Tag Manager container ID", "GTM-ABC1234", gtmPattern, true},
	{"metaPixel", "Meta Pixel ID", "123456789012345", metaPixelPattern, false},
	{"tiktokPixel", "TikTok Pixel ID", "CABCDEFGHIJ1234567890", tiktokPattern, true},
	{"yandexMetrica", "Yandex Metrica counter ID", "12345678", yandexPattern, false},
	{"clarity", "Microsoft Clarity project ID", "abcd1234ef", clarityPattern, false},
	{"metaTestEventCode", "Meta test event code", "TEST12345", testEventPattern, true},
}

func trackerSpecFor(field string) trackerSpec {
	for _, spec := range trackerSpecs {
		if spec.field == field {
			return spec
		}
	}
	panic("unknown tracker " + field)
}

func normalizeTracker(field, input string) (string, *fieldError) {
	spec := trackerSpecFor(field)
	value := strings.TrimSpace(input)
	if value == "" {
		return "", nil
	}
	if spec.upper {
		value = strings.ToUpper(value)
	}
	if field == "clarity" {
		value = strings.ToLower(value)
	}
	if !spec.pattern.MatchString(value) {
		return "", fieldErr(field, "%s: %q has the wrong format (example: %s)", spec.label, truncate(value, 40), spec.example)
	}
	return value, nil
}

func normalizeCapiToken(input string) (string, *fieldError) {
	value := strings.TrimSpace(input)
	if value != "" && !capiTokenPattern.MatchString(value) {
		return "", fieldErr("metaCapiToken", "Meta Conversions API token: paste the access token from Events Manager (letters and digits, 30–512 characters)")
	}
	return value, nil
}

func socialProfiles(text string) ([]string, *fieldError) {
	var out []string
	seen := map[string]bool{}
	for i, line := range lines(text) {
		u, ok := httpsURL(line)
		if !ok || u.Fragment != "" || !validText(line, 500) {
			return nil, fieldErr("socialProfiles", "Social profile %d: %q must be a full https:// URL", i+1, truncate(line, 60))
		}
		if !seen[u.String()] {
			seen[u.String()] = true
			out = append(out, u.String())
		}
	}
	if len(out) > 15 {
		return nil, fieldErr("socialProfiles", "Enter up to 15 social profile URLs")
	}
	return out, nil
}

func openingHours(text string) ([]string, *fieldError) {
	var out []string
	for i, line := range lines(text) {
		line = strings.Join(strings.Fields(line), " ")
		if !openingHoursLine.MatchString(line) {
			return nil, fieldErr("openingHours", "Opening hours, line %d: use the format Mo-Sa 09:00-21:00", i+1)
		}
		out = append(out, line)
	}
	if len(out) > 14 {
		return nil, fieldErr("openingHours", "Enter up to 14 opening-hours lines")
	}
	return out, nil
}

func coordinate(field, label, input string, limit float64) (string, *fieldError) {
	value := strings.TrimSpace(input)
	if value == "" {
		return "", nil
	}
	n, err := strconv.ParseFloat(value, 64)
	if err != nil || n < -limit || n > limit || len(value) > 20 {
		return "", fieldErr(field, "%s must be a decimal number between -%g and %g", label, limit, limit)
	}
	return strconv.FormatFloat(n, 'f', -1, 64), nil
}

func robotsPaths(field, label, text string, max int) ([]string, *fieldError) {
	var out []string
	for i, line := range lines(text) {
		if !robotsPathPattern.MatchString(line) || len(line) > 300 {
			return nil, fieldErr(field, "%s, line %d: %q must be a path starting with / (* and a trailing $ are allowed)", label, i+1, truncate(line, 60))
		}
		out = append(out, line)
	}
	if len(out) > max {
		return nil, fieldErr(field, "%s: enter up to %d paths", label, max)
	}
	return out, nil
}

func customRobots(text string) (string, *fieldError) {
	if !validText(text, 8000) || !cleanText(text) {
		return "", fieldErr("customRobots", "Custom robots.txt rules must be plain text up to 8,000 characters")
	}
	var out []string
	agent := false
	for i, raw := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			out = append(out, line)
			continue
		}
		m := robotsLine.FindStringSubmatch(line)
		if m == nil {
			return "", fieldErr("customRobots", "Custom robots.txt rules, line %d: use Directive: value (User-agent, Allow, Disallow, Crawl-delay, Sitemap)", i+1)
		}
		directive, value := strings.ToLower(m[1]), strings.TrimSpace(m[2])
		switch directive {
		case "user-agent":
			if value == "" {
				return "", fieldErr("customRobots", "Custom robots.txt rules, line %d: User-agent needs a value", i+1)
			}
			agent = true
		case "allow", "disallow":
			if !agent {
				return "", fieldErr("customRobots", "Custom robots.txt rules, line %d: add a User-agent line before %s", i+1, m[1])
			}
			if value != "" && !robotsPathPattern.MatchString(value) {
				return "", fieldErr("customRobots", "Custom robots.txt rules, line %d: %q must be a path starting with /", i+1, truncate(value, 40))
			}
		case "crawl-delay":
			if n, err := strconv.ParseFloat(value, 64); err != nil || n < 0 || n > 60 {
				return "", fieldErr("customRobots", "Custom robots.txt rules, line %d: Crawl-delay must be 0–60 seconds", i+1)
			}
		case "sitemap":
			if _, ok := httpsURL(value); !ok {
				return "", fieldErr("customRobots", "Custom robots.txt rules, line %d: Sitemap must be a full https:// URL", i+1)
			}
		}
		out = append(out, line)
	}
	return strings.TrimSpace(strings.Join(out, "\n")), nil
}

// sitemapURL turns a path or same-site URL into an absolute URL on the public origin.
func sitemapURL(input, origin string) (string, error) {
	value := strings.TrimSpace(input)
	base, err := url.Parse(origin)
	if err != nil {
		return "", err
	}
	if strings.HasPrefix(value, "/") && !strings.HasPrefix(value, "//") {
		value = strings.TrimSuffix(origin, "/") + value
	}
	u, err := url.Parse(value)
	if err != nil || u.Scheme != base.Scheme || !strings.EqualFold(u.Host, base.Host) || u.User != nil || u.Fragment != "" ||
		strings.ContainsAny(value, " \\\r\n\t<>\"") || len(value) > 2000 {
		return "", fmt.Errorf("must be a page on %s", base.Host)
	}
	u.Host = strings.ToLower(u.Host)
	if u.Path == "" {
		u.Path = "/"
	}
	first := strings.ToLower(strings.SplitN(strings.TrimPrefix(u.Path, "/"), "/", 2)[0])
	if first == "admin" || first == "api" || first == "_next" {
		return "", fmt.Errorf("points at a private route")
	}
	return u.String(), nil
}

func sitemapURLs(text, origin string) ([]string, *fieldError) {
	var out []string
	seen := map[string]bool{}
	for i, line := range lines(text) {
		u, err := sitemapURL(line, origin)
		if err != nil {
			return nil, fieldErr("sitemapExtraURLs", "Extra sitemap URL %d: %q %s", i+1, truncate(line, 60), err)
		}
		if !seen[u] {
			seen[u] = true
			out = append(out, u)
		}
	}
	if len(out) > 500 {
		return nil, fieldErr("sitemapExtraURLs", "Enter up to 500 extra sitemap URLs")
	}
	return out, nil
}

func sitemapExcludes(text string) ([]string, *fieldError) {
	var out []string
	for i, line := range lines(text) {
		path := strings.TrimSuffix(line, "*")
		if path == "" || path[0] != '/' || strings.ContainsAny(path, "*?#\\ ") || len(line) > 300 || !cleanText(line) {
			return nil, fieldErr("sitemapExcludePaths", "Excluded sitemap path %d: %q must be a path such as /pricing or /en/services/*", i+1, truncate(line, 60))
		}
		out = append(out, line)
	}
	if len(out) > 200 {
		return nil, fieldErr("sitemapExcludePaths", "Enter up to 200 excluded paths")
	}
	return out, nil
}

func shareImage(input string) (string, *fieldError) {
	value := strings.TrimSpace(input)
	if value == "" {
		return "", nil
	}
	if !validText(value, 2000) {
		return "", fieldErr("shareImage", "Default share image URL is too long")
	}
	if strings.HasPrefix(value, "/") && allowedImage(value) {
		return value, nil
	}
	if u, ok := httpsURL(value); ok && u.Fragment == "" {
		return value, nil
	}
	return "", fieldErr("shareImage", "Default share image must be an image-library image, a site path such as /logo.jpg, or a full https:// URL")
}
