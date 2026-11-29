CREATE TABLE seo_media (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 180),
    alt text NOT NULL DEFAULT '' CHECK (char_length(alt) <= 250),
    content_type text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 4096),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 4096),
    image_bytes bytea NOT NULL CHECK (octet_length(image_bytes) BETWEEN 1 AND 3145728),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE seo_redirects (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    from_path text NOT NULL UNIQUE,
    to_path text NOT NULL CHECK (from_path <> to_path),
    status_code integer NOT NULL CHECK (status_code IN (301, 302, 307, 308)),
    enabled boolean NOT NULL DEFAULT true,
    hits bigint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX seo_redirects_enabled_target ON seo_redirects (to_path) WHERE enabled;
