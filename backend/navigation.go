package main

import (
	"net/http"
	"regexp"
	"strings"
)

// The header and footer menus. SEO specialists edit them in the SEO workspace, as on Hamematir.
type navLink struct {
	Label string `json:"label"`
	Href  string `json:"href"`
}

type navigation struct {
	Home          string    `json:"home"`
	Menu          []navLink `json:"menu"`
	Request       navLink   `json:"request"`
	ServiceLabels []struct {
		Slug  string `json:"slug"`
		Label string `json:"label"`
	} `json:"serviceLabels"`
	Footer struct {
		ServicesTitle string    `json:"servicesTitle"`
		CompanyTitle  string    `json:"companyTitle"`
		ContactTitle  string    `json:"contactTitle"`
		Links         []navLink `json:"links"`
	} `json:"footer"`
}

var internalHref = regexp.MustCompile(`^/[a-z0-9/_-]*(#[a-z0-9_-]+)?$`)

func validLabel(s string) bool {
	return strings.TrimSpace(s) != "" && validText(s, 80)
}

// validHref accepts a path on this site, the services list ("services", header only) or an https address.
func validHref(href string, services bool) bool {
	if services && href == "services" {
		return true
	}
	if internalHref.MatchString(href) && !strings.Contains(href, "//") {
		return true
	}
	_, ok := httpsURL(href)
	return ok && len(href) <= 500
}

func validNavigation(n navigation) bool {
	if !validLabel(n.Home) || !validLabel(n.Request.Label) || !validHref(n.Request.Href, false) ||
		len(n.Menu) == 0 || len(n.Menu) > 8 || len(n.Footer.Links) > 12 || len(n.ServiceLabels) > 30 ||
		!validLabel(n.Footer.ServicesTitle) || !validLabel(n.Footer.CompanyTitle) || !validLabel(n.Footer.ContactTitle) {
		return false
	}
	for _, l := range n.Menu {
		if !validLabel(l.Label) || !validHref(l.Href, true) {
			return false
		}
	}
	for _, l := range n.Footer.Links {
		if !validLabel(l.Label) || !validHref(l.Href, false) {
			return false
		}
	}
	seen := map[string]bool{}
	for _, s := range n.ServiceLabels {
		if !productSlug.MatchString(s.Slug) || len(s.Slug) > 100 || seen[s.Slug] || !validLabel(s.Label) {
			return false
		}
		seen[s.Slug] = true
	}
	return true
}

func (a *app) updateNavigation(w http.ResponseWriter, r *http.Request, u staff) {
	locale := r.PathValue("locale")
	if !validLocale(locale) {
		problem(w, 404, "Language not found")
		return
	}
	var in navigation
	if !decode(w, r, &in, 32*1024) {
		return
	}
	if !validNavigation(in) {
		problem(w, 422, "Every menu item needs a name of up to 80 characters and a link: a page of this site such as /about, an https address, or services for the services list. The header holds up to 8 items and the footer up to 12")
		return
	}
	// Empty lists are stored as lists, which the site expects.
	if in.Footer.Links == nil {
		in.Footer.Links = []navLink{}
	}
	if in.ServiceLabels == nil {
		in.ServiceLabels = in.ServiceLabels[:0:0]
	}
	writeCMS(w, r, a, u, "navigation_updated", locale+"/navigation",
		"INSERT INTO content(locale,section,data) VALUES ($1,$2,$3) ON CONFLICT (locale,section) DO UPDATE SET data=EXCLUDED.data, updated_at=now()",
		locale, "navigation", in)
}
