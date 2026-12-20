package main

import (
	"errors"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

var phonePattern = regexp.MustCompile(`^\+?[0-9() -]{7,32}$`)
var digitsOnly = regexp.MustCompile(`[^0-9]`)
var requestKey = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func validLocale(locale string) bool { return locale == "hy" || locale == "ru" || locale == "en" }
func validText(s string, max int) bool {
	return utf8.RuneCountInString(s) <= max && !strings.ContainsRune(s, 0)
}
func validStatus(v string) bool {
	switch v {
	case "new", "confirmed", "in_repair", "completed", "cancelled":
		return true
	}
	return false
}
func (a *app) createBooking(w http.ResponseWriter, r *http.Request) {
	if !a.allow(w, r, "booking-ip:"+a.ip(r), 20, 3600) {
		return
	}
	var in struct {
		Name, Phone, Device, Fault, Address, Problem, Locale, RequestKey string
		Tracking                                                         *eventTracking
	}
	if !decode(w, r, &in, 16000) {
		return
	}
	in.Name, in.Phone, in.Device, in.Problem = strings.TrimSpace(in.Name), strings.TrimSpace(in.Phone), strings.TrimSpace(in.Device), strings.TrimSpace(in.Problem)
	in.Fault, in.Address = strings.TrimSpace(in.Fault), strings.TrimSpace(in.Address)
	digits := digitsOnly.ReplaceAllString(in.Phone, "")
	if !validText(in.Name, 100) || !phonePattern.MatchString(in.Phone) || len(digits) < 7 || len(digits) > 15 || in.Device == "" || !validText(in.Device, 120) ||
		!validText(in.Fault, 200) || !validText(in.Address, 300) || !validText(in.Problem, 2000) || !validLocale(in.Locale) {
		problem(w, 422, "Enter a valid phone number and choose a device")
		return
	}
	if in.RequestKey != "" && !requestKey.MatchString(in.RequestKey) {
		problem(w, 422, "Invalid request key")
		return
	}
	var id int64
	ctx := r.Context()
	args := []any{in.Name, in.Phone, in.Device, in.Problem, in.Locale, in.RequestKey, in.Fault, in.Address}
	err := a.db.QueryRow(ctx, `INSERT INTO bookings(name,phone,device,problem,locale,request_key,fault,address)
	  SELECT $1,$2,$3,$4,$5,nullif($6,'')::uuid,$7,$8 FROM settings WHERE id=1 AND (data->>'bookingEnabled')::boolean
	  ON CONFLICT(request_key) DO NOTHING RETURNING id`, args...).Scan(&id)
	if isMissing(err) && in.RequestKey != "" {
		var same bool
		err = a.db.QueryRow(ctx, `SELECT id,(name=$1 AND phone=$2 AND device=$3 AND problem=$4 AND locale=$5 AND fault=$7 AND address=$8)
		  FROM bookings WHERE request_key=$6::uuid`, args...).Scan(&id, &same)
		if err == nil && !same {
			problem(w, 409, "Request key was already used")
			return
		}
	}
	if isMissing(err) {
		problem(w, 503, "Online booking is currently unavailable")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	if ev, ok := a.trackedEvent(r, "Lead", in.Tracking, in.Phone); ok {
		a.sendServerEvent(ctx, ev)
	}
	writeJSON(w, 201, map[string]int64{"id": id})
}

const bookingPhotoMaxSize = 240 * 1024
const bookingPhotoLimit = 3

// addBookingPhoto attaches a photo to a request made in the last hour. The
// request key the browser generated for the request authorizes the upload.
func (a *app) addBookingPhoto(w http.ResponseWriter, r *http.Request) {
	key := r.URL.Query().Get("key")
	if !requestKey.MatchString(key) {
		problem(w, 422, "Invalid request key")
		return
	}
	if !a.allow(w, r, "booking-photo-ip:"+a.ip(r), 30, 3600) {
		return
	}
	if r.ContentLength > bookingPhotoMaxSize {
		problem(w, 413, "Photos are limited to 240 KB")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, bookingPhotoMaxSize+1))
	if err != nil || len(data) > bookingPhotoMaxSize {
		problem(w, 413, "Photos are limited to 240 KB")
		return
	}
	contentType, dimensions, err := validateSEOImage(data)
	if err != nil || contentType == "image/gif" {
		problem(w, 422, "Upload a JPEG, PNG or WebP photo")
		return
	}
	ctx := r.Context()
	var id int64
	err = pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		var booking int64
		var count int
		if err := tx.QueryRow(ctx, `SELECT id FROM bookings WHERE request_key=$1::uuid AND created_at > now() - interval '1 hour' FOR UPDATE`, key).Scan(&booking); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM booking_photos WHERE booking_id=$1`, booking).Scan(&count); err != nil {
			return err
		}
		if count >= bookingPhotoLimit {
			return errTooManyPhotos
		}
		return tx.QueryRow(ctx, `INSERT INTO booking_photos(booking_id,content_type,width,height,image_bytes) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
			booking, contentType, dimensions.Width, dimensions.Height, data).Scan(&id)
	})
	if errors.Is(err, errTooManyPhotos) {
		problem(w, 422, "A request can have up to three photos")
		return
	}
	if isMissing(err) {
		problem(w, 404, "Request not found")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 201, map[string]int64{"id": id})
}

var errTooManyPhotos = errors.New("too many photos")

func (a *app) bookingPhoto(w http.ResponseWriter, r *http.Request, _ staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	photo, err := strconv.ParseInt(r.PathValue("photo"), 10, 64)
	if err != nil || photo < 1 {
		problem(w, 404, "Photo not found")
		return
	}
	var contentType string
	var data []byte
	err = a.db.QueryRow(r.Context(), `SELECT content_type,image_bytes FROM booking_photos WHERE id=$1 AND booking_id=$2`, photo, id).Scan(&contentType, &data)
	if isMissing(err) {
		problem(w, 404, "Photo not found")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Cache-Control", "private, max-age=3600")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'")
	_, _ = w.Write(data)
}

func (a *app) listBookings(w http.ResponseWriter, r *http.Request, _ staff) {
	q := r.URL.Query()
	status := q.Get("status")
	before := int64(0)
	if q.Has("before") {
		var err error
		before, err = strconv.ParseInt(q.Get("before"), 10, 64)
		if err != nil || before < 1 {
			problem(w, 422, "Invalid page cursor")
			return
		}
	}
	if status != "" && !validStatus(status) {
		problem(w, 422, "Invalid status")
		return
	}
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id DESC),'[]') FROM
 (SELECT id,name,phone,device,fault,address,problem,locale,status,notes,created_at,updated_at,updated_at::text AS version,
  ARRAY(SELECT p.id FROM booking_photos p WHERE p.booking_id=bookings.id ORDER BY p.id) AS photos,
  (SELECT jsonb_build_object('id',a.id,'channel',a.channel,'referrer',a.referrer_host,'source',a.utm_source,'campaign',a.utm_campaign,'landing',a.landing,
    'pageviews',a.pageviews,'engaged_ms',a.engaged_ms,'device',a.device,'started_at',a.started_at,
    'visits',(SELECT count(*) FROM analytics_sessions v WHERE v.visitor=a.visitor AND v.started_at<=a.started_at))
    FROM analytics_sessions a WHERE a.booking_id=bookings.id LIMIT 1) AS visit FROM bookings WHERE ($1='' OR status=$1) AND ($2::bigint=0 OR id<$2) ORDER BY id DESC LIMIT 50) x`, status, before)
}
func (a *app) updateBooking(w http.ResponseWriter, r *http.Request, u staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	var in struct{ Status, Notes, Version string }
	if !decode(w, r, &in, 16000) {
		return
	}
	if !validStatus(in.Status) || !validText(in.Notes, 2000) {
		problem(w, 422, "Enter a valid status and notes up to 2,000 characters")
		return
	}
	ctx := r.Context()
	conflict := false
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE bookings SET status=$2,notes=$3,updated_at=now() WHERE id=$1
   AND (nullif($4,'') IS NULL OR updated_at::text=$4)`, id, in.Status, in.Notes, in.Version)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			if in.Version != "" {
				if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM bookings WHERE id=$1)", id).Scan(&conflict); err != nil {
					return err
				}
			}
			return pgx.ErrNoRows
		}
		return audit(ctx, tx, u.ID, "booking_updated", strconv.FormatInt(id, 10))
	})
	if conflict {
		problem(w, 409, "Booking changed. Reload before saving")
		return
	}
	if isMissing(err) {
		problem(w, 404, "Booking not found")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]int64{"id": id})
}
