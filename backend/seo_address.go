package main

import (
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var errAddressTaken = errors.New("Another page already uses this address")

// servicePaths lists a service page's address in each language: Armenian at the top level, Russian and English under /ru and /en.
func servicePaths(slug string) []string {
	return []string{"/" + slug, "/ru/" + slug, "/en/" + slug}
}

// changeServiceAddress moves a service page to a new address, as Hamematir's SEO workspace does. Its SEO settings and
// linked posts follow it, the old addresses redirect permanently to the new ones, and redirects that pointed at the old
// addresses now point straight at the new ones so no chain is left.
func (a *app) changeServiceAddress(w http.ResponseWriter, r *http.Request, u staff) {
	old := r.PathValue("slug")
	var in struct {
		Slug string `json:"slug"`
	}
	if !decode(w, r, &in, 4*1024) {
		return
	}
	slug := strings.TrimSpace(in.Slug)
	switch {
	case len(slug) > 100 || !productSlug.MatchString(slug):
		problem(w, 422, "Use up to 100 lowercase Latin letters, numbers and hyphens")
		return
	case reservedFirstSegments[slug]:
		problem(w, 422, "This address is used by another page of the website")
		return
	case slug == old:
		problem(w, 422, "The page already uses this address")
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		// The same lock as the redirect editor, so rules written at the same time cannot form a loop.
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(9110004)"); err != nil {
			return err
		}
		var id int64
		if err := tx.QueryRow(ctx, "SELECT id FROM products WHERE slug=$1 FOR UPDATE", old).Scan(&id); err != nil {
			return err
		}
		var taken bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS (SELECT FROM products WHERE slug=$1)", slug).Scan(&taken); err != nil {
			return err
		}
		if taken {
			return errAddressTaken
		}
		statements := []struct {
			sql  string
			args []any
		}{
			{"UPDATE products SET slug=$2, updated_at=now() WHERE id=$1", []any{id, slug}},
			{"UPDATE page_seo SET page_key=$2 WHERE page_key=$1", []any{"services." + old, "services." + slug}},
			{"UPDATE posts SET product_slugs=array_replace(product_slugs,$1,$2) WHERE $1=ANY(product_slugs)", []any{old, slug}},
			// The page now lives at the new addresses, so a redirect away from them would hide it.
			{"DELETE FROM seo_redirects WHERE from_path=ANY($1)", []any{servicePaths(slug)}},
		}
		for _, s := range statements {
			if _, err := tx.Exec(ctx, s.sql, s.args...); err != nil {
				return err
			}
		}
		oldPaths, newPaths := servicePaths(old), servicePaths(slug)
		for i := range oldPaths {
			if _, err := tx.Exec(ctx, "UPDATE seo_redirects SET to_path=$2, updated_at=now() WHERE to_path=$1", oldPaths[i], newPaths[i]); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `INSERT INTO seo_redirects(from_path,to_path,status_code,enabled) VALUES ($1,$2,301,true)
              ON CONFLICT (from_path) DO UPDATE SET to_path=EXCLUDED.to_path, status_code=301, enabled=true, updated_at=now()`,
				oldPaths[i], newPaths[i]); err != nil {
				return err
			}
		}
		return audit(ctx, tx, u.ID, "service_address_changed", old+" -> "+slug)
	})
	var dbErr *pgconn.PgError
	switch {
	case isMissing(err):
		problem(w, 404, "Service page not found")
	case errors.Is(err, errAddressTaken), errors.As(err, &dbErr) && dbErr.Code == "23505":
		problem(w, 409, errAddressTaken.Error())
	case err != nil:
		failure(w, r, err)
	default:
		writeJSON(w, 200, map[string]string{"slug": slug})
	}
}
