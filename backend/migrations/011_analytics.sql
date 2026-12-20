-- First-party visitor analytics. Sessions are per browser tab; a visitor is either
-- a random id kept after analytics consent ("v:") or a hash with a salt that is
-- replaced every day and then deleted ("h:"), so anonymous visitors cannot be
-- followed across days.
CREATE TABLE analytics_salts (
    day date PRIMARY KEY,
    salt text NOT NULL
);

CREATE TABLE analytics_sessions (
    id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{16,40}$'),
    visitor text NOT NULL,
    is_returning boolean NOT NULL DEFAULT false,
    started_at timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now(),
    locale text NOT NULL DEFAULT '',
    landing text NOT NULL DEFAULT '',
    exit_path text NOT NULL DEFAULT '',
    referrer text NOT NULL DEFAULT '',
    referrer_host text NOT NULL DEFAULT '',
    channel text NOT NULL DEFAULT 'direct',
    utm_source text NOT NULL DEFAULT '',
    utm_medium text NOT NULL DEFAULT '',
    utm_campaign text NOT NULL DEFAULT '',
    utm_term text NOT NULL DEFAULT '',
    utm_content text NOT NULL DEFAULT '',
    click_id text NOT NULL DEFAULT '',
    device text NOT NULL DEFAULT '',
    browser text NOT NULL DEFAULT '',
    os text NOT NULL DEFAULT '',
    country text NOT NULL DEFAULT '',
    city text NOT NULL DEFAULT '',
    timezone text NOT NULL DEFAULT '',
    browser_lang text NOT NULL DEFAULT '',
    screen text NOT NULL DEFAULT '',
    pageviews integer NOT NULL DEFAULT 0,
    events integer NOT NULL DEFAULT 0,
    engaged_ms bigint NOT NULL DEFAULT 0,
    contacts integer NOT NULL DEFAULT 0,
    leads integer NOT NULL DEFAULT 0,
    booking_id bigint REFERENCES bookings(id) ON DELETE SET NULL
);
CREATE INDEX analytics_sessions_started_idx ON analytics_sessions (started_at);
CREATE INDEX analytics_sessions_seen_idx ON analytics_sessions (last_seen);
CREATE INDEX analytics_sessions_visitor_idx ON analytics_sessions (visitor, started_at);
CREATE INDEX analytics_sessions_booking_idx ON analytics_sessions (booking_id) WHERE booking_id IS NOT NULL;

CREATE TABLE analytics_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id text NOT NULL REFERENCES analytics_sessions(id) ON DELETE CASCADE,
    at timestamptz NOT NULL DEFAULT now(),
    type text NOT NULL,
    path text NOT NULL DEFAULT '',
    pv text NOT NULL DEFAULT '',
    title text NOT NULL DEFAULT '',
    label text NOT NULL DEFAULT '',
    target text NOT NULL DEFAULT '',
    zone text NOT NULL DEFAULT '',
    value double precision,
    x real,
    y real,
    vw integer,
    dh integer,
    engaged_ms integer NOT NULL DEFAULT 0,
    scroll smallint NOT NULL DEFAULT 0
);
CREATE INDEX analytics_events_session_idx ON analytics_events (session_id, at);
CREATE INDEX analytics_events_type_idx ON analytics_events (type, at);
CREATE INDEX analytics_events_at_idx ON analytics_events (at);
CREATE INDEX analytics_events_pv_idx ON analytics_events (session_id, pv) WHERE type = 'pageview';
