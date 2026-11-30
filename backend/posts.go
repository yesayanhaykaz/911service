package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Guides, blog articles and news stories. Each kind has its own listing and detail URL segment.
var postSegments = map[string]string{"guide": "guides", "blog": "blog", "news": "news"}

type postSource struct {
	Title string `json:"title"`
	URL   string `json:"url"`
}

type postTranslation struct {
	Title          string   `json:"title"`
	Excerpt        string   `json:"excerpt"`
	Body           string   `json:"body"`
	SEOTitle       string   `json:"seoTitle"`
	SEODescription string   `json:"seoDescription"`
	CoverAlt       string   `json:"coverAlt"`
	Tags           []string `json:"tags"`
}

type postInput struct {
	Kind         string                     `json:"kind"`
	Slug         string                     `json:"slug"`
	Status       string                     `json:"status"`
	PublishedAt  *time.Time                 `json:"publishedAt"`
	CategoryID   *int64                     `json:"categoryId"`
	Author       string                     `json:"author"`
	CoverImage   string                     `json:"coverImage"`
	Featured     bool                       `json:"featured"`
	Noindex      bool                       `json:"noindex"`
	Sources      []postSource               `json:"sources"`
	RelatedIDs   []int64                    `json:"relatedIds"`
	ProductSlugs []string                   `json:"productSlugs"`
	Translations map[string]postTranslation `json:"translations"`
}

type postCategory struct {
	ID        int64             `json:"id"`
	Slug      string            `json:"slug"`
	Names     map[string]string `json:"names"`
	SortOrder int               `json:"sortOrder"`
	UpdatedAt time.Time         `json:"updatedAt"`
}

type postOutputTranslation struct {
	postTranslation
	ReadingMinutes int `json:"readingMinutes"`
}

type post struct {
	ID           int64                            `json:"id"`
	Kind         string                           `json:"kind"`
	Slug         string                           `json:"slug"`
	Status       string                           `json:"status"`
	PublishedAt  *time.Time                       `json:"publishedAt"`
	CategoryID   *int64                           `json:"categoryId"`
	Category     *postCategory                    `json:"category"`
	Author       string                           `json:"author"`
	CoverImage   string                           `json:"coverImage"`
	Featured     bool                             `json:"featured"`
	Noindex      bool                             `json:"noindex"`
	Sources      []postSource                     `json:"sources"`
	RelatedIDs   []int64                          `json:"relatedIds"`
	ProductSlugs []string                         `json:"productSlugs"`
	Translations map[string]postOutputTranslation `json:"translations"`
	CreatedAt    time.Time                        `json:"createdAt"`
	UpdatedAt    time.Time                        `json:"updatedAt"`
}

const postColumns = `p.id, p.kind, p.slug, p.status, p.published_at, p.category_id, p.author, p.cover_image, p.featured, p.noindex,
	p.sources, p.related_ids, p.product_slugs, p.translations, p.created_at, p.updated_at,
	c.id, c.slug, c.names, c.sort_order, c.updated_at`
const postFrom = ` FROM posts p LEFT JOIN post_categories c ON c.id = p.category_id`
const publicPost = ` p.status = 'published' AND p.published_at <= now()`

func scanPost(row pgx.Row, withBody bool) (post, error) {
	var p post
	var translations map[string]postTranslation
	var catID *int64
	var catSlug *string
	var catNames map[string]string
	var catOrder *int
	var catUpdated *time.Time
	err := row.Scan(&p.ID, &p.Kind, &p.Slug, &p.Status, &p.PublishedAt, &p.CategoryID, &p.Author, &p.CoverImage, &p.Featured, &p.Noindex,
		&p.Sources, &p.RelatedIDs, &p.ProductSlugs, &translations, &p.CreatedAt, &p.UpdatedAt,
		&catID, &catSlug, &catNames, &catOrder, &catUpdated)
	if err != nil {
		return p, err
	}
	if catID != nil {
		p.Category = &postCategory{ID: *catID, Slug: *catSlug, Names: catNames, SortOrder: *catOrder, UpdatedAt: *catUpdated}
	}
	p.Translations = make(map[string]postOutputTranslation, len(translations))
	for locale, detail := range translations {
		out := postOutputTranslation{postTranslation: detail, ReadingMinutes: readingMinutes(detail.Body)}
		if out.Tags == nil {
			out.Tags = []string{}
		}
		if !withBody {
			out.Body = ""
		}
		p.Translations[locale] = out
	}
	if p.Sources == nil {
		p.Sources = []postSource{}
	}
	if p.RelatedIDs == nil {
		p.RelatedIDs = []int64{}
	}
	if p.ProductSlugs == nil {
		p.ProductSlugs = []string{}
	}
	return p, nil
}

// About 200 words a minute, rounded up, at least one minute for any text.
func readingMinutes(body string) int {
	words := len(strings.FieldsFunc(body, func(r rune) bool { return unicode.IsSpace(r) }))
	if words == 0 {
		return 0
	}
	return (words + 199) / 200
}

func queryPosts(ctx context.Context, q interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, withBody bool, where string, args ...any) ([]post, error) {
	rows, err := q.Query(ctx, "SELECT "+postColumns+postFrom+where, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []post{}
	for rows.Next() {
		item, err := scanPost(rows, withBody)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *app) publicPosts(w http.ResponseWriter, r *http.Request) {
	items, err := queryPosts(r.Context(), a.db, false, " WHERE"+publicPost+" ORDER BY p.published_at DESC, p.id DESC")
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func (a *app) publicPost(w http.ResponseWriter, r *http.Request) {
	kind, slug := r.PathValue("kind"), r.PathValue("slug")
	if _, ok := postSegments[kind]; !ok || !postSlug(slug, 120) {
		problem(w, 404, "Post not found")
		return
	}
	items, err := queryPosts(r.Context(), a.db, true, " WHERE p.kind=$1 AND p.slug=$2 AND"+publicPost, kind, slug)
	if err != nil {
		failure(w, r, err)
		return
	}
	if len(items) == 0 {
		problem(w, 404, "Post not found")
		return
	}
	writeJSON(w, 200, items[0])
}

func (a *app) listPosts(w http.ResponseWriter, r *http.Request, _ staff) {
	items, err := queryPosts(r.Context(), a.db, true, " ORDER BY coalesce(p.published_at, p.updated_at) DESC, p.id DESC")
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, items)
}

func postSlug(value string, max int) bool {
	return len(value) <= max && productSlug.MatchString(value)
}

func validSourceURL(value string) bool {
	u, err := url.Parse(value)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" && u.User == nil && !strings.ContainsAny(value, " \\\r\n\t")
}

func cleanList(values []string, max, length int, what string) ([]string, error) {
	out := []string{}
	seen := map[string]bool{}
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" || seen[strings.ToLower(value)] {
			continue
		}
		if !validText(value, length) {
			return nil, fmt.Errorf("Each %s is limited to %d characters", what, length)
		}
		seen[strings.ToLower(value)] = true
		out = append(out, value)
	}
	if len(out) > max {
		return nil, fmt.Errorf("Use up to %d %ss", max, what)
	}
	return out, nil
}

func validatePost(in *postInput) error {
	in.Kind = strings.TrimSpace(in.Kind)
	in.Slug = strings.TrimSpace(in.Slug)
	in.Author = strings.TrimSpace(in.Author)
	in.CoverImage = strings.TrimSpace(in.CoverImage)
	if _, ok := postSegments[in.Kind]; !ok {
		return errors.New("Choose a guide, blog article or news story")
	}
	if !postSlug(in.Slug, 120) {
		return errors.New("Use a slug of up to 120 lowercase letters, numbers and hyphens")
	}
	switch in.Status {
	case "draft", "archived":
	case "published":
		if in.PublishedAt == nil {
			now := time.Now().UTC().Truncate(time.Second)
			in.PublishedAt = &now
		}
	default:
		return errors.New("Choose draft, published or archived")
	}
	if in.PublishedAt != nil && (in.PublishedAt.Year() < 2000 || in.PublishedAt.Year() > 2100) {
		return errors.New("Choose a publication date between 2000 and 2100")
	}
	if in.CategoryID != nil && *in.CategoryID < 1 {
		in.CategoryID = nil
	}
	if !validText(in.Author, 120) {
		return errors.New("The author name is limited to 120 characters")
	}
	if in.CoverImage != "" && (!validText(in.CoverImage, 1000) || !allowedImage(in.CoverImage)) {
		return errors.New("Use an uploaded image, a local path, or an approved image host for the cover")
	}
	if len(in.Sources) > 30 {
		return errors.New("Use up to 30 sources")
	}
	sources := []postSource{}
	for _, source := range in.Sources {
		source.Title = strings.TrimSpace(source.Title)
		source.URL = strings.TrimSpace(source.URL)
		if source.Title == "" && source.URL == "" {
			continue
		}
		if !validText(source.Title, 200) || len(source.URL) > 1000 || source.URL != "" && !validSourceURL(source.URL) {
			return errors.New("Each source needs a title of up to 200 characters and an http or https address")
		}
		sources = append(sources, source)
	}
	in.Sources = sources
	related := []int64{}
	for _, id := range in.RelatedIDs {
		if id > 0 && !containsID(related, id) {
			related = append(related, id)
		}
	}
	if len(related) > 12 {
		return errors.New("Choose up to 12 related posts")
	}
	in.RelatedIDs = related
	products := []string{}
	for _, slug := range in.ProductSlugs {
		slug = strings.TrimSpace(slug)
		if slug == "" {
			continue
		}
		if !postSlug(slug, 100) {
			return errors.New("Choose related services from the catalog")
		}
		products = append(products, slug)
	}
	if len(products) > 12 {
		return errors.New("Choose up to 12 related services")
	}
	in.ProductSlugs = products
	translations := map[string]postTranslation{}
	for locale, detail := range in.Translations {
		if !validLocale(locale) {
			return errors.New("Use Armenian, Russian or English")
		}
		detail.Title = strings.TrimSpace(detail.Title)
		detail.Excerpt = strings.TrimSpace(detail.Excerpt)
		detail.Body = strings.TrimSpace(detail.Body)
		detail.SEOTitle = strings.TrimSpace(detail.SEOTitle)
		detail.SEODescription = strings.TrimSpace(detail.SEODescription)
		detail.CoverAlt = strings.TrimSpace(detail.CoverAlt)
		if detail.Title == "" {
			if detail.Excerpt != "" || detail.Body != "" {
				return fmt.Errorf("Enter a title in %s or clear that language", strings.ToUpper(locale))
			}
			continue
		}
		switch {
		case !validText(detail.Title, 200):
			return fmt.Errorf("The title is limited to 200 characters in %s", strings.ToUpper(locale))
		case !validText(detail.Excerpt, 600):
			return fmt.Errorf("The summary is limited to 600 characters in %s", strings.ToUpper(locale))
		case !validText(detail.Body, 100000) || len(detail.Body) > 400000:
			return fmt.Errorf("The article text is limited to 100,000 characters in %s", strings.ToUpper(locale))
		case !validText(detail.SEOTitle, 120) || !validText(detail.SEODescription, 320):
			return fmt.Errorf("Keep the SEO title to 120 and description to 320 characters in %s", strings.ToUpper(locale))
		case !validText(detail.CoverAlt, 250):
			return fmt.Errorf("The cover description is limited to 250 characters in %s", strings.ToUpper(locale))
		case strings.ContainsAny(detail.Title+detail.SEOTitle+detail.CoverAlt, "\r\n"):
			return fmt.Errorf("Titles and the cover description must be on one line in %s", strings.ToUpper(locale))
		}
		tags, err := cleanList(detail.Tags, 20, 60, "tag")
		if err != nil {
			return fmt.Errorf("%s in %s", err.Error(), strings.ToUpper(locale))
		}
		detail.Tags = tags
		translations[locale] = detail
	}
	if len(translations) == 0 {
		return errors.New("Enter a title in at least one language")
	}
	in.Translations = translations
	return nil
}

func containsID(ids []int64, id int64) bool {
	for _, value := range ids {
		if value == id {
			return true
		}
	}
	return false
}

func readPost(w http.ResponseWriter, r *http.Request) (postInput, bool) {
	var in postInput
	if !decode(w, r, &in, 1500*1024) {
		return in, false
	}
	if err := validatePost(&in); err != nil {
		problem(w, 422, err.Error())
		return in, false
	}
	return in, true
}

var errPostCategoryMissing = errors.New("post category missing")
var errPostProductMissing = errors.New("post product missing")

// Check the category, the related services and the cover image inside the write transaction.
func (a *app) checkPostReferences(ctx context.Context, tx pgx.Tx, in *postInput, self int64) error {
	if err := lockSEOMedia(ctx, tx, in.CoverImage, a.origin); err != nil {
		return err
	}
	if in.CategoryID != nil {
		var id int64
		err := tx.QueryRow(ctx, "SELECT id FROM post_categories WHERE id=$1 FOR KEY SHARE", *in.CategoryID).Scan(&id)
		if isMissing(err) {
			return errPostCategoryMissing
		}
		if err != nil {
			return err
		}
	}
	if len(in.ProductSlugs) > 0 {
		var found int
		if err := tx.QueryRow(ctx, "SELECT count(*) FROM products WHERE slug = ANY($1)", in.ProductSlugs).Scan(&found); err != nil {
			return err
		}
		if found != len(in.ProductSlugs) {
			return errPostProductMissing
		}
	}
	// Related posts that no longer exist are dropped rather than rejected.
	related := []int64{}
	if len(in.RelatedIDs) > 0 {
		rows, err := tx.Query(ctx, "SELECT id FROM posts WHERE id = ANY($1) AND id <> $2", in.RelatedIDs, self)
		if err != nil {
			return err
		}
		existing := map[int64]bool{}
		for rows.Next() {
			var id int64
			if err := rows.Scan(&id); err != nil {
				rows.Close()
				return err
			}
			existing[id] = true
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		for _, id := range in.RelatedIDs {
			if existing[id] {
				related = append(related, id)
			}
		}
	}
	in.RelatedIDs = related
	return nil
}

func postPath(kind, slug, locale string) string {
	path := "/" + postSegments[kind] + "/" + slug
	if locale != "hy" {
		path = "/" + locale + path
	}
	return path
}

// When a post moves to a new address, its old addresses redirect permanently to the new ones.
func movePostRedirects(ctx context.Context, tx pgx.Tx, actor int64, oldKind, oldSlug, kind, slug string) error {
	if oldKind == kind && oldSlug == slug {
		return nil
	}
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(9110004)"); err != nil {
		return err
	}
	for _, locale := range []string{"hy", "ru", "en"} {
		from, to := postPath(oldKind, oldSlug, locale), postPath(kind, slug, locale)
		// The new address must serve the post, and earlier rules into the old address now lead straight to the new one.
		if _, err := tx.Exec(ctx, "DELETE FROM seo_redirects WHERE from_path=$1", to); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "UPDATE seo_redirects SET to_path=$2, updated_at=now() WHERE to_path=$1", from, to); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO seo_redirects(from_path,to_path,status_code,enabled) VALUES ($1,$2,301,true)
			ON CONFLICT (from_path) DO UPDATE SET to_path=excluded.to_path, status_code=301, enabled=true, updated_at=now()`, from, to); err != nil {
			return err
		}
	}
	return audit(ctx, tx, actor, "seo_redirect_created", postPath(oldKind, oldSlug, "hy"))
}

// A published post must be reachable, so redirect rules from its own addresses are removed.
func clearPostAddress(ctx context.Context, tx pgx.Tx, in postInput) error {
	if in.Status != "published" {
		return nil
	}
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(9110004)"); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, "DELETE FROM seo_redirects WHERE from_path = ANY($1)",
		[]string{postPath(in.Kind, in.Slug, "hy"), postPath(in.Kind, in.Slug, "ru"), postPath(in.Kind, in.Slug, "en")})
	return err
}

func (a *app) createPost(w http.ResponseWriter, r *http.Request, user staff) {
	in, ok := readPost(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var item post
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := a.checkPostReferences(ctx, tx, &in, 0); err != nil {
			return err
		}
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO posts (kind, slug, status, published_at, category_id, author, cover_image, featured, noindex,
			sources, related_ids, product_slugs, translations, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
			in.Kind, in.Slug, in.Status, in.PublishedAt, in.CategoryID, in.Author, in.CoverImage, in.Featured, in.Noindex,
			in.Sources, in.RelatedIDs, in.ProductSlugs, in.Translations, user.ID).Scan(&id); err != nil {
			return err
		}
		if err := clearPostAddress(ctx, tx, in); err != nil {
			return err
		}
		var err error
		item, err = scanPost(tx.QueryRow(ctx, "SELECT "+postColumns+postFrom+" WHERE p.id=$1", id), true)
		if err != nil {
			return err
		}
		return audit(ctx, tx, user.ID, "post_created", in.Kind+"/"+in.Slug)
	})
	if err != nil {
		postFailure(w, r, err)
		return
	}
	writeJSON(w, 201, item)
}

func (a *app) updatePost(w http.ResponseWriter, r *http.Request, user staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	in, ok := readPost(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var item post
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var oldKind, oldSlug string
		var wasPublic bool
		if err := tx.QueryRow(ctx, "SELECT kind, slug, status='published' FROM posts WHERE id=$1 FOR UPDATE", id).Scan(&oldKind, &oldSlug, &wasPublic); err != nil {
			return err
		}
		if err := a.checkPostReferences(ctx, tx, &in, id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE posts SET kind=$2, slug=$3, status=$4, published_at=$5, category_id=$6, author=$7, cover_image=$8,
			featured=$9, noindex=$10, sources=$11, related_ids=$12, product_slugs=$13, translations=$14, updated_at=now() WHERE id=$1`,
			id, in.Kind, in.Slug, in.Status, in.PublishedAt, in.CategoryID, in.Author, in.CoverImage, in.Featured, in.Noindex,
			in.Sources, in.RelatedIDs, in.ProductSlugs, in.Translations); err != nil {
			return err
		}
		if wasPublic && in.Status == "published" {
			if err := movePostRedirects(ctx, tx, user.ID, oldKind, oldSlug, in.Kind, in.Slug); err != nil {
				return err
			}
		}
		if err := clearPostAddress(ctx, tx, in); err != nil {
			return err
		}
		var err error
		item, err = scanPost(tx.QueryRow(ctx, "SELECT "+postColumns+postFrom+" WHERE p.id=$1", id), true)
		if err != nil {
			return err
		}
		return audit(ctx, tx, user.ID, "post_updated", in.Kind+"/"+in.Slug)
	})
	if err != nil {
		postFailure(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (a *app) deletePost(w http.ResponseWriter, r *http.Request, user staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var kind, slug string
		if err := tx.QueryRow(ctx, "DELETE FROM posts WHERE id=$1 RETURNING kind, slug", id).Scan(&kind, &slug); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "UPDATE posts SET related_ids=array_remove(related_ids, $1) WHERE $1 = ANY(related_ids)", id); err != nil {
			return err
		}
		return audit(ctx, tx, user.ID, "post_deleted", kind+"/"+slug)
	})
	if err != nil {
		postFailure(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func postFailure(w http.ResponseWriter, r *http.Request, err error) {
	var dbErr *pgconn.PgError
	switch {
	case isMissing(err):
		problem(w, 404, "Post not found")
	case errors.Is(err, errSEOMediaMissing):
		problem(w, 422, "The selected cover image is unavailable")
	case errors.Is(err, errPostCategoryMissing):
		problem(w, 422, "The selected category no longer exists")
	case errors.Is(err, errPostProductMissing):
		problem(w, 422, "A selected related service no longer exists")
	case errors.As(err, &dbErr) && dbErr.Code == "23505":
		problem(w, 409, "Another post of this type already uses this slug")
	default:
		failure(w, r, err)
	}
}

// Categories

type postCategoryInput struct {
	Slug      string            `json:"slug"`
	Names     map[string]string `json:"names"`
	SortOrder int               `json:"sortOrder"`
}

func validatePostCategory(in *postCategoryInput) error {
	in.Slug = strings.TrimSpace(in.Slug)
	if !postSlug(in.Slug, 80) {
		return errors.New("Use a slug of up to 80 lowercase letters, numbers and hyphens")
	}
	if in.SortOrder < 0 || in.SortOrder > 100000 {
		return errors.New("Sort order must be between 0 and 100000")
	}
	names := map[string]string{}
	for _, locale := range []string{"hy", "ru", "en"} {
		name := strings.TrimSpace(in.Names[locale])
		if name == "" || !validText(name, 80) || strings.ContainsAny(name, "\r\n") {
			return fmt.Errorf("Enter a category name of up to 80 characters in %s", strings.ToUpper(locale))
		}
		names[locale] = name
	}
	if len(in.Names) != 3 {
		return errors.New("Supply Armenian, Russian and English names")
	}
	in.Names = names
	return nil
}

const postCategoryList = `SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'slug',slug,'names',names,'sortOrder',sort_order,
	'updatedAt',updated_at) ORDER BY sort_order, id),'[]') FROM post_categories`

func (a *app) publicPostCategories(w http.ResponseWriter, r *http.Request) {
	rowsJSON(w, r, a.db, postCategoryList)
}

func (a *app) listPostCategories(w http.ResponseWriter, r *http.Request, _ staff) {
	rowsJSON(w, r, a.db, postCategoryList)
}

func (a *app) createPostCategory(w http.ResponseWriter, r *http.Request, user staff) {
	a.savePostCategory(w, r, user, 0)
}

func (a *app) updatePostCategory(w http.ResponseWriter, r *http.Request, user staff) {
	if id, ok := parseID(w, r); ok {
		a.savePostCategory(w, r, user, id)
	}
}

func (a *app) savePostCategory(w http.ResponseWriter, r *http.Request, user staff, id int64) {
	var in postCategoryInput
	if !decode(w, r, &in, 8192) {
		return
	}
	if err := validatePostCategory(&in); err != nil {
		problem(w, 422, err.Error())
		return
	}
	ctx := r.Context()
	var item postCategory
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var row pgx.Row
		action := "post_category_created"
		if id == 0 {
			row = tx.QueryRow(ctx, `INSERT INTO post_categories (slug, names, sort_order) VALUES ($1,$2,$3)
				RETURNING id, slug, names, sort_order, updated_at`, in.Slug, in.Names, in.SortOrder)
		} else {
			action = "post_category_updated"
			row = tx.QueryRow(ctx, `UPDATE post_categories SET slug=$2, names=$3, sort_order=$4, updated_at=now() WHERE id=$1
				RETURNING id, slug, names, sort_order, updated_at`, id, in.Slug, in.Names, in.SortOrder)
		}
		if err := row.Scan(&item.ID, &item.Slug, &item.Names, &item.SortOrder, &item.UpdatedAt); err != nil {
			return err
		}
		return audit(ctx, tx, user.ID, action, in.Slug)
	})
	var dbErr *pgconn.PgError
	switch {
	case err == nil:
		status := 200
		if id == 0 {
			status = 201
		}
		writeJSON(w, status, item)
	case isMissing(err):
		problem(w, 404, "Category not found")
	case errors.As(err, &dbErr) && dbErr.Code == "23505":
		problem(w, 409, "Another category already uses this slug")
	default:
		failure(w, r, err)
	}
}

func (a *app) deletePostCategory(w http.ResponseWriter, r *http.Request, user staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var slug string
		if err := tx.QueryRow(ctx, "DELETE FROM post_categories WHERE id=$1 RETURNING slug", id).Scan(&slug); err != nil {
			return err
		}
		return audit(ctx, tx, user.ID, "post_category_deleted", slug+" ("+strconv.FormatInt(id, 10)+")")
	})
	switch {
	case err == nil:
		w.WriteHeader(204)
	case isMissing(err):
		problem(w, 404, "Category not found")
	default:
		failure(w, r, err)
	}
}
