package main

import (
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var redirectSegment = regexp.MustCompile(`^[A-Za-z0-9._~-]+$`)
var errSEORedirectConflict = errors.New("This rule would create a redirect chain or loop")

func validRedirectPath(path string) bool {
	if path == "/" {
		return true
	}
	if len(path) < 2 || len(path) > 512 || path[0] != '/' {
		return false
	}
	segments := strings.Split(path[1:], "/")
	switch strings.ToLower(segments[0]) {
	case "admin", "api", "_next", "hy", "sitemaps", "sitemap.xml", "robots.txt", "logo.jpg", "icon.jpg", "vardan-contact.vcf":
		return false
	}
	for _, part := range segments {
		if !redirectSegment.MatchString(part) || part == "." || part == ".." {
			return false
		}
	}
	return true
}

type seoRedirectInput struct {
	FromPath   string `json:"fromPath"`
	ToPath     string `json:"toPath"`
	StatusCode int    `json:"statusCode"`
	Enabled    bool   `json:"enabled"`
}

type seoRedirect struct {
	seoRedirectInput
	ID        int64     `json:"id"`
	Hits      int64     `json:"hits"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func validRedirectStatus(code int) bool {
	return code == 301 || code == 302 || code == 307 || code == 308
}

func (a *app) listSEORedirects(w http.ResponseWriter, r *http.Request, _ staff) {
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'fromPath',from_path,
      'toPath',to_path,'statusCode',status_code,'enabled',enabled,'hits',hits,'updatedAt',updated_at)
      ORDER BY from_path),'[]') FROM seo_redirects`)
}

func (a *app) createSEORedirect(w http.ResponseWriter, r *http.Request, u staff) {
	a.saveSEORedirect(w, r, u, 0)
}

func (a *app) updateSEORedirect(w http.ResponseWriter, r *http.Request, u staff) {
	id, ok := parseID(w, r)
	if ok {
		a.saveSEORedirect(w, r, u, id)
	}
}

func (a *app) saveSEORedirect(w http.ResponseWriter, r *http.Request, u staff, id int64) {
	var in seoRedirectInput
	if !decode(w, r, &in, 4096) {
		return
	}
	in.FromPath = strings.TrimSpace(in.FromPath)
	in.ToPath = strings.TrimSpace(in.ToPath)
	if !validRedirectPath(in.FromPath) || !validRedirectPath(in.ToPath) ||
		in.FromPath == in.ToPath || !validRedirectStatus(in.StatusCode) {
		problem(w, 422, "Use two different public paths and an allowed redirect status")
		return
	}
	result := seoRedirect{seoRedirectInput: in}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		// Serialize writers so concurrent rules cannot add opposite sides of a loop.
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(9110004)"); err != nil {
			return err
		}
		if in.Enabled {
			var conflict bool
			err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT FROM seo_redirects WHERE
              id<>$1 AND enabled AND (from_path=$2 OR to_path=$3))`,
				id, in.ToPath, in.FromPath).Scan(&conflict)
			if err != nil {
				return err
			}
			if conflict {
				return errSEORedirectConflict
			}
		}
		if id == 0 {
			err := tx.QueryRow(ctx, `INSERT INTO seo_redirects(from_path,to_path,status_code,enabled)
              VALUES ($1,$2,$3,$4) RETURNING id,hits,updated_at`, in.FromPath, in.ToPath, in.StatusCode, in.Enabled).
				Scan(&result.ID, &result.Hits, &result.UpdatedAt)
			if err != nil {
				return err
			}
			return audit(ctx, tx, u.ID, "seo_redirect_created", in.FromPath)
		}
		err := tx.QueryRow(ctx, `UPDATE seo_redirects SET from_path=$2,to_path=$3,status_code=$4,enabled=$5,updated_at=now()
          WHERE id=$1 RETURNING id,hits,updated_at`, id, in.FromPath, in.ToPath, in.StatusCode, in.Enabled).
			Scan(&result.ID, &result.Hits, &result.UpdatedAt)
		if err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "seo_redirect_updated", in.FromPath)
	})
	var duplicate *pgconn.PgError
	switch {
	case isMissing(err):
		problem(w, 404, "Redirect not found")
	case errors.Is(err, errSEORedirectConflict):
		problem(w, 409, err.Error())
	case errors.As(err, &duplicate) && duplicate.Code == "23505":
		problem(w, 409, "A redirect already exists for this source path")
	case err != nil:
		failure(w, r, err)
	case id == 0:
		writeJSON(w, 201, result)
	default:
		writeJSON(w, 200, result)
	}
}

func (a *app) deleteSEORedirect(w http.ResponseWriter, r *http.Request, u staff) {
	id, ok := parseID(w, r)
	if ok {
		writeCMS(w, r, a, u, "seo_redirect_deleted", strconv.FormatInt(id, 10),
			"DELETE FROM seo_redirects WHERE id=$1", id)
	}
}

func (a *app) lookupSEORedirect(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Query().Get("path")
	if !validRedirectPath(path) {
		problem(w, 404, "Redirect not found")
		return
	}
	var result struct {
		ToPath     string `json:"toPath"`
		StatusCode int    `json:"statusCode"`
	}
	err := a.db.QueryRow(r.Context(), `UPDATE seo_redirects SET hits=hits+1 WHERE enabled AND from_path=$1
      RETURNING to_path,status_code`, path).Scan(&result.ToPath, &result.StatusCode)
	if isMissing(err) {
		problem(w, 404, "Redirect not found")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, result)
}

// Publish source paths so crawlers are only pointed at current URLs.
func (a *app) listPublicSEORedirects(w http.ResponseWriter, r *http.Request) {
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(from_path ORDER BY from_path),'[]')
      FROM seo_redirects WHERE enabled`)
}
