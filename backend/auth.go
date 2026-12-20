package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/crypto/argon2"
)

const sessionAge = 12 * 60 * 60

func hashPassword(password string) string {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		panic(err)
	}
	return base64.RawStdEncoding.EncodeToString(salt) + "$" + base64.RawStdEncoding.EncodeToString(passwordKey(password, salt))
}
func passwordKey(password string, salt []byte) []byte {
	return argon2.IDKey([]byte(password), salt, 3, 64*1024, 1, 32)
}
func verifyPassword(password, hash string) bool {
	salt, key, ok := strings.Cut(hash, "$")
	if !ok {
		return false
	}
	s, err1 := base64.RawStdEncoding.DecodeString(salt)
	k, err2 := base64.RawStdEncoding.DecodeString(key)
	return err1 == nil && err2 == nil && len(s) == 16 && len(k) == 32 && subtle.ConstantTimeCompare(k, passwordKey(password, s)) == 1
}
func validEmail(email string) bool {
	addr, err := mail.ParseAddress(email)
	return len(email) <= 254 && err == nil && addr.Address == email && strings.Contains(email, "@")
}
func validPassword(password string) bool { return len(password) >= 12 && len(password) <= 128 }
func validRole(role string) bool {
	return role == "admin" || role == "editor" || role == "operator" || role == "seo"
}

func (a *app) slot(w http.ResponseWriter) bool {
	select {
	case a.passwordSlots <- struct{}{}:
		return true
	default:
		problem(w, 429, "Too many requests. Try again later")
		return false
	}
}
func (a *app) cookie(w http.ResponseWriter, value string, age int) {
	name := "service911_session"
	if a.secure {
		name = "__Host-" + name
	}
	http.SetCookie(w, &http.Cookie{Name: name, Value: value, Path: "/", MaxAge: age, HttpOnly: true, Secure: a.secure, SameSite: http.SameSiteLaxMode})
}
func (a *app) session(r *http.Request) []byte {
	name := "service911_session"
	if a.secure {
		name = "__Host-" + name
	}
	c, err := r.Cookie(name)
	if err != nil {
		return nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(c.Value)
	if err != nil || len(raw) != 32 {
		return nil
	}
	sum := sha256.Sum256(raw)
	return sum[:]
}
func (a *app) login(w http.ResponseWriter, r *http.Request) {
	var in struct{ Email, Password string }
	if !decode(w, r, &in, 4096) {
		return
	}
	in.Email = strings.ToLower(strings.TrimSpace(in.Email))
	if !a.allow(w, r, "login-ip:"+a.ip(r), 30, 900) {
		return
	}
	if !validEmail(in.Email) || len(in.Password) > 128 {
		problem(w, 401, "Invalid email or password")
		return
	}
	if !a.allow(w, r, "login-account:"+in.Email, 10, 900) || !a.slot(w) {
		return
	}
	defer func() { <-a.passwordSlots }()
	var u staff
	var hash string
	err := a.db.QueryRow(r.Context(), "SELECT id,email,role,active,password_hash FROM staff WHERE email=$1", in.Email).Scan(&u.ID, &u.Email, &u.Role, &u.Active, &hash)
	if isMissing(err) {
		hash = a.dummyHash
	} else if err != nil {
		failure(w, r, err)
		return
	}
	if !verifyPassword(in.Password, hash) || !u.Active {
		problem(w, 401, "Invalid email or password")
		return
	}
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		failure(w, r, err)
		return
	}
	sum := sha256.Sum256(raw)
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		// Serialize with user changes so a newly issued token cannot escape revocation.
		var role string
		if err := tx.QueryRow(ctx, "SELECT role FROM staff WHERE id=$1 AND active AND password_hash=$2 FOR UPDATE", u.ID, hash).Scan(&role); err != nil {
			return err
		}
		u.Role = role
		if _, err := tx.Exec(ctx, "DELETE FROM sessions WHERE token_hash=$1 AND staff_id=$2", a.session(r), u.ID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "INSERT INTO sessions(token_hash,staff_id,expires_at) VALUES ($1,$2,now()+make_interval(secs=>$3))", sum[:], u.ID, sessionAge); err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "login", strconv.FormatInt(u.ID, 10))
	})
	if isMissing(err) {
		problem(w, 401, "Invalid email or password")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	a.cookie(w, base64.RawURLEncoding.EncodeToString(raw), sessionAge)
	writeJSON(w, 200, u)
}
func (a *app) require(permission string, next func(http.ResponseWriter, *http.Request, staff)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := a.session(r)
		if token == nil {
			problem(w, 401, "Sign in required")
			return
		}
		var u staff
		err := a.db.QueryRow(r.Context(), `SELECT u.id,u.email,u.role,u.active FROM sessions s JOIN staff u ON u.id=s.staff_id
   WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active`, token).Scan(&u.ID, &u.Email, &u.Role, &u.Active)
		if isMissing(err) {
			problem(w, 401, "Sign in required")
			return
		}
		if err != nil {
			failure(w, r, err)
			return
		}
		allowed := permission == "" || u.Role == "admin" || permission == "bookings" && u.Role == "operator" || permission == "content" && u.Role == "editor" || permission == "seo" && (u.Role == "seo" || u.Role == "editor") || permission == "seoSettings" && u.Role == "seo" || permission == "analytics" && u.Role == "seo"
		if !allowed {
			problem(w, 403, "Permission denied")
			return
		}
		next(w, r, u)
	}
}
func (a *app) logout(w http.ResponseWriter, r *http.Request, _ staff) {
	if _, err := a.db.Exec(r.Context(), "DELETE FROM sessions WHERE token_hash=$1", a.session(r)); err != nil {
		failure(w, r, err)
		return
	}
	a.cookie(w, "", -1)
	w.WriteHeader(204)
}
func (a *app) changePassword(w http.ResponseWriter, r *http.Request, u staff) {
	var in struct{ Current, Password string }
	if !decode(w, r, &in, 4096) {
		return
	}
	if len(in.Current) > 128 || !validPassword(in.Password) {
		problem(w, 422, "Use a password of 12 to 128 bytes")
		return
	}
	if !a.allow(w, r, fmt.Sprintf("password:%d", u.ID), 10, 900) || !a.slot(w) {
		return
	}
	defer func() { <-a.passwordSlots }()
	ctx := r.Context()
	var old string
	if err := a.db.QueryRow(ctx, "SELECT password_hash FROM staff WHERE id=$1", u.ID).Scan(&old); err != nil {
		failure(w, r, err)
		return
	}
	if !verifyPassword(in.Current, old) {
		problem(w, 422, "Current password is incorrect")
		return
	}
	hash := hashPassword(in.Password)
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, "UPDATE staff SET password_hash=$2,updated_at=now() WHERE id=$1 AND password_hash=$3 AND active", u.ID, hash, old)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		if _, err := tx.Exec(ctx, "DELETE FROM sessions WHERE staff_id=$1", u.ID); err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "password_changed", strconv.FormatInt(u.ID, 10))
	})
	if isMissing(err) {
		problem(w, 409, "Account changed. Sign in again")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	a.cookie(w, "", -1)
	w.WriteHeader(204)
}
func (a *app) listUsers(w http.ResponseWriter, r *http.Request, _ staff) {
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id DESC),'[]') FROM (SELECT id,email,role,active FROM staff) x`)
}
func (a *app) listAudit(w http.ResponseWriter, r *http.Request, _ staff) {
	rowsJSON(w, r, a.db, `SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id DESC),'[]') FROM
 (SELECT a.id,s.email,a.action,a.target,a.created_at FROM audit a JOIN staff s ON s.id=a.actor ORDER BY a.id DESC LIMIT 100) x`)
}
func (a *app) createUser(w http.ResponseWriter, r *http.Request, u staff) {
	var in struct{ Email, Role, Password string }
	if !decode(w, r, &in, 4096) {
		return
	}
	in.Email = strings.ToLower(strings.TrimSpace(in.Email))
	if !validEmail(in.Email) || !validRole(in.Role) || !validPassword(in.Password) {
		problem(w, 422, "Enter a valid email, role and password of 12 to 128 bytes")
		return
	}
	if !a.slot(w) {
		return
	}
	defer func() { <-a.passwordSlots }()
	hash := hashPassword(in.Password)
	ctx := r.Context()
	created := staff{Email: in.Email, Role: in.Role, Active: true}
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := lockAdmin(r, tx, u.ID); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, "INSERT INTO staff(email,role,password_hash) VALUES ($1,$2,$3) RETURNING id", in.Email, in.Role, hash).Scan(&created.ID); err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "user_created", strconv.FormatInt(created.ID, 10))
	})
	var dbErr *pgconn.PgError
	if errors.As(err, &dbErr) && dbErr.Code == "23505" {
		problem(w, 409, "Email already exists")
		return
	}
	if isMissing(err) {
		problem(w, 403, "Permission denied")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 201, created)
}
func lockAdmin(r *http.Request, tx pgx.Tx, id int64) error {
	ctx := r.Context()
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(9110002)"); err != nil {
		return err
	}
	var active bool
	return tx.QueryRow(ctx, "SELECT active FROM staff WHERE id=$1 AND role='admin' AND active", id).Scan(&active)
}
func (a *app) updateUser(w http.ResponseWriter, r *http.Request, u staff) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	var in struct {
		Role     string
		Active   *bool
		Password string
	}
	if !decode(w, r, &in, 4096) {
		return
	}
	if id == u.ID {
		problem(w, 422, "Manage your own password in Account")
		return
	}
	if !validRole(in.Role) || in.Active == nil || in.Password != "" && !validPassword(in.Password) {
		problem(w, 422, "Enter a valid role, account state and optional password")
		return
	}
	var hash string
	if in.Password != "" {
		if !a.slot(w) {
			return
		}
		defer func() { <-a.passwordSlots }()
		hash = hashPassword(in.Password)
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, a.db, func(tx pgx.Tx) error {
		if err := lockAdmin(r, tx, u.ID); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, "UPDATE staff SET role=$2,active=$3,password_hash=coalesce(nullif($4,''),password_hash),updated_at=now() WHERE id=$1", id, in.Role, *in.Active, hash)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		if _, err := tx.Exec(ctx, "DELETE FROM sessions WHERE staff_id=$1", id); err != nil {
			return err
		}
		return audit(ctx, tx, u.ID, "user_updated", strconv.FormatInt(id, 10))
	})
	if isMissing(err) {
		problem(w, 404, "Account unavailable")
		return
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	writeJSON(w, 200, staff{ID: id, Role: in.Role, Active: *in.Active})
}
