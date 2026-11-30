package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	_ "golang.org/x/image/webp"
)

const seoMediaPrefix = "/api/public/media/"
const seoMediaMaxSize = 3 * 1024 * 1024

var errSEOMediaMissing = errors.New("the selected media image no longer exists")
var errSEOMediaInUse = errors.New("this image is in use by a product, page SEO, site settings, the default share image, or a guide, blog or news post")

type seoMediaLabels struct {
	Name string `json:"name"`
	Alt  string `json:"alt"`
}

type seoMedia struct {
	seoMediaLabels
	ID          int64     `json:"id"`
	URL         string    `json:"url"`
	ContentType string    `json:"contentType"`
	Size        int       `json:"size"`
	Width       int       `json:"width"`
	Height      int       `json:"height"`
	CreatedAt   time.Time `json:"createdAt"`
}

func validateSEOImage(data []byte) (string, image.Config, error) {
	dimensions, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return "", image.Config{}, errors.New("Upload a valid PNG, JPEG, GIF, or WebP image")
	}
	if dimensions.Width < 1 || dimensions.Height < 1 || dimensions.Width > 4096 ||
		dimensions.Height > 4096 || dimensions.Width*dimensions.Height > 12_000_000 {
		return "", image.Config{}, errors.New("Image must be up to 4096 pixels per side and 12 megapixels")
	}
	if _, _, err := image.Decode(bytes.NewReader(data)); err != nil {
		return "", image.Config{}, errors.New("The image is incomplete or could not be decoded")
	}
	contentType := "image/" + format
	return contentType, dimensions, nil
}

func (labels *seoMediaLabels) normalize() bool {
	labels.Name = strings.TrimSpace(labels.Name)
	labels.Alt = strings.TrimSpace(labels.Alt)
	return labels.Name != "" && utf8.ValidString(labels.Name) && utf8.ValidString(labels.Alt) &&
		validText(labels.Name, 180) && validText(labels.Alt, 250) &&
		!strings.ContainsAny(labels.Name, "/\\") &&
		strings.IndexFunc(labels.Name+labels.Alt, unicode.IsControl) == -1
}

func (a *app) listSEOMedia(w http.ResponseWriter, r *http.Request, _ staff) {
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',id, 'url',$1 || id::text, 'name',name, 'alt',alt, 'contentType',content_type,
      'size',octet_length(image_bytes), 'width',width, 'height',height, 'createdAt',created_at)
      ORDER BY id DESC),'[]') FROM seo_media`, seoMediaPrefix)
}

func (a *app) createSEOMedia(w http.ResponseWriter, r *http.Request, u staff) {
	if r.ContentLength > seoMediaMaxSize {
		problem(w, 413, "Image must be 3 MB or smaller")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, seoMediaMaxSize))
	if err != nil {
		var limit *http.MaxBytesError
		if errors.As(err, &limit) {
			problem(w, 413, "Image must be 3 MB or smaller")
		} else {
			problem(w, 400, "Unable to read image")
		}
		return
	}
	name, nameErr := url.PathUnescape(r.Header.Get("X-Filename"))
	alt, altErr := url.PathUnescape(r.Header.Get("X-Alt-Text"))
	if name == "" {
		name = "Image"
	}
	labels := seoMediaLabels{Name: name, Alt: alt}
	if nameErr != nil || altErr != nil || !labels.normalize() {
		problem(w, 422, "Enter a valid filename and optional alt text")
		return
	}
	contentType, dims, err := validateSEOImage(data)
	if err != nil {
		problem(w, 422, err.Error())
		return
	}
	result := seoMedia{seoMediaLabels: labels, ContentType: contentType, Width: dims.Width, Height: dims.Height, Size: len(data)}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `INSERT INTO seo_media(name,alt,content_type,width,height,image_bytes)
          VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,created_at`,
			labels.Name, labels.Alt, contentType, dims.Width, dims.Height, data).Scan(&result.ID, &result.CreatedAt)
		if err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "seo_media_uploaded", strconv.FormatInt(result.ID, 10))
	})
	if err != nil {
		failure(w, r, err)
		return
	}
	result.URL = seoMediaPrefix + strconv.FormatInt(result.ID, 10)
	writeJSON(w, 201, result)
}

func (a *app) updateSEOMedia(w http.ResponseWriter, r *http.Request, u staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	var labels seoMediaLabels
	if !decode(w, r, &labels, 4096) {
		return
	}
	if !labels.normalize() {
		problem(w, 422, "Enter a valid filename and optional alt text")
		return
	}
	writeCMS(w, r, a, u, "seo_media_updated", strconv.FormatInt(id, 10),
		"UPDATE seo_media SET name=$2,alt=$3 WHERE id=$1", id, labels.Name, labels.Alt)
}

// Keep an asset present until its referencing record is saved or the write rolls back.
func lockSEOMedia(ctx context.Context, tx pgx.Tx, imageURL, origin string) error {
	u, err := url.Parse(imageURL)
	if err != nil || !strings.HasPrefix(u.Path, seoMediaPrefix) {
		return nil
	}
	if u.IsAbs() && !strings.EqualFold(u.Scheme+"://"+u.Host, origin) {
		return nil
	}
	if u.RawPath != "" || u.RawQuery != "" || u.Fragment != "" || u.ForceQuery || u.User != nil {
		return errSEOMediaMissing
	}
	id, err := strconv.ParseInt(strings.TrimPrefix(u.Path, seoMediaPrefix), 10, 64)
	if err != nil || id < 1 || u.Path != seoMediaPrefix+strconv.FormatInt(id, 10) {
		return errSEOMediaMissing
	}
	err = tx.QueryRow(ctx, "SELECT id FROM seo_media WHERE id=$1 FOR KEY SHARE", id).Scan(&id)
	if isMissing(err) {
		return errSEOMediaMissing
	}
	return err
}

func (a *app) deleteSEOMedia(w http.ResponseWriter, r *http.Request, u staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	assetPath := seoMediaPrefix + strconv.FormatInt(id, 10)
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, "SELECT id FROM seo_media WHERE id=$1 FOR UPDATE", id).Scan(&id); err != nil {
			return err
		}
		var inUse bool
		err := tx.QueryRow(ctx, `SELECT EXISTS (
          SELECT FROM products WHERE lower(image) IN ($1,$2)
          UNION ALL SELECT FROM page_seo WHERE lower(data->>'ogImage') IN ($1,$2)
          UNION ALL SELECT FROM settings, jsonb_each_text(settings.data->'serviceImages') image
                    WHERE lower(image.value) IN ($1,$2)
          UNION ALL SELECT FROM seo_settings WHERE lower(data->>'shareImage') IN ($1,$2)
          UNION ALL SELECT FROM posts WHERE lower(cover_image) IN ($1,$2)
                    OR translations::text ~* ('\(\s*(https?://[^)\s]*)?' || $1 || '(\s|\))')
        )`, assetPath, strings.ToLower(a.origin)+assetPath).Scan(&inUse)
		if err != nil {
			return err
		}
		if inUse {
			return errSEOMediaInUse
		}
		if _, err := tx.Exec(ctx, "DELETE FROM seo_media WHERE id=$1", id); err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "seo_media_deleted", strconv.FormatInt(id, 10))
	})
	switch {
	case isMissing(err):
		problem(w, 404, "Media item not found")
	case errors.Is(err, errSEOMediaInUse):
		problem(w, 409, err.Error())
	case err != nil:
		failure(w, r, err)
	default:
		w.WriteHeader(204)
	}
}

func (a *app) serveSEOMedia(w http.ResponseWriter, r *http.Request) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	var mime string
	var modified time.Time
	var data []byte
	err := a.db.QueryRow(r.Context(), "SELECT content_type,created_at,image_bytes FROM seo_media WHERE id=$1", id).Scan(&mime, &modified, &data)
	if isMissing(err) {
		problem(w, 404, "Media item not found")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.Header().Set("ETag", fmt.Sprintf(`"media-%d"`, id))
	w.Header().Del("X-Robots-Tag")
	http.ServeContent(w, r, "", modified, bytes.NewReader(data))
}
