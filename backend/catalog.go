package main

import (
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type productProblem struct {
	Title string `json:"title"`
	Desc  string `json:"desc"`
}

type productTranslation struct {
	Name        string           `json:"name"`
	Description string           `json:"description"`
	HeroTagline string           `json:"heroTagline"`
	WhatsApp    string           `json:"waMsg"`
	Problems    []productProblem `json:"problems"`
	RepairTypes []string         `json:"repairTypes"`
	Brands      []string         `json:"brands"`
}

type productInput struct {
	Slug         string                        `json:"slug"`
	Image        string                        `json:"image"`
	Price        string                        `json:"price"`
	SortOrder    int                           `json:"sortOrder"`
	Published    bool                          `json:"published"`
	Translations map[string]productTranslation `json:"translations"`
}

type product struct {
	productInput
	ID        int64     `json:"id"`
	LegacyKey string    `json:"legacyKey,omitempty"`
	UpdatedAt time.Time `json:"updatedAt"`
}

var productSlug = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

func validateProduct(in *productInput) error {
	in.Slug = strings.TrimSpace(in.Slug)
	in.Image = strings.TrimSpace(in.Image)
	in.Price = strings.TrimSpace(in.Price)
	switch {
	case len(in.Slug) > 100 || !productSlug.MatchString(in.Slug):
		return errors.New("Use a slug of up to 100 lowercase letters, numbers and hyphens")
	case reservedFirstSegments[in.Slug]:
		// Service pages live at the top level of the site, beside the fixed pages.
		return errors.New("This slug is used by another page of the website")
	case in.SortOrder < 0 || in.SortOrder > 100000:
		return errors.New("Sort order must be between 0 and 100000")
	case !validText(in.Price, 100):
		return errors.New("Displayed price is limited to 100 characters")
	}
	if in.Image == "" {
		in.Image = "/logo.jpg"
	}
	if !validText(in.Image, 1000) || !allowedImage(in.Image) {
		return errors.New("Use an uploaded image, a local path, or an approved image host")
	}
	if len(in.Translations) != 3 {
		return errors.New("Supply Armenian, Russian and English translations")
	}
	for _, locale := range []string{"hy", "ru", "en"} {
		detail := in.Translations[locale]
		detail.Name = strings.TrimSpace(detail.Name)
		detail.Description = strings.TrimSpace(detail.Description)
		detail.HeroTagline = strings.TrimSpace(detail.HeroTagline)
		detail.WhatsApp = strings.TrimSpace(detail.WhatsApp)
		if detail.Name == "" || !validText(detail.Name, 120) {
			return fmt.Errorf("Enter a name of up to 120 characters in %s", locale)
		}
		if !validText(detail.Description, 4000) || !validText(detail.HeroTagline, 240) || !validText(detail.WhatsApp, 600) {
			return fmt.Errorf("Description, tagline or WhatsApp message is too long in %s", locale)
		}
		if len(detail.Problems) > 40 || len(detail.RepairTypes) > 60 || len(detail.Brands) > 60 {
			return fmt.Errorf("Use up to 40 problems and 60 repairs or brands in %s", locale)
		}
		if detail.Problems == nil {
			detail.Problems = []productProblem{}
		}
		if detail.RepairTypes == nil {
			detail.RepairTypes = []string{}
		}
		if detail.Brands == nil {
			detail.Brands = []string{}
		}
		for i := range detail.Problems {
			p := &detail.Problems[i]
			p.Title = strings.TrimSpace(p.Title)
			p.Desc = strings.TrimSpace(p.Desc)
			if p.Title == "" || !validText(p.Title, 200) || !validText(p.Desc, 1000) {
				return fmt.Errorf("Enter a title and check the problem description in %s", locale)
			}
		}
		for _, list := range [][]string{detail.RepairTypes, detail.Brands} {
			for i, value := range list {
				list[i] = strings.TrimSpace(value)
				if list[i] == "" || !validText(list[i], 200) {
					return fmt.Errorf("Check the listed repair types and brands in %s", locale)
				}
			}
		}
		in.Translations[locale] = detail
	}
	return nil
}

func scanProduct(row pgx.Row, p *product) error {
	return row.Scan(&p.ID, &p.Slug, &p.LegacyKey, &p.Image, &p.Price, &p.SortOrder, &p.Published, &p.Translations, &p.UpdatedAt)
}

const productFields = `id, slug, coalesce(legacy_key, ''), image, price, sort_order, published, translations, updated_at`

func (a *app) products(w http.ResponseWriter, r *http.Request, drafts bool) {
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
		'id', id, 'slug', slug, 'legacyKey', legacy_key, 'image', image, 'price', price,
		'sortOrder', sort_order, 'published', published, 'translations', translations, 'updatedAt', updated_at
	)) ORDER BY sort_order, id), '[]') FROM products WHERE $1::boolean OR published`, drafts)
}

func (a *app) publicCatalog(w http.ResponseWriter, r *http.Request) {
	a.products(w, r, false)
}

func (a *app) listProducts(w http.ResponseWriter, r *http.Request, _ staff) {
	a.products(w, r, true)
}

func readProduct(w http.ResponseWriter, r *http.Request) (productInput, bool) {
	var in productInput
	if !decode(w, r, &in, 192*1024) {
		return in, false
	}
	if err := validateProduct(&in); err != nil {
		problem(w, 422, err.Error())
		return in, false
	}
	return in, true
}

func (a *app) createProduct(w http.ResponseWriter, r *http.Request, user staff) {
	in, ok := readProduct(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var item product
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := lockSEOMedia(ctx, tx, in.Image, a.origin); err != nil {
			return err
		}
		if err := scanProduct(tx.QueryRow(ctx, `INSERT INTO products (slug, image, price, sort_order, published, translations)
			VALUES ($1, $2, $3, $4, $5, $6) RETURNING `+productFields,
			in.Slug, in.Image, in.Price, in.SortOrder, in.Published, in.Translations), &item); err != nil {
			return err
		}
		return audit(ctx, tx, user.ID, "product_created", item.Slug)
	})
	if err != nil {
		productFailure(w, r, err)
		return
	}
	writeJSON(w, 201, item)
}

var errProductSlugChanged = errors.New("product slug changed")

func (a *app) updateProduct(w http.ResponseWriter, r *http.Request, user staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	in, ok := readProduct(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var item product
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := lockSEOMedia(ctx, tx, in.Image, a.origin); err != nil {
			return err
		}
		var slug string
		if err := tx.QueryRow(ctx, "SELECT slug FROM products WHERE id=$1 FOR UPDATE", id).Scan(&slug); err != nil {
			return err
		}
		if in.Slug != slug {
			return errProductSlugChanged
		}
		if err := scanProduct(tx.QueryRow(ctx, `UPDATE products SET image=$2, price=$3, sort_order=$4,
			published=$5, translations=$6, updated_at=now() WHERE id=$1 RETURNING `+productFields,
			id, in.Image, in.Price, in.SortOrder, in.Published, in.Translations), &item); err != nil {
			return err
		}
		return audit(ctx, tx, user.ID, "product_updated", item.Slug)
	})
	if err != nil {
		productFailure(w, r, err)
		return
	}
	writeJSON(w, 200, item)
}

func (a *app) deleteProduct(w http.ResponseWriter, r *http.Request, user staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var slug string
		if err := tx.QueryRow(ctx, "DELETE FROM products WHERE id=$1 RETURNING slug", id).Scan(&slug); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "DELETE FROM page_seo WHERE page_key=$1", "services."+slug); err != nil {
			return err
		}
		return audit(ctx, tx, user.ID, "product_deleted", slug)
	})
	if err != nil {
		productFailure(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func productFailure(w http.ResponseWriter, r *http.Request, err error) {
	var dbErr *pgconn.PgError
	switch {
	case isMissing(err):
		problem(w, 404, "Product not found")
	case errors.Is(err, errProductSlugChanged):
		problem(w, 409, "A product slug cannot be changed after creation")
	case errors.Is(err, errSEOMediaMissing):
		problem(w, 422, "The selected image is unavailable")
	case errors.As(err, &dbErr) && dbErr.Code == "23505":
		problem(w, 409, "A product already uses this slug")
	default:
		failure(w, r, err)
	}
}
