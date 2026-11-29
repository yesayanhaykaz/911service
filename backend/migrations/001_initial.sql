CREATE TABLE staff (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email text NOT NULL UNIQUE CHECK (email = lower(email)),
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('admin','editor','operator')),
    active boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
    token_hash bytea PRIMARY KEY,
    staff_id bigint NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_staff_idx ON sessions (staff_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TABLE request_limits (
    key text PRIMARY KEY,
    hits integer NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX request_limits_expires_idx ON request_limits (expires_at);

CREATE TABLE content (
    locale text NOT NULL CHECK (locale IN ('hy','ru','en')),
    section text NOT NULL,
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (locale, section)
);
CREATE TABLE settings (
    id integer PRIMARY KEY CHECK (id = 1),
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE page_seo (
    page_key text NOT NULL,
    locale text NOT NULL CHECK (locale IN ('hy','ru','en')),
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (page_key, locale)
);
CREATE TABLE bookings (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
    phone text NOT NULL CHECK (char_length(phone) BETWEEN 7 AND 32),
    device text NOT NULL DEFAULT '' CHECK (char_length(device) <= 120),
    problem text NOT NULL DEFAULT '' CHECK (char_length(problem) <= 2000),
    locale text NOT NULL CHECK (locale IN ('hy','ru','en')),
    status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','confirmed','in_repair','completed','cancelled')),
    notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bookings_status_idx ON bookings (status, id DESC);
CREATE TABLE audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor bigint NOT NULL REFERENCES staff(id),
    action text NOT NULL,
    target text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
