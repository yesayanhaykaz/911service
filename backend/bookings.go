package main

import (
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
		Name, Phone, Device, Problem, Locale, RequestKey string
		Tracking                                         *eventTracking
	}
	if !decode(w, r, &in, 16000) {
		return
	}
	in.Name, in.Phone, in.Device, in.Problem = strings.TrimSpace(in.Name), strings.TrimSpace(in.Phone), strings.TrimSpace(in.Device), strings.TrimSpace(in.Problem)
	digits := digitsOnly.ReplaceAllString(in.Phone, "")
	if utf8.RuneCountInString(in.Name) < 2 || !validText(in.Name, 100) || !phonePattern.MatchString(in.Phone) || len(digits) < 7 || len(digits) > 15 || in.Device == "" || !validText(in.Device, 120) || !validText(in.Problem, 2000) || !validLocale(in.Locale) {
		problem(w, 422, "Enter a name, valid phone number and device")
		return
	}
	if in.RequestKey != "" && !requestKey.MatchString(in.RequestKey) {
		problem(w, 422, "Invalid request key")
		return
	}
	var id int64
	ctx := r.Context()
	args := []any{in.Name, in.Phone, in.Device, in.Problem, in.Locale, in.RequestKey}
	err := a.db.QueryRow(ctx, `INSERT INTO bookings(name,phone,device,problem,locale,request_key)
	  SELECT $1,$2,$3,$4,$5,nullif($6,'')::uuid FROM settings WHERE id=1 AND (data->>'bookingEnabled')::boolean
	  ON CONFLICT(request_key) DO NOTHING RETURNING id`, args...).Scan(&id)
	if isMissing(err) && in.RequestKey != "" {
		var same bool
		err = a.db.QueryRow(ctx, `SELECT id,(name=$1 AND phone=$2 AND device=$3 AND problem=$4 AND locale=$5)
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
 (SELECT id,name,phone,device,problem,locale,status,notes,created_at,updated_at,updated_at::text AS version FROM bookings WHERE ($1='' OR status=$1) AND ($2::bigint=0 OR id<$2) ORDER BY id DESC LIMIT 50) x`, status, before)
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
